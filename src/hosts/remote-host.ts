import {Client, type ClientChannel, type ConnectConfig} from 'ssh2';
import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {singleQuotedStr as quote} from '../bash';
import type {Host, CommandOptions, CommandResult} from '../core/host';

export type RemoteHostOptions = {
    name?: string;
    host: string;
    port?: number;
    username: string;
    hostVerifier?: (key: Buffer) => boolean;
} & (
    | {password: string; privateKey?: never}
    | {privateKey: string | Buffer; passphrase?: string; password?: never}
);

class Session {
    readonly client = new Client();
    readonly lifetime = new AbortController();
    readonly ready: Promise<void>;
    readonly closed: Promise<void>;

    constructor(config: ConnectConfig) {
        this.closed = new Promise(resolve => this.client.once('close', () => resolve()));
        this.ready = new Promise((resolve, reject) => {
            const fail = (error: Error) => {
                this.lifetime.abort(error);
                reject(error);
            };
            this.client.once('ready', () => resolve());
            this.client.once('close', () => fail(new Error('SSH connection closed')));
            this.client.on('error', error => {
                fail(error);
                this.client.destroy();
            });
            this.client.connect(config);
        });
    }
}

export class RemoteHost implements Host {
    readonly name: string;
    private session?: Session;

    constructor(private readonly options: RemoteHostOptions) {
        this.name = this.options.name ?? this.options.host;
    }

    private getSession(): Session {
        if (!this.session) {
            const {name, ...config} = this.options;
            if (typeof config.privateKey === 'string') {
                const path = config.privateKey;
                config.privateKey = readFileSync(path.startsWith('~/') ? join(homedir(), path.slice(2)) : path);
            }
            const session = new Session(config);
            this.session = session;
            const invalidate = () => {
                if (this.session === session) this.session = undefined;
            };
            session.lifetime.signal.addEventListener('abort', invalidate, {once: true});
            void session.ready.catch(invalidate);
        }
        return this.session;
    }

    async connect(): Promise<void> {
        await this.getSession().ready;
    }

    async disconnect(): Promise<void> {
        const session = this.session;
        if (!session) return;
        this.session = undefined;
        session.client.end();
        await session.closed;
    }

    async command(command: string, options: CommandOptions = {}): Promise<CommandResult> {
        options.signal?.throwIfAborted();
        const script = buildScript(command, options);
        const signals = options.signal ? [options.signal] : [];
        if (options.timeout !== undefined) signals.push(AbortSignal.timeout(options.timeout));
        const session = this.getSession();
        const signal = AbortSignal.any([...signals, session.lifetime.signal]);
        let channel: ClientChannel | undefined;
        const abort = () => channel?.close();
        signal.addEventListener('abort', abort, {once: true});
        try {
            return await cancellable(signal, async () => {
                await session.ready;
                signal.throwIfAborted();
                return new Promise<CommandResult>((resolve, reject) => {
                    session.client.exec(script, (error, stream) => {
                        if (error) return reject(error);
                        channel = stream;
                        stream.on('error', reject);
                        if (signal.aborted) return stream.close();
                        const stdout: Buffer[] = [];
                        const stderr: Buffer[] = [];
                        stream.on('data', (chunk: Buffer) => stdout.push(chunk));
                        stream.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
                        stream.on('close', (code: number | null) => {
                            if (typeof code !== 'number') return reject(new Error('SSH command closed without exit code'));
                            resolve({
                                code,
                                stdout: Buffer.concat(stdout).toString(),
                                stderr: Buffer.concat(stderr).toString(),
                            });
                        });
                        stream.end(options.stdin ?? '');
                    });
                });
            });
        } finally {
            signal.removeEventListener('abort', abort);
        }
    }

    upload(source: string | {content: string}, destination: string): Promise<void> {
        return typeof source === 'string'
            ? this.transfer('fastPut', source, destination)
            : this.transfer('writeFile', destination, source.content);
    }

    download(source: string, destination: string): Promise<void> {
        return this.transfer('fastGet', source, destination);
    }

    private async transfer(method: 'fastPut' | 'fastGet' | 'writeFile', source: string, destination: string): Promise<void> {
        const session = this.getSession();
        await session.ready;
        await cancellable(session.lifetime.signal, () => new Promise<void>((resolve, reject) => {
            session.client.sftp((error, sftp) => {
                if (error) return reject(error);
                sftp.on('error', reject);
                sftp[method](source, destination, error => {
                    sftp.end();
                    if (error) reject(error);
                    else resolve();
                });
            });
        }));
    }
}

async function cancellable<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    let abort: () => void;
    const cancelled = new Promise<never>((_, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, {once: true});
    });
    try {
        return await Promise.race([run(), cancelled]);
    } finally {
        signal.removeEventListener('abort', abort!);
    }
}

function buildScript(command: string, options: CommandOptions): string {
    const parts = Object.entries(options.env ?? {}).map(([key, value]) => {
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) throw new Error('Invalid environment variable name');
        return `export ${key}=${quote(value)}`;
    });
    if (options.cwd) parts.push('cd -- ' + quote(options.cwd) + ' || exit 1');
    parts.push(command);
    const script = parts.join(' && ');
    return options.sudo ? 'sudo -n -- sh -c ' + quote(script) : script;
}
