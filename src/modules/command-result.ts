import type {CommandResult} from '../core/host';
import {result} from '../core/task-result';

export function commandResult(response: CommandResult) {
    if (response.code === 0) return result.changed();
    return result.failed(new Error(response.stderr.trim() || `Command exited with code ${response.code}`));
}
