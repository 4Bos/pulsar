import {expect, it, vi} from 'vitest';
import type {Host} from './host';
import {Player, PlayError} from './player';
import {defineTask} from './task';
import {result} from './task-result';

function setup() {
    const host = {
        name: 'test', connect: vi.fn(async () => {}), disconnect: vi.fn(async () => {}),
        command: vi.fn(), upload: vi.fn(), download: vi.fn(),
    } satisfies Host;
    const reporter = {
        onPlayStart: vi.fn(), onPlayFinish: vi.fn(),
        onTaskStart: vi.fn(), onTaskFinish: vi.fn(),
    };
    return {host, reporter, player: new Player({host, reporters: [reporter]})};
}

it('opens one connection and counts final outcomes including ignored failures', async () => {
    const {host, reporter, player} = setup();
    let attempts = 0;
    const report = await player.play(async context => {
        expect(context.host).toBe(host);
        const {run} = context;
        await run(defineTask('check', async () => result.ok()));
        await run(defineTask('install', async () => {
            if (++attempts === 1) throw new Error('busy');
            return result.changed();
        }), {retries: 1});
        await run(defineTask('optional', async () => result.failed(new Error('missing'))), {ignoreErrors: true});
        await run(defineTask('restart', async () => result.skipped()));
    });
    expect(report.host).toBe('test');
    expect(report.duration).toBeGreaterThanOrEqual(0);
    expect(report.summary).toEqual({total: 4, ok: 1, changed: 1, failed: 1, skipped: 1});
    expect(report.tasks.map(t => t.name)).toEqual(['check', 'install', 'optional', 'restart']);
    expect(report.tasks[1].attempts).toBe(2);
    expect(host.connect).toHaveBeenCalledOnce();
    expect(host.disconnect).toHaveBeenCalledOnce();
    expect(reporter.onPlayStart).toHaveBeenCalledWith(host);
    expect(host.connect).toHaveBeenCalledBefore(reporter.onTaskStart);
    expect(reporter.onTaskFinish).toHaveBeenCalledTimes(4);
    expect(host.disconnect).toHaveBeenCalledBefore(reporter.onPlayFinish);
    expect(reporter.onPlayFinish).toHaveBeenCalledWith(report);
});

it('stops on failure, preserves the partial report and resets between plays', async () => {
    const {host, player, reporter} = setup();
    const error = new Error('broken');
    const next = vi.fn();
    const play = player.play(async ({run}) => {
        await run(defineTask('check', async () => result.ok()));
        await run(defineTask('fail', async () => { throw error; }));
        next();
    });
    await expect(play).rejects.toBeInstanceOf(PlayError);
    await expect(play).rejects.toMatchObject({
        cause: error, report: {summary: {total: 2, ok: 1, failed: 1}},
    });
    expect(next).not.toHaveBeenCalled();
    expect(host.disconnect).toHaveBeenCalledOnce();
    expect(reporter.onPlayFinish).toHaveBeenCalledOnce();
    const second = await player.play(async () => {});
    expect(second.tasks).toEqual([]);
    expect(second.summary.total).toBe(0);
});

it('cleans up a failed connection without starting the playbook', async () => {
    const {host, player, reporter} = setup();
    const error = new Error('offline');
    host.connect.mockRejectedValueOnce(error);
    const playbook = vi.fn();
    await expect(player.play(playbook)).rejects.toMatchObject({cause: error, report: {tasks: []}});
    expect(playbook).not.toHaveBeenCalled();
    expect(host.disconnect).toHaveBeenCalledOnce();
    expect(reporter.onPlayFinish).toHaveBeenCalledOnce();
});

it('keeps both playbook and cleanup errors', async () => {
    const {host, player} = setup();
    const first = new Error('playbook');
    const second = new Error('disconnect');
    host.disconnect.mockRejectedValueOnce(second);
    await expect(player.play(async () => { throw first; })).rejects.toMatchObject({
        cause: {errors: [first, second]},
    });
});

it('rejects overlapping plays without closing the active connection', async () => {
    const {player, host} = setup();
    await player.play(async () => {
        await expect(player.play(async () => {})).rejects.toThrow('already running');
        expect(host.disconnect).not.toHaveBeenCalled();
    });
    expect(host.disconnect).toHaveBeenCalledOnce();
});
