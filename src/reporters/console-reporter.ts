import {stripVTControlCharacters} from 'node:util';
import type {Host} from '../core/host';
import type {PlayResult} from '../core/player';
import type {Reporter} from '../core/reporter';
import type {TaskReport} from '../core/task-runner';

interface Output {
    write(text: string): unknown;
    isTTY?: boolean;
    columns?: number;
}

const colors = {ok: 32, changed: 33, skipped: 36, failed: 31};

function duration(ms: number): string {
    return ms < 1000 ? Math.round(ms) + 'ms' : (ms / 1000).toFixed(2) + 's';
}

function clean(text: string): string {
    return stripVTControlCharacters(text).replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ').trim();
}

export class ConsoleReporter implements Reporter {
    private timer?: ReturnType<typeof setInterval>;
    private readonly interactive: boolean;

    constructor(private readonly output: Output = process.stdout) {
        this.interactive = !!output.isTTY && process.env.TERM !== 'dumb' && !process.env.CI;
    }

    private paint(text: string, color: number): string {
        return this.interactive && !process.env.NO_COLOR
            ? `\x1b[${color}m${text}\x1b[0m` : text;
    }

    private stop(): void {
        if (!this.timer) return;
        clearInterval(this.timer);
        this.timer = undefined;
        this.output.write('\r\x1b[2K');
    }

    onPlayStart(host: Host): void {
        this.stop();
        this.output.write(`PULSAR  ${clean(host.name)}\n\n`);
    }

    onTaskStart(name: string): void {
        this.stop();
        const label = clean(name);
        if (!this.interactive) {
            this.output.write(`  RUN      ${label}\n`);
            return;
        }
        const start = performance.now();
        const frames = ['|', '/', '-', '\\'];
        let frame = 0;
        const draw = () => {
            const prefix = `  ${frames[frame++ % frames.length]} ${duration(performance.now() - start)}  `;
            const width = Math.max(0, (this.output.columns ?? 80) - 1);
            const line = Array.from(prefix + label).slice(0, width).join('');
            this.output.write('\r\x1b[2K' + line);
        };
        draw();
        this.timer = setInterval(draw, 100);
        this.timer.unref();
    }

    onTaskFinish({name, result, attempts, duration: ms}: TaskReport): void {
        this.stop();
        const status = this.paint(result.status.toUpperCase().padEnd(8), colors[result.status]);
        const retries = attempts > 1 ? `  (${attempts} attempts)` : '';
        this.output.write(`  ${status} ${clean(name)}  ${duration(ms)}${retries}\n`);
        if (result.status === 'failed') this.output.write(`           ${clean(result.error.message)}\n`);
        if (result.status === 'skipped' && result.reason) {
            this.output.write(`           ${clean(result.reason)}\n`);
        }
    }

    onPlayFinish(report: PlayResult): void {
        this.stop();
        for (const error of report.errors ?? []) {
            if (report.tasks.some(({result}) => result.status === 'failed' && result.error === error)) continue;
            const message = error instanceof Error ? error.message : String(error);
            this.output.write(`  ${this.paint('ERROR', 31)}    ${clean(message)}\n`);
        }
        const {total, ok, changed, skipped, failed} = report.summary;
        this.output.write(
            `\nSUMMARY  ${clean(report.host)}  ${duration(report.duration)}\n` +
            `  Total ${total}  OK ${ok}  Changed ${changed}  Skipped ${skipped}  Failed ${failed}\n\n`,
        );
    }
}
