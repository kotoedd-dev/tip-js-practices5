export function createShutdown({ server, pool, logger, timeoutMs = 10000, onStart = () => {} }) {
  let shutdownPromise;

  return function shutdown(signal) {
    if (shutdownPromise) {
      return shutdownPromise;
    }

    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Превышено время завершения работы.')), timeoutMs);
    });
    const close = Promise.resolve()
      .then(
        () =>
          new Promise((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
          }),
      )
      .then(() => pool.end());

    shutdownPromise = Promise.race([close, deadline])
      .then(() => logger.info('shutdown_complete', { signal }))
      .catch((error) => {
        logger.error('shutdown_failed', { signal });
        throw error;
      })
      .finally(() => clearTimeout(timer));

    onStart();
    logger.info('shutdown_started', { signal });
    return shutdownPromise;
  };
}
