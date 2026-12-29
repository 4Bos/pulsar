import {singleQuotedStr as quote} from '../bash';
import {defineTask} from '../core/task';
import {result} from '../core/task-result';
import {commandResult} from './command-result';

export const apt = {
    install(packages: readonly string[]) {
        return defineTask(`Install ${packages.join(', ')}`, async ({host, signal}) => {
            let changed = false;
            for (const name of packages) {
                const check = () => host.command("dpkg-query -W -f='${Status}' -- " + quote(name), {signal});
                const installed = async () => {
                    const response = await check();
                    return response.code === 0 && response.stdout.trim().endsWith(' ok installed');
                };
                if (await installed()) continue;
                const response = await host.command('apt-get install -y -- ' + quote(name), {signal});
                if (response.code !== 0) return commandResult(response);
                if (!await installed()) return result.failed(new Error(`Package ${name} was not installed`));
                changed = true;
            }
            return changed ? result.changed() : result.ok();
        });
    },
};
