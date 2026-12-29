export type TaskResult<T = void> =
    | {status: 'ok'; data?: T}
    | {status: 'changed'; data?: T}
    | {status: 'skipped'; reason?: string}
    | {status: 'failed'; error: Error};

function ok(): {status: 'ok'};
function ok<T>(data: T): {status: 'ok'; data: T};
function ok<T>(data?: T) {
    return arguments.length === 0 ? {status: 'ok'} : {status: 'ok', data};
}

function changed(): {status: 'changed'};
function changed<T>(data: T): {status: 'changed'; data: T};
function changed<T>(data?: T) {
    return arguments.length === 0 ? {status: 'changed'} : {status: 'changed', data};
}

export const result = {
    ok,
    changed,
    skipped(reason?: string): {status: 'skipped'; reason?: string} {
        return reason === undefined ? {status: 'skipped'} : {status: 'skipped', reason};
    },
    failed(error: Error): {status: 'failed'; error: Error} {
        return {status: 'failed', error};
    },
};
