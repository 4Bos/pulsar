import {afterEach, expect, expectTypeOf, it, vi} from 'vitest';
import type {Host} from './host';
import {defineTask} from './task';
import {result, type TaskResult} from './task-result';
import {TaskRunner, TaskTimeoutError} from './task-runner';

function setup() {
    const host: Host = {
        name: 'test', connect: vi.fn(), disconnect: vi.fn(), command: vi.fn(),
        upload: vi.fn(), download: vi.fn(),
    };
    const reporter = {onTaskStart: vi.fn(), onTaskFinish: vi.fn()};
    const {run} = new TaskRunner(host, [reporter]);
    return {host, run, reporter};
}

afterEach(() => { vi.useRealTimers(); });

it('retries exceptions and failed results with a delay and reports once', async () => {
    vi.useFakeTimers();
    const {host, run, reporter} = setup();
    let attempts = 0;
    const task = defineTask('original', async context => {
        expect(context.host).toBe(host);
        attempts++;
        if (attempts === 1) throw new Error('offline');
        if (attempts === 2) return result.failed(new Error('busy'));
        return result.changed(42);
    });
    const pending = run(task, {name: 'install', retries: 3, retryDelay: 50, timeout: 500});
    expectTypeOf(pending).toEqualTypeOf<Promise<TaskResult<number>>>();
    await vi.advanceTimersByTimeAsync(99);
    expect(attempts).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual(result.changed(42));
    expect(reporter.onTaskStart.mock.calls).toEqual([['install']]);
    expect(reporter.onTaskFinish.mock.calls).toEqual([[{
        name: 'install', attempts: 3, duration: 100, result: result.changed(42),
    }]]);
    expect(vi.getTimerCount()).toBe(0);
});

it('reports and throws the original failure without retrying by default', async () => {
    const {run, reporter} = setup();
    const error = new Error('failed');
    const task = defineTask('test', async () => result.failed(error));
    await expect(run(task)).rejects.toBe(error);
    expect(reporter.onTaskFinish).toHaveBeenCalledWith({
        name: 'test', result: result.failed(error), attempts: 1, duration: expect.any(Number),
    });
});

it('normalizes synchronous throws and returns ignored errors after all attempts', async () => {
    const {run} = setup();
    const fail = vi.fn(() => { throw 'offline'; });
    const outcome = await run(defineTask('test', fail), {ignoreErrors: true, retries: 2});
    expect(outcome).toEqual(result.failed(new Error('offline')));
    expect(fail).toHaveBeenCalledTimes(3);
});

it('aborts a timed out attempt and gives the retry a fresh signal and deadline', async () => {
    vi.useFakeTimers();
    const {run} = setup();
    const signals: AbortSignal[] = [];
    const task = defineTask('test', async ({signal}) => {
        signals.push(signal);
        if (signals.length === 1) {
            await new Promise<void>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
        }
        return result.ok();
    });
    const pending = run(task, {timeout: 30, retries: 1});
    await vi.advanceTimersByTimeAsync(30);
    expect(await pending).toEqual(result.ok());
    expect(signals[0].reason).toBeInstanceOf(TaskTimeoutError);
    expect(signals[1].aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
});

it('stops waiting even when a task ignores cancellation', async () => {
    vi.useFakeTimers();
    const {run} = setup();
    const task = defineTask('stuck', () => new Promise<never>(() => {}));
    const check = expect(run(task, {timeout: 10})).rejects.toBeInstanceOf(TaskTimeoutError);
    await vi.advanceTimersByTimeAsync(10);
    await check;
});

it('does not retry skipped tasks', async () => {
    const {run} = setup();
    const skip = vi.fn(async () => result.skipped('disabled'));
    expect(await run(defineTask('test', skip), {retries: 2})).toEqual(result.skipped('disabled'));
    expect(skip).toHaveBeenCalledOnce();
});

it.each([{retries: -1}, {retryDelay: 1.5}, {timeout: 0}, {timeout: Infinity}])(
    'rejects invalid options before execution %j', async options => {
        const {run, reporter} = setup();
        await expect(run(defineTask('test', async () => result.ok()), options)).rejects.toThrow(RangeError);
        expect(reporter.onTaskStart).not.toHaveBeenCalled();
    },
);
