export interface Host {
    readonly name: string;

    connect(): Promise<void>;
    disconnect(): Promise<void>;

    /** A non-zero exit code is a result. Transport errors reject the promise. */
    command(command: string, options?: CommandOptions): Promise<CommandResult>;
    upload(source: string | {content: string}, destination: string): Promise<void>;
    download(source: string, destination: string): Promise<void>;
}

export interface CommandOptions {
    cwd?: string;
    env?: Record<string, string>;
    sudo?: boolean;
    /** Milliseconds. */
    timeout?: number;
    stdin?: string;
    signal?: AbortSignal;
}

export interface CommandResult {
    code: number;
    stdout: string;
    stderr: string;
}
