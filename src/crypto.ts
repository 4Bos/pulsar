import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';

export function sha256string(content: string): string {
    return createHash('sha256').update(content).digest('hex');
}

export async function sha256file(filename: string, signal?: AbortSignal): Promise<string> {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(filename, {signal})) hash.update(chunk);
    return hash.digest('hex');
}
