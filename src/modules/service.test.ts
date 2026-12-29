import {TaskRunner, service, apt} from '../index';
import {expect, it} from 'vitest';
import {prepareHost} from '../testing';

const createHost = prepareHost('4bos/pulsar:ssh-0.1');

it('restarts an installed service', async () => {
    const {run} = new TaskRunner(createHost());
    await run(apt.install(['nginx']));
    expect(await run(service.restart('nginx'))).toEqual({status: 'changed'});
}, 60_000);
