import assert from 'node:assert/strict';
import test from 'node:test';
import { createShutdown } from '../../src/lifecycle.js';

function setup({ stalls = false } = {}) {
  const events = [];
  const server = {
    close(done) {
      events.push('close_http');
      if (!stalls) {
        done();
      }
    },
  };
  const pool = {
    async end() {
      events.push('close_pool');
    },
  };
  const logger = { info: (event) => events.push(event), error: (event) => events.push(event) };
  return {
    events,
    shutdown: createShutdown({
      server,
      pool,
      logger,
      timeoutMs: 20,
      onStart: () => events.push('not_ready'),
    }),
  };
}

test('shutdown прекращает приём запросов, закрывает pool и пишет итоговый лог', async () => {
  const { shutdown, events } = setup();
  await shutdown('SIGTERM');
  assert.deepEqual(events, [
    'not_ready',
    'shutdown_started',
    'close_http',
    'close_pool',
    'shutdown_complete',
  ]);
});

test('повторный shutdown возвращает тот же promise и не закрывает ресурсы дважды', async () => {
  const { shutdown, events } = setup();
  const first = shutdown('SIGTERM');
  assert.equal(shutdown('SIGINT'), first);
  await first;
  assert.equal(events.filter((event) => event === 'close_http').length, 1);
  assert.equal(events.filter((event) => event === 'close_pool').length, 1);
});

test('shutdown завершается ошибкой после ограниченного таймаута', async () => {
  const { shutdown, events } = setup({ stalls: true });
  await assert.rejects(() => shutdown('SIGTERM'), /Превышено время/);
  assert.ok(events.includes('shutdown_failed'));
  assert.ok(!events.includes('close_pool'));
});
