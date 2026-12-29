import type {Host} from './host';
import type {Reporter} from './reporter';
import type {TaskResult} from './task-result';
import {type TaskReport, TaskRunner} from './task-runner';

export interface PlayerOptions {
    host: Host;
    reporters?: readonly Reporter[];
}

export interface PlayContext extends Pick<TaskRunner, 'run'> {
    readonly host: Host;
}

export type Playbook = (context: PlayContext) => Promise<void>;

export interface PlayResult {
    readonly host: string;
    /** Elapsed milliseconds. */
    readonly duration: number;
    readonly summary: Readonly<Record<'total' | TaskResult<unknown>['status'], number>>;
    readonly tasks: readonly TaskReport[];
    /** Unhandled errors, including connection and cleanup failures. */
    readonly errors?: readonly unknown[];
}

export class PlayError extends Error {
    constructor(readonly report: PlayResult, cause: unknown) {
        const message = cause instanceof Error ? cause.message : String(cause);
        super(`Play on ${report.host} failed: ${message}`, {cause});
        this.name = 'PlayError';
    }
}

export class Player {
    private running = false;

    constructor(private readonly options: PlayerOptions) {}

    async play(playbook: Playbook): Promise<PlayResult> {
        if (this.running) throw new Error('This player is already running');
        this.running = true;
        try {
            return await this.execute(playbook);
        } finally {
            this.running = false;
        }
    }

    private async execute(playbook: Playbook): Promise<PlayResult> {
        const {host, reporters = []} = this.options;
        const start = performance.now();
        const tasks: TaskReport[] = [];
        const errors: unknown[] = [];
        const runner = new TaskRunner(host, [
            {onTaskFinish: task => tasks.push(task)},
            ...reporters,
        ]);

        try {
            for (const reporter of reporters) reporter.onPlayStart?.(host);
            await host.connect();
            await playbook({host, run: runner.run});
        } catch (error) {
            errors.push(error);
        } finally {
            try {
                await host.disconnect();
            } catch (error) {
                errors.push(error);
            }
        }

        const summary = {total: tasks.length, ok: 0, changed: 0, skipped: 0, failed: 0};
        for (const task of tasks) summary[task.result.status]++;
        const report: PlayResult = {
            host: host.name, duration: performance.now() - start, summary, tasks,
            ...(errors.length ? {errors: [...errors]} : {}),
        };
        for (const reporter of reporters) {
            try {
                reporter.onPlayFinish?.(report);
            } catch (error) {
                errors.push(error);
            }
        }
        if (errors.length > 1) {
            throw new PlayError(report, new AggregateError(errors, 'Multiple errors during play'));
        }
        if (errors.length) throw new PlayError(report, errors[0]);
        return report;
    }
}
