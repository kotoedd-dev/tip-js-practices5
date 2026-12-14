import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../../src/app.js';
import { createShutdown } from '../../src/lifecycle.js';
import { request, startServer } from '../support/http.js';

const version = '1.0.0';

async function withHealth(testContext, options) {
  const running = await startServer(createApp({ releaseVersion: version, ...options }));
  testContext.after(running.close);
  return running.origin;
}

test('GET /health/live отвечает 200 без обращения к PostgreSQL', async (t) => {
  let calls = 0;
  const store = {
    async ping() {
      calls += 1;
      throw new Error('ping forbidden');
    },
  };
  const origin = await withHealth(t, { store });
  const result = await request(origin, '/health/live');
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.body, { status: 'ok' });
  assert.equal(calls, 0);
});

test('GET /health/ready отвечает 200 и сообщает версию при доступной базе', async (t) => {
  let calls = 0;
  const store = {
    async ping() {
      calls += 1;
      return true;
    },
  };
  const origin = await withHealth(t, { store });
  const result = await request(origin, '/health/ready');
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.body, { status: 'ready', version });
  assert.equal(calls, 1);
});

test('GET /health/ready отвечает 503 без внутренних деталей при отказе базы', async (t) => {
  const store = {
    async ping() {
      throw new Error('private connection information');
    },
  };
  const origin = await withHealth(t, { store });
  const result = await request(origin, '/health/ready');
  assert.equal(result.response.status, 503);
  assert.deepEqual(result.body, { status: 'not_ready', version });
});

test('вариант 4: readiness отдаёт 503 с начала shutdown до закрытия HTTP', async (t) => {
  let acceptingTraffic = true;
  let finishClosing;
  const origin = await withHealth(t, {
    store: {
      async ping() {
        return true;
      },
    },
    isAcceptingTraffic: () => acceptingTraffic,
  });
  assert.equal((await request(origin, '/health/ready')).response.status, 200);

  const shutdown = createShutdown({
    server: {
      close(done) {
        finishClosing = done;
      },
    },
    pool: { async end() {} },
    logger: { info() {}, error() {} },
    onStart() {
      acceptingTraffic = false;
    },
  });
  const closing = shutdown('SIGTERM');
  assert.equal(acceptingTraffic, false);
  try {
    const ready = await request(origin, '/health/ready');
    assert.equal(ready.response.status, 503);
    assert.deepEqual(ready.body, { status: 'not_ready', version });
    assert.equal((await request(origin, '/health/live')).response.status, 200);
  } finally {
    finishClosing();
    await closing;
  }
});
