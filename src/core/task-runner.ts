import type {Task} from './task';
import type {Host} from './host';
import type {Reporter} from './reporter';
import {result, type TaskResult} from './task-result';

export interface RunOptions {
    name?: string;
    /** Additional attempts after the first. Defaults to zero. */
    retries?: number;
    /** Milliseconds between attempts. */
    retryDelay?: number;
    /** Positive milliseconds per attempt. Tasks must honor signal to stop their work. */
    timeout?: number;
    /** Continue the play while recording the failure. */
    ignoreErrors?: boolean;
}

export class TaskTimeoutError extends Error {
    constructor(name: string, timeout: number) {
        super(`Task "${name}" timed out after ${timeout}ms`);
        this.name = 'TaskTimeoutError';
    }
}

export class TaskRunner {
    constructor(
        private readonly host: Host,
        private readonly reporters: readonly Reporter[] = [],
    ) {}

    // Playbooks can destructure run from their context.
    readonly run = async <T>(task: Task<T>, options: RunOptions = {}): Promise<TaskResult<T>> => {
        const {name = task.name, retries = 0, retryDelay = 0, timeout, ignoreErrors} = options;
        if (!Number.isSafeInteger(retries) || retries < 0) {
            throw new RangeError('retries must be a non-negative integer');
        }
        validateDelay('retryDelay', retryDelay, 0);
        if (timeout !== undefined) validateDelay('timeout', timeout, 1);

        for (const reporter of this.reporters) reporter.onTaskStart?.(name);
        const start = performance.now();
        let attempts = 0;
        let outcome: TaskResult<T>;
        do {
            if (attempts > 0 && retryDelay > 0) {
                await new Promise(resolve => setTimeout(resolve, retryDelay));
            }
            attempts++;
            outcome = await this.attempt(task, name, timeout);
        } while (outcome.status === 'failed' && attempts <= retries);

        const report: TaskReport = {
            name, attempts, duration: performance.now() - start, result: outcome,
        };
        for (const reporter of this.reporters) reporter.onTaskFinish?.(report);
        if (outcome.status === 'failed' && !ignoreErrors) throw outcome.error;
        return outcome;
    };

    private async attempt<T>(task: Task<T>, name: string, timeout?: number): Promise<TaskResult<T>> {
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            const context = {host: this.host, signal: controller.signal};
            if (timeout === undefined) return await task.run(context);

            const deadline = new Promise<TaskResult<T>>(resolve => {
                timer = setTimeout(() => {
                    const error = new TaskTimeoutError(name, timeout);
                    resolve(result.failed(error));
                    controller.abort(error);
                }, timeout);
            });
            return await Promise.race([task.run(context), deadline]);
        } catch (error) {
            return result.failed(error instanceof Error ? error : new Error(String(error)));
        } finally {
            clearTimeout(timer);
        }
    }
}

function validateDelay(name: string, value: number, min: number): void {
    // Node replaces out-of-range timer delays with 1ms.
    if (!Number.isInteger(value) || value < min || value > 2_147_483_647) {
        throw new RangeError(`${name} must be an integer between ${min} and 2147483647ms`);
    }
}

export interface TaskReport {
    readonly name: string;
    /** Total elapsed milliseconds including retries. */
    readonly duration: number;
    readonly attempts: number;
    readonly result: TaskResult<unknown>;
}
