import {sha256file, sha256string} from '../crypto';
import {existsSync} from 'node:fs';
import {posix} from 'node:path';
import {singleQuotedStr as quote} from '../bash';
import {defineTask} from '../core/task';
import {result} from '../core/task-result';

export type UploadOptions = {destination: string} & (
    | {source: string; content?: never}
    | {content: string; source?: never}
);

export interface CreateDirectoryOptions {
    path: string;
    mode?: string;
    owner?: string;
    group?: string;
    recursive?: boolean;
}

export const file = {
    createDirectory(options: CreateDirectoryOptions | string) {
        const {path, mode, owner, group, recursive} = typeof options === 'string' ? {path: options} : options;
        return defineTask(`Create directory ${path}`, async ({host, signal}) => {
            const exec = (command: string) => host.command(command, {signal});
            const test = async (command: string) => (await exec(command)).code === 0;
            const target = quote(path);
            if (mode !== undefined && !/^[0-7]{3,4}$/.test(mode)) throw new Error('Invalid directory mode');
            if (owner && !/^\d+$/.test(owner) && !await test('id -- ' + quote(owner))) {
                throw new Error('the specified owner does not exist');
            }
            if (group && !/^\d+$/.test(group) && !await test('getent group ' + quote(group))) {
                throw new Error('the specified group does not exist');
            }
            const exists = await test('test -e ' + target);
            if (exists && !await test('test -d ' + target)) {
                throw new Error('the file at the specified path already exists and is not a directory');
            }
            if (!exists) {
                if (!recursive && !await test('test -d ' + quote(posix.dirname(path)))) {
                    throw new Error('parent directory does not exist');
                }
                const mkdir = await exec('mkdir ' + (recursive ? '-p ' : '') +
                    (mode ? '-m ' + mode + ' ' : '') + '-- ' + target);
                if (mkdir.code !== 0) throw new Error(mkdir.stderr.trim() || 'unable to create directory');
            }
            if (!owner && !group && !mode) return exists ? result.ok() : result.changed();
            const stat = await exec("stat -Lc '%U %u %G %g %a' -- " + target);
            if (stat.code !== 0) throw new Error(stat.stderr);
            const [user, uid, groupName, gid, currentMode] = stat.stdout.trim().split(' ');
            const changeOwner = owner && owner !== (/^\d+$/.test(owner) ? uid : user);
            const changeGroup = group && group !== (/^\d+$/.test(group) ? gid : groupName);
            if (changeOwner || changeGroup) {
                const identity = (owner ?? '') + (group ? ':' + group : '');
                const chown = await exec('chown -- ' + quote(identity) + ' ' + target);
                if (chown.code !== 0) throw new Error(chown.stderr);
            }
            const changeMode = mode && Number(mode) !== Number(currentMode);
            if (mode && (changeMode || changeOwner || changeGroup)) {
                const chmod = await exec('chmod -- ' + mode + ' ' + target);
                if (chmod.code !== 0) throw new Error(chmod.stderr);
            }
            return !exists || changeOwner || changeGroup || changeMode ? result.changed() : result.ok();
        });
    },

    upload({source, content, destination}: UploadOptions) {
        return defineTask(`Upload ${destination}`, async ({host, signal}) => {
            if (source !== undefined && !existsSync(source)) return result.failed(new Error('local file does not exist'));
            const directory = await host.command('test -d ' + quote(posix.dirname(destination)), {signal});
            if (directory.code !== 0) return result.failed(new Error('remote directory does not exist'));

            const existing = await host.command('test -f ' + quote(destination), {signal});
            if (existing.code === 0) {
                const remote = await host.command('sha256sum < ' + quote(destination), {signal});
                if (remote.code !== 0) return result.failed(new Error(remote.stderr || 'Cannot hash remote file'));
                const hash = source !== undefined ? await sha256file(source, signal) : sha256string(content);
                if (remote.stdout.split(/\s+/)[0] === hash) return result.ok();
            }
            signal.throwIfAborted();
            await host.upload(source ?? {content: content!}, destination);
            return result.changed();
        });
    },
};
