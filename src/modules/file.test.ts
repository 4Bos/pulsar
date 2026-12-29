import {TaskRunner, file} from '../index';
import {expect, it} from 'vitest';
import {prepareHost} from '../testing';

const createHost = prepareHost('4bos/pulsar:ssh-0.1');

it('uploads once, skips unchanged files and replaces modified content', async () => {
    const host = createHost();
    const {run} = new TaskRunner(host);
    const task = file.upload({source: __filename, destination: '/tmp/test file'});
    expect(await run(task)).toEqual({status: 'changed'});
    expect(await run(task)).toEqual({status: 'ok'});
    await host.command("echo modified > '/tmp/test file'");
    expect(await run(task)).toEqual({status: 'changed'});
}, 60_000);

it('rejects missing sources and destination directories', async () => {
    const {run} = new TaskRunner(createHost());
    await expect(run(file.upload({source: __filename + '.missing', destination: '/tmp/file'})))
        .rejects.toThrow('local file does not exist');
    await expect(run(file.upload({source: __filename, destination: '/missing-dir/file'})))
        .rejects.toThrow('remote directory does not exist');
});

it('uploads inline content once and replaces changed content', async () => {
    const host = createHost();
    const {run} = new TaskRunner(host);
    const destination = '/tmp/inline';
    const task = file.upload({content: "a'b\n", destination});
    expect(await run(task)).toEqual({status: 'changed'});
    expect(await run(task)).toEqual({status: 'ok'});
    expect((await host.command('cat /tmp/inline')).stdout).toBe("a'b\n");
    expect(await run(file.upload({content: '', destination}))).toEqual({status: 'changed'});
});

it('creates nested directories and updates permissions and ownership once', async () => {
    const host = createHost();
    const {run} = new TaskRunner(host);
    const path = '/tmp/new dir/sub';
    await expect(run(file.createDirectory(path))).rejects.toThrow('parent directory');
    for (const [mode, owner, group] of [['0137', '6000', '5000'], ['1444', '7000', '8000']]) {
        const task = file.createDirectory({path, recursive: true, mode, owner, group});
        expect(await run(task)).toEqual({status: 'changed'});
        expect(await run(task)).toEqual({status: 'ok'});
        const stat = await host.command("stat -c '%a %u %g' '/tmp/new dir/sub'");
        expect(stat.stdout.trim()).toBe([Number(mode), owner, group].join(' '));
    }
});

it('checks owner, group, file collisions and existing directories', async () => {
    const {run} = new TaskRunner(createHost());
    const path = '/tmp/check';
    await expect(run(file.createDirectory({path, owner: 'unknownuser'}))).rejects.toThrow('owner');
    await expect(run(file.createDirectory({path, group: 'unknowngroup'}))).rejects.toThrow('group');
    await expect(run(file.createDirectory({path: '/etc/passwd/sub', recursive: true}))).rejects.toThrow();
    await expect(run(file.createDirectory('/etc/passwd'))).rejects.toThrow('not a directory');
    expect(await run(file.createDirectory(path))).toEqual({status: 'changed'});
    expect(await run(file.createDirectory({path, owner: 'root', group: 'root'}))).toEqual({status: 'ok'});
});
