import {expect, it} from 'vitest';
import {TaskRunner, npm} from '../index';
import {prepareHost} from '../testing';

const createHost = prepareHost('4bos/pulsar:npm-0.1');

it.each([
    {name: 'is-number', version: '7.0.0', path: '/tmp/npm project'},
    {name: 'is-number', global: true},
    {name: 'is-number', path: '/tmp/other'},
])('installs once with %j', async options => {
    const host = createHost();
    const {run} = new TaskRunner(host);
    if (options.path) await host.command("mkdir -p '" + options.path + "'");
    const task = npm.installPackage(options);
    expect(await run(task)).toEqual({status: 'changed'});
    expect(await run(task)).toEqual({status: 'ok'});
    const response = await host.command('npm ' + (options.global ? '-g ' : '') + 'list --depth=0 --json', {cwd: options.path});
    const version = JSON.parse(response.stdout).dependencies[options.name].version;
    expect(version).toEqual(options.version ?? expect.any(String));
}, 60_000);
