import { randomUUID } from 'node:crypto';

const levels = { debug: 10, info: 20, warn: 30, error: 40 };
const sensitiveKeys = new Set(['password', 'authorization', 'cookie', 'connectionstring']);

export function createLogger({
  level = 'info',
  output = (line) => process.stdout.write(line),
  clock = () => new Date(),
} = {}) {
  function write(severity, event, fields) {
    if (levels[severity] < levels[level]) {
      return;
    }
    const record = { ...fields, timestamp: clock().toISOString(), level: severity, event };
    const line = JSON.stringify(record, (key, value) =>
      sensitiveKeys.has(key.toLowerCase()) ? '[REDACTED]' : value,
    );
    output(line + '\n');
  }

  return Object.fromEntries(
    Object.keys(levels).map((severity) => [
      severity,
      (event, fields = {}) => write(severity, event, fields),
    ]),
  );
}

export function requestLogger({
  logger,
  createRequestId = randomUUID,
  clock = () => performance.now(),
}) {
  return (req, res, next) => {
    const requestId = createRequestId();
    const started = clock();
    res.setHeader('X-Request-Id', requestId);
    res.once('finish', () => {
      logger.info('http_request', {
        requestId,
        method: req.method,
        path: (req.originalUrl ?? req.url).split('?', 1)[0],
        status: res.statusCode,
        durationMs: Math.round((clock() - started) * 1000) / 1000,
      });
    });
    next();
  };
}
