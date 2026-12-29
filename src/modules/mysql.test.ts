import {TaskRunner, mysql} from '../index';
import {expect, it} from 'vitest';
import {prepareHost} from '../testing';

const createHost = prepareHost('4bos/pulsar:mysql-0.1');

it('creates a database and rejects duplicates', async () => {
    const {run} = new TaskRunner(createHost());
    const task = mysql.createDatabase('pulsar_test');
    expect(await run(task)).toEqual({status: 'changed'});
    await expect(run(task)).rejects.toThrow(/exists/i);
}, 60_000);

it('applies the requested encoding', async () => {
    const host = createHost();
    const {run} = new TaskRunner(host);
    await run(mysql.createDatabase({name: 'db_with_encoding', encoding: 'latin1'}));
    const query = "SELECT DEFAULT_CHARACTER_SET_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = 'db_with_encoding';";
    const response = await host.command('mysql -N', {stdin: query});
    expect(response.stdout.trim()).toBe('latin1');
}, 60_000);

it('creates a user and grants access to the database', async () => {
    const host = createHost();
    const {run} = new TaskRunner(host);
    await run(mysql.createDatabase('grant_test'));
    await run(mysql.createUser({username: 'tester', password: '123456', host: '%'}));
    await run(mysql.grantPrivilege({user: "'tester'@'%'", type: 'ALL PRIVILEGES', level: 'grant_test.*'}));
    const login = await host.command('mysql --user=tester --password=123456 -N grant_test', {
        stdin: 'SELECT DATABASE();',
    });
    expect(login.stdout.trim()).toBe('grant_test');
}, 60_000);
