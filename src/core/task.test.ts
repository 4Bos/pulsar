import {expect, expectTypeOf, it, vi} from 'vitest';
import type {Host} from './host';
import {defineTask, Task} from './task';
import {result} from './task-result';

function context(name: string) {
    const host: Host = {
        name, connect: vi.fn(), disconnect: vi.fn(), command: vi.fn(),
        upload: vi.fn(), download: vi.fn(),
    };
    return {host, signal: new AbortController().signal};
}

it('defers execution and uses the context of each attempt', async () => {
    const run = vi.fn(async () => result.ok());
    const task = defineTask('check', run);
    expectTypeOf(task).toEqualTypeOf<Task<void>>();
    expect(task.name).toBe('check');
    expect(run).not.toHaveBeenCalled();
    const first = context('first');
    const second = context('second');
    await task.run(first);
    await task.run(second);
    expect(run.mock.calls).toEqual([[first], [second]]);
});

it('infers data even when a task can fail or skip', async () => {
    const task = defineTask('identify', async ({host, signal}) => {
        if (signal.aborted) return result.skipped('cancelled');
        if (!host.name) return result.failed(new Error('missing name'));
        return result.ok(host.name);
    });
    expectTypeOf(task).toEqualTypeOf<Task<string>>();
    expect(await task.run(context('test'))).toEqual({status: 'ok', data: 'test'});
});

it('propagates exceptions to the runner', async () => {
    const error = new Error('connection lost');
    const task = new Task('check', async () => { throw error; });
    await expect(task.run(context('test'))).rejects.toBe(error);
});

it('preserves payloads, skip reasons and the original error', () => {
    expect(result.ok()).toStrictEqual({status: 'ok'});
    expect(result.changed()).toStrictEqual({status: 'changed'});
    expect(result.ok(false).data).toBe(false);
    expect(result.changed(0)).toStrictEqual({status: 'changed', data: 0});
    expect(result.skipped()).toStrictEqual({status: 'skipped'});
    expect(result.skipped('disabled').reason).toBe('disabled');
    const error = new Error('failure');
    expect(result.failed(error).error).toBe(error);
});
