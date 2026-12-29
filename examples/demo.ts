import {ConsoleReporter, defineTask, type Host, Player, result} from '../src';

// In-memory example. No shell commands or network access.
const unsupported = async () => { throw new Error('No remote operations in this demo'); };
const host: Host = {
    name: 'demo',
    async connect() {},
    async disconnect() {},
    command: unsupported,
    upload: unsupported,
    download: unsupported,
};

const player = new Player({host, reporters: [new ConsoleReporter()]});
let installed = false;
const install = defineTask('Install demo package', async () => {
    if (installed) return result.ok();
    installed = true;
    return result.changed();
});

player.play(async ({run}) => {
    await run(install);
    await run(install);
}).catch(() => {
    process.exitCode = 1;
});
