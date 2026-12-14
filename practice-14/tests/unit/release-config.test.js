import assert from 'node:assert/strict';
import test from 'node:test';
import { readConfig } from '../../src/config.js';

const env = { DATABASE_URL: 'postgresql://example' };

test('readConfig читает API_HOST и отклоняет пробельное значение', () => {
  assert.equal(readConfig({ ...env, API_HOST: '0.0.0.0' }).host, '0.0.0.0');
  for (const API_HOST of ['', ' ', '127.0.0.1 ', 'x'.repeat(256)]) {
    assert.throws(() => readConfig({ ...env, API_HOST }), /API_HOST/);
  }
});

test('readConfig применяет безопасные значения NODE_ENV, LOG_LEVEL и RELEASE_VERSION', () => {
  const { host, environment, logLevel, releaseVersion } = readConfig(env);
  assert.deepEqual(
    { host, environment, logLevel, releaseVersion },
    {
      host: '127.0.0.1',
      environment: 'development',
      logLevel: 'info',
      releaseVersion: '0.0.0-local',
    },
  );
});

test('readConfig отклоняет неизвестные environment, log level и release version', () => {
  assert.throws(() => readConfig({ ...env, NODE_ENV: 'staging' }), /NODE_ENV/);
  assert.throws(() => readConfig({ ...env, LOG_LEVEL: 'verbose' }), /LOG_LEVEL/);
  assert.throws(() => readConfig({ ...env, RELEASE_VERSION: 'v 1' }), /RELEASE_VERSION/);
  const config = readConfig({
    ...env,
    NODE_ENV: 'test',
    LOG_LEVEL: 'warn',
    RELEASE_VERSION: '1.0.0-rc_1',
  });
  assert.equal(config.releaseVersion, '1.0.0-rc_1');
  assert.equal(config.logLevel, 'warn');
  assert.equal(config.environment, 'test');
});

test('readConfig запрещает ENABLE_DEBUG_RESET=true в production', () => {
  assert.throws(
    () => readConfig({ ...env, NODE_ENV: 'production', ENABLE_DEBUG_RESET: 'true' }),
    /ENABLE_DEBUG_RESET/,
  );
  assert.equal(readConfig({ ...env, NODE_ENV: 'production' }).enableDebugReset, false);
});
