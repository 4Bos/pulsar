import {afterEach, expect, it, vi} from 'vitest';
import {Player} from '../core/player';
import {defineTask} from '../core/task';
import {result} from '../core/task-result';
import {ConsoleReporter} from './console-reporter';

function setup(isTTY = false) {
    let output = '';
    const reporter = new ConsoleReporter({
        isTTY, columns: 40, write(text) { output += text; },
    });
    const host = {
        name: 'production', connect: vi.fn(), disconnect: vi.fn(),
        command: vi.fn(), upload: vi.fn(), download: vi.fn(),
    };
    const player = new Player({host, reporters: [reporter]});
    return {player, host, reporter, read: () => output};
}

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
});

it('prints plain task logs, attempts, reasons and totals through Player', async () => {
    const {player, read} = setup();
    let count = 0;
    await player.play(async ({run}) => {
        await run(defineTask('check', async () => result.ok('private data')));
        await run(defineTask('install', async () => {
            if (++count === 1) throw new Error('busy');
            return result.changed();
        }), {retries: 1});
        await run(defineTask('reload', async () => result.skipped('unchanged')));
        await run(defineTask('optional', async () => result.failed(new Error('offline'))), {ignoreErrors: true});
    });
    expect(read()).toContain('PULSAR  production');
    expect(read()).toMatch(/RUN +check/);
    expect(read()).toMatch(/OK +check/);
    expect(read()).toMatch(/CHANGED +install .*2 attempts/);
    expect(read()).toMatch(/SKIPPED +reload .*\n +unchanged/);
    expect(read()).toMatch(/FAILED +optional .*\n +offline/);
    expect(read()).toContain('Total 4  OK 1  Changed 1  Skipped 1  Failed 1');
    expect(read()).not.toMatch(/private data|\x1b|\r/);
});

it('updates elapsed time and stops drawing on completion', () => {
    vi.useFakeTimers();
    vi.stubEnv('CI', '').stubEnv('TERM', 'xterm').stubEnv('NO_COLOR', '');
    const {reporter, read} = setup(true);
    reporter.onTaskStart('install');
    vi.advanceTimersByTime(1200);
    expect(read()).toContain('1.20s');
    reporter.onTaskFinish({name: 'install', duration: 1200, attempts: 1, result: result.changed()});
    expect(read()).toContain('\x1b[33mCHANGED');
    expect(vi.getTimerCount()).toBe(0);
});

it('shows connection errors even with no tasks', async () => {
    const {host, player, read} = setup();
    host.connect.mockRejectedValue(new Error('connection refused'));
    await expect(player.play(async () => {})).rejects.toThrow('connection refused');
    expect(read()).toContain('connection refused');
    expect(read()).toContain('Total 0');
});

it('prints a task failure only once and strips control characters', async () => {
    const {player, read} = setup();
    await expect(player.play(async ({run}) => {
        await run(defineTask('check', async () => { throw new Error('\x1b[31mbroken\rline'); }));
    })).rejects.toThrow();
    expect(read().match(/broken line/g)).toHaveLength(1);
    expect(read()).not.toMatch(/\x1b|\r/);
});
