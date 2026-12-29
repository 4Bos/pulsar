import {RemoteHost, apt, ConsoleReporter, service, file, Player} from '../../src';
import {configDotenv} from "dotenv";

configDotenv({path: __dirname + '/.env', quiet: true});

if (typeof process.env.SERVER_HOST !== 'string') {
    throw new Error('Provide SERVER_HOST environment variable');
}
if (typeof process.env.SERVER_PORT !== 'string') {
    throw new Error('Provide SERVER_PORT environment variable');
}
if (typeof process.env.SERVER_USER !== 'string') {
    throw new Error('Provide SERVER_USER environment variable');
}
if (typeof process.env.SERVER_PASS !== 'string') {
    throw new Error('Provide SERVER_PASS environment variable');
}

const options = {
    host: process.env.SERVER_HOST,
    port: parseInt(process.env.SERVER_PORT, 10),
    username: process.env.SERVER_USER,
    password: process.env.SERVER_PASS,
};

const player = new Player({
    host: new RemoteHost(options),
    reporters: [new ConsoleReporter()],
});

player.play(async ({run}) => {
    await run(apt.install(['nginx']));
    await run(file.upload({
        source: __dirname + '/html/index.html',
        destination: '/var/www/html/index.html',
    }));
    await run(service.restart('nginx'));
}).catch(() => {
    process.exitCode = 1;
});
