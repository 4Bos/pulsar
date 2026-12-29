import type {Host} from './host';
import type {TaskResult} from './task-result';

export interface TaskContext {
    readonly host: Host;
    readonly signal: AbortSignal;
}

/** Creating a task has no side effects. Each attempt calls run separately. */
export class Task<T = void> {
    constructor(
        readonly name: string,
        readonly run: (context: TaskContext) => Promise<TaskResult<T>>,
    ) {}
}

export function defineTask<T = void>(name: string, run: Task<T>['run']): Task<T> {
    return new Task(name, run);
}
