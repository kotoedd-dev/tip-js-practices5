import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { createLogger, requestLogger } from '../../src/logger.js';

const timestamp = '2026-01-01T10:00:00.000Z';

function collect(level = 'info') {
  const lines = [];
  const logger = createLogger({
    level,
    output: (line) => lines.push(line),
    clock: () => new Date(timestamp),
  });
  return { logger, lines };
}

test('logger пишет одну JSON-запись с обязательными полями', () => {
  const { logger, lines } = collect();
  logger.info('server_started', { port: 5505 });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].split('\n').length, 2);
  assert.deepEqual(JSON.parse(lines[0]), {
    timestamp,
    level: 'info',
    event: 'server_started',
    port: 5505,
  });
});

test('logger отбрасывает события ниже настроенного уровня', () => {
  const { logger, lines } = collect('warn');
  logger.debug('a');
  logger.info('b');
  logger.warn('c');
  logger.error('d');
  assert.deepEqual(
    lines.map((line) => JSON.parse(line).level),
    ['warn', 'error'],
  );
});

test('logger скрывает password, authorization, cookie и connectionString', () => {
  const { logger, lines } = collect();
  logger.info('check', {
    Password: 'value-one',
    nested: { authorization: 'value-two', COOKIE: 'value-three', connectionString: 'value-four' },
  });
  assert.doesNotMatch(lines[0], /value-/);
  const record = JSON.parse(lines[0]);
  assert.equal(record.Password, '[REDACTED]');
  assert.deepEqual(record.nested, {
    authorization: '[REDACTED]',
    COOKIE: '[REDACTED]',
    connectionString: '[REDACTED]',
  });
});

test('requestLogger возвращает X-Request-Id и фиксирует метод, путь, статус и durationMs', () => {
  const { logger, lines } = collect();
  const response = new EventEmitter();
  response.statusCode = 201;
  response.headers = new Map();
  response.setHeader = (key, value) => response.headers.set(key, value);
  let ran = false;
  const times = [10, 14.25];
  const middleware = requestLogger({
    logger,
    createRequestId: () => 'req-1',
    clock: () => times.shift(),
  });
  middleware({ method: 'POST', originalUrl: '/api/tasks?q=private' }, response, () => {
    ran = true;
  });
  assert.equal(ran, true);
  assert.equal(response.headers.get('X-Request-Id'), 'req-1');
  assert.equal(lines.length, 0);
  response.emit('finish');
  assert.deepEqual(JSON.parse(lines[0]), {
    timestamp,
    level: 'info',
    event: 'http_request',
    requestId: 'req-1',
    method: 'POST',
    path: '/api/tasks',
    status: 201,
    durationMs: 4.25,
  });
});
