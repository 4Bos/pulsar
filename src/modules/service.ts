import {singleQuotedStr as quote} from '../bash';
import {defineTask} from '../core/task';
import {commandResult} from './command-result';

export const service = {
    restart(name: string) {
        return defineTask(`Restart ${name}`, async ({host, signal}) =>
            commandResult(await host.command('service ' + quote(name) + ' restart', {signal})));
    },
};
