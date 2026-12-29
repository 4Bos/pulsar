import {describe, expect, it} from 'vitest';
import {prepareHost} from '../testing';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Player, defineTask, result} from '../index';

const createHost = prepareHost('4bos/pulsar:ssh-0.1');

describe('command', () => {
    it('returns stdout and the exit code', async () => {
        expect(await createHost().command('cat /test/text')).toEqual({
            code: 0, stdout: 'Pulsar here', stderr: '',
        });
    });

    it('uses the working directory', async () => {
        expect(await createHost().command('cat text', {cwd: '/test'})).toEqual({
            code: 0, stdout: 'Pulsar here', stderr: '',
        });
    });

    it('returns stderr for a failed command', async () => {
        expect(await createHost().command('echo -n "Error" 1>&2 && false')).toEqual({
            code: 1, stdout: '', stderr: 'Error',
        });
    });
});

it('runs an SSH task through the public API', async () => {
    const player = new Player({host: createHost()});
    const read = defineTask('read', async ({host, signal}) => {
        const response = await host.command('cat /test/text', {signal});
        return response.code === 0 ? result.ok(response.stdout) : result.failed(new Error(response.stderr));
    });
    const report = await player.play(async ({run}) => {
        expect(await run(read)).toEqual(result.ok('Pulsar here'));
    });
    expect(report.summary.ok).toBe(1);
});

describe('SSH session', () => {
    it('transfers files in both directions on the command connection', async () => {
        const host = createHost();
        const dir = await mkdtemp(join(tmpdir(), 'pulsar-'));
        const source = __filename;
        const destination = join(dir, 'copy');
        try {
            const before = await host.command('printenv SSH_CONNECTION');
            await host.upload(source, '/tmp/roundtrip');
            await host.download('/tmp/roundtrip', destination);
            expect(await readFile(destination)).toEqual(await readFile(source));
            expect(await host.command('printenv SSH_CONNECTION')).toEqual(before);
        } finally {
            await rm(dir, {recursive: true, force: true});
        }
    });

    it('shares one transport across concurrent commands and reconnects after disconnect', async () => {
        const host = createHost();
        const identity = async () => (await host.command('printenv SSH_CONNECTION')).stdout.trim();
        const [first, second] = await Promise.all([identity(), identity()]);
        expect(first).toBeTruthy();
        expect(second).toBe(first);
        await host.connect();
        expect(await identity()).toBe(first);
        await host.disconnect();
        await host.disconnect();
        await host.connect();
        expect(await identity()).not.toBe(first);
    });

    it('passes quoted environment values and stdin', async () => {
        const host = createHost();
        const response = await host.command('echo "$VALUE" && cat', {
            env: {VALUE: "it's $HOME"},
            stdin: 'input',
            cwd: '/tmp',
        });
        expect(response.stdout).toBe("it's $HOME\ninput");
    });

    it('keeps the transport usable after timeout or cancellation', async () => {
        const host = createHost();
        await host.connect();
        await expect(host.command('sleep 2', {timeout: 100})).rejects.toMatchObject({name: 'TimeoutError'});
        const controller = new AbortController();
        const running = host.command('sleep 2', {signal: controller.signal});
        controller.abort();
        await expect(running).rejects.toMatchObject({name: 'AbortError'});
        expect((await host.command('true')).code).toBe(0);
    });
});
