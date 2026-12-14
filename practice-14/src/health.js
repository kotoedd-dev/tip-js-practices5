import { Router } from 'express';

export function getHealthMetrics() {
  const { rss, heapUsed } = process.memoryUsage();
  return {
    uptimeSeconds: process.uptime(),
    memory: { rssBytes: rss, heapUsedBytes: heapUsed },
  };
}

export function createHealthRouter({ store, releaseVersion, isAcceptingTraffic = () => true }) {
  const router = Router({ caseSensitive: true });

  router.get('/live', (_req, res) => res.status(200).json({ status: 'ok' }));

  router.get('/ready', async (_req, res) => {
    let ready = false;
    try {
      ready = isAcceptingTraffic() && (await store.ping()) && isAcceptingTraffic();
    } catch {
      // Ошибка драйвера влияет только на признак готовности.
    }
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not_ready',
      version: releaseVersion,
    });
  });
  return router;
}
