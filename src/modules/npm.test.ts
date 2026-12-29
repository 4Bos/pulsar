import {TaskRunner, npm} from '../index';
import {expect, it, vi} from 'vitest';

it.each([['2.0.0', 'example@2.0.0'], [undefined, 'example']])('installs %s lazily', async (version, spec) => {
    const command = vi.fn().mockResolvedValue({code: 0, stdout: '{}'});
    const runner = new TaskRunner({
        name: 'test', command, connect: vi.fn(), disconnect: vi.fn(), upload: vi.fn(), download: vi.fn(),
    });
    const task = npm.installPackage({name: 'example', version});
    expect(command).not.toHaveBeenCalled();
    expect(await runner.run(task)).toEqual({status: 'changed'});
    expect(command).toHaveBeenCalledWith(`npm install -- '${spec}'`, {signal: expect.any(AbortSignal)});
});
