import type {Host} from './host';
import type {PlayResult} from './player';
import type {TaskReport} from './task-runner';

export interface Reporter {
    onPlayStart?(host: Host): void;
    onTaskStart?(name: string): void;
    onTaskFinish?(report: TaskReport): void;
    onPlayFinish?(report: PlayResult): void;
}
