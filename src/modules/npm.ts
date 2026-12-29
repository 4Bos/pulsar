import {singleQuotedStr as quote} from '../bash';
import {defineTask} from '../core/task';
import {commandResult} from './command-result';
import {result} from '../core/task-result';

export interface InstallPackageOptions {
    name: string;
    version?: string;
    global?: boolean;
    path?: string;
}

export const npm = {
    installPackage(options: InstallPackageOptions | string) {
        const {name, version, global, path} = typeof options === 'string' ? {name: options} : options;
        const spec = version ? name + '@' + version : name;
        return defineTask(`Install npm package ${spec}`, async ({host, signal}) => {
            const exec = (command: string) => host.command((global ? 'npm -g ' : 'npm ') + command, {
                cwd: path, signal,
            });
            const list = await exec('list --depth=0 --json');
            if (list.code !== 0 && !list.stdout.trim()) return commandResult(list);
            const installed = JSON.parse(list.stdout).dependencies?.[name];
            if (installed?.version && !installed.missing && (!version || installed.version === version)) {
                return result.ok();
            }
            return commandResult(await exec('install -- ' + quote(spec)));
        });
    },
};
