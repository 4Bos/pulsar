# Pulsar

Pulsar runs TypeScript playbooks to configure Linux servers. Each call to
`Player.play()` opens an SSH connection, runs the playbook, and closes the
connection even if the playbook fails. The report includes individual task
results and a summary of the entire run.

## Quick start

CI tests Node.js 22 and 24. Run these commands from the repository root.

```sh
npm ci
npx ts-node examples/demo.ts
```

The [demo](examples/demo.ts) runs the same task twice in memory. The first run
returns `changed` and the second returns `ok`. No SSH server or Docker is required.

## Run a playbook over SSH

Save the following example in the `examples/` directory. Replace the hostname and
username, then set `SERVER_HOST_KEY` to the verified SSH host public key. Use only
the base64 portion of the key, without the algorithm prefix or trailing comment.

```ts
import {ConsoleReporter, defineTask, Player, RemoteHost, result} from '../src';

const expectedKey = process.env.SERVER_HOST_KEY;
if (!expectedKey) throw new Error('Missing SERVER_HOST_KEY');
const host = new RemoteHost({
    host: 'server.example.org',
    username: 'deploy',
    privateKey: '~/.ssh/id_ed25519',
    hostVerifier: key => key.toString('base64') === expectedKey,
});
const player = new Player({host, reporters: [new ConsoleReporter()]});
const check = defineTask('Read hostname', async ({host, signal}) => {
    const response = await host.command('hostname', {signal});
    if (response.code !== 0) return result.failed(new Error(response.stderr));
    return result.ok(response.stdout.trim());
});

player.play(async ({run}) => {
    const response = await run(check, {timeout: 5000, retries: 1, retryDelay: 500});
    if (response.status === 'ok') console.log(response.data);
}).catch(() => {
    process.exitCode = 1;
});
```

`RemoteHost` accepts either a `password` or a `privateKey` (file path or Buffer)
with an optional `passphrase`. Without `hostVerifier`, Pulsar does not verify the
server key. When using a host outside `Player`, call `disconnect()` in a `finally` block.

## Tasks and error handling

- `defineTask(name, run)` creates a task that runs only when invoked. Await each
  call to `run()`.
- Return `result.ok(data?)` if the desired state already exists or
  `result.changed(data?)` if the task modified it. Use `result.skipped(reason?)`
  to skip a task and `result.failed(error)` to report a failure.
- `retries` sets the number of additional attempts and defaults to zero.
  Both `retryDelay` and `timeout` use milliseconds. The timeout applies to each
  attempt. Pass `signal` to commands. A remote process or SFTP transfer may
  continue after a timeout, so only retry operations that are safe to repeat.
- After the last failed attempt, `Player.play()` rejects with a `PlayError`.
  Inspect `error.report` for the partial report and `error.cause` for the cause.
  With `ignoreErrors: true`, the task returns `failed` and the playbook continues.
  The summary still counts the failure.
- `report.summary` contains `total`, `ok`, `changed`, `skipped`, and `failed`.
  Each entry in `report.tasks` counts all attempts in its `attempts` field.
  Pulsar prints progress only when you configure a reporter.

## Modules

| Task passed to `run()` | Behavior |
| --- | --- |
| `apt.install(['nginx', 'git'])` | Checks each package and installs missing ones |
| `file.upload({source: './index.html', destination: '/var/www/html/index.html'})` | Compares SHA-256 hashes and uploads new or changed files to an existing directory |
| `file.upload({content: 'ready', destination: '/tmp/status'})` | Uploads inline text when the contents differ |
| `file.createDirectory({path: '/srv/app', recursive: true, mode: '0755'})` | Creates a directory and optionally sets its mode, owner and group. Also accepts a path string |
| `service.restart('nginx')` | Restarts the service on every call |
| `npm.installPackage({name: 'typescript', version: '5.9.2', path: '/srv/app'})` | Accepts a name or options. Use `global: true` for global installation |
| `mysql.createDatabase({name: 'app', encoding: 'utf8mb4'})` | Creates a database and also accepts a name string |
| `mysql.createUser({username, password, host})` | Creates a MySQL user |
| `mysql.grantPrivilege({type, level, user})` | Grants privileges using trusted SQL fragments |

The npm task skips installed packages when the version is omitted or matches
the installed version exactly. Creating an existing database or user may fail.
Successful GRANT statements always return `changed`.

## Nginx example

The [playbook](examples/nginx-static-website/playbook.ts) installs Nginx,
replaces `/var/www/html/index.html`, and restarts the service. Use a test server
with APT, SSH, and sufficient privileges. This example uses password authentication
without host key verification. Set `SERVER_HOST`, `SERVER_PORT`, `SERVER_USER`,
and `SERVER_PASS` in the process environment. Keep secrets out of the tracked
example file.

```sh
npx ts-node examples/nginx-static-website/playbook.ts
```

## Development

[src/index.ts](src/index.ts) exports the public API. Examples in this repository
use relative imports. When using the installed package, import from `pulsar`.

Run `npm run build` to generate the package entry point (`dist/index.js`) and
TypeScript declarations (`dist/index.d.ts`).

### Build and test

```sh
npm run typecheck
npm run build
npm test -- --run src/core src/reporters
npm test -- --run
```

The full suite uses Docker through Testcontainers, the images
`4bos/pulsar:ssh-0.1`, `4bos/pulsar:mysql-0.1` and `4bos/pulsar:npm-0.1`,
and access to APT repositories and the npm registry.
