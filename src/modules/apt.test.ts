import {TaskRunner, apt} from '../index';
import {expect, it} from 'vitest';
import {prepareHost} from '../testing';

const createHost = prepareHost('4bos/pulsar:ssh-0.1');

it('installs missing packages after installed ones and reports repeat runs', async () => {
    const {run} = new TaskRunner(createHost());
    const task = apt.install(['bash', 'git']);
    expect(await run(task)).toEqual({status: 'changed'});
    expect(await run(task)).toEqual({status: 'ok'});
}, 60_000);

it('reports a missing package', async () => {
    const {run} = new TaskRunner(createHost());
    expect(await run(apt.install(['non-existent-package']), {ignoreErrors: true})).toMatchObject({
        status: 'failed', error: expect.any(Error),
    });
}, 60_000);
