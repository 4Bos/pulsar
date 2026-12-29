import {GenericContainer, StartedTestContainer, Wait} from "testcontainers";
import {afterAll, afterEach, beforeAll} from "vitest";
import {RemoteHost} from './index';

export function prepareHost(image?: string) {
    let startedContainer: StartedTestContainer | null = null;

    beforeAll(async () => {
        const container = image
            ? await new GenericContainer(image)
            : await GenericContainer
                .fromDockerfile(__dirname + '/../docker')
                .withCache(true)
                .build();

        startedContainer = await container
            .withExposedPorts(22)
            .withWaitStrategy(Wait.forListeningPorts())
            .start();
    }, 5 * 60 * 1000);

    afterAll(async () => {
        await startedContainer?.stop();
    });

    const hosts = new Set<RemoteHost>();
    afterEach(async () => {
        await Promise.all([...hosts].map(host => host.disconnect()));
        hosts.clear();
    });

    return function() {
        if (!startedContainer) throw new Error('SSH container is not running');
        const host = new RemoteHost({
            host: startedContainer.getHost(),
            port: startedContainer.getMappedPort(22),
            username: 'root',
            password: '123456',
        });
        hosts.add(host);
        return host;
    };
}
