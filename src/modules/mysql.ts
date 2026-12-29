import {defineTask} from '../core/task';
import {result} from '../core/task-result';
import {commandResult} from './command-result';

export interface CreateDatabaseOptions {
    name: string;
    encoding?: string;
}

export interface CreateUserOptions {
    username: string;
    password: string;
    host: string;
}

/** Trusted SQL fragments for GRANT. */
export interface GrantPrivilegeOptions {
    type: string;
    user: string;
    level: string;
}

function literal(value: string) {
    return "'" + value.replaceAll("'", "''") + "'";
}

export const mysql = {
    createDatabase(options: CreateDatabaseOptions | string) {
        const {name, encoding} = typeof options === 'string' ? {name: options} : options;
        return defineTask(`Create database ${name}`, async ({host, signal}) => {
            if (encoding !== undefined && !/^[a-zA-Z0-9_]+$/.test(encoding)) {
                return result.failed(new Error('Invalid database encoding'));
            }
            const charset = encoding ? ' CHARACTER SET ' + encoding : '';
            const stdin = 'CREATE DATABASE `' + name.replaceAll('`', '``') + '`' + charset + ';';
            return commandResult(await host.command('mysql', {stdin, signal}));
        });
    },

    createUser({username, password, host: address}: CreateUserOptions) {
        return defineTask(`Create MySQL user ${username}`, async ({host, signal}) => {
            const stdin = "SET SESSION sql_mode='NO_BACKSLASH_ESCAPES';\n" +
                `CREATE USER ${literal(username)}@${literal(address)} IDENTIFIED BY ${literal(password)};`;
            const response = await host.command('mysql --binary-mode', {stdin, signal});
            // MySQL diagnostics can echo SQL containing the password.
            return response.code === 0 ? result.changed()
                : result.failed(new Error(`Cannot create MySQL user ${username} (exit ${response.code})`));
        });
    },

    grantPrivilege({type, level, user}: GrantPrivilegeOptions) {
        return defineTask(`Grant ${type} on ${level} to ${user}`, async ({host, signal}) => {
            const stdin = `GRANT ${type} ON ${level} TO ${user};`;
            return commandResult(await host.command('mysql', {stdin, signal}));
        });
    },
};
