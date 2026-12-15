import { env } from './config.js';
import { buildApp } from './app.js';
import { realtimeHub } from './realtime.js';
import { ManualAdapter } from './live-feed.js';

async function main() {
  const app = await buildApp();
  const manualAdapter = new ManualAdapter();
  await manualAdapter.start();

  await app.listen({
    port: env.API_PORT,
    host: env.API_HOST,
  });

  await realtimeHub.init(app.server);

  const shutdown = async () => {
    await manualAdapter.stop();
    await realtimeHub.close();
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
