import http from 'node:http';
import { describe, expect, it } from 'vitest';
import { io as ioClient, type Socket } from 'socket.io-client';
import { RealtimeHub } from './realtime.js';

describe('RealtimeHub 1,000-viewer fan-out', () => {
  it('delivers an auction event to 1,000 connected viewers within 1 second', async () => {
    const server = http.createServer();
    const hub = new RealtimeHub();

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    await hub.init(server);

    const addr = server.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}`;
    const VIEWERS = 1000;
    const sockets: Socket[] = [];

    try {
      for (let offset = 0; offset < VIEWERS; offset += 100) {
        await Promise.all(
          Array.from({ length: 100 }, () => {
            return new Promise<void>((resolve, reject) => {
              const s = ioClient(url, {
                transports: ['websocket'],
                forceNew: true,
              });
              sockets.push(s);
              s.on('connect', () => {
                s.emit('join:auction', 'auc-bench');
                resolve();
              });
              s.on('connect_error', reject);
            });
          }),
        );
      }

      // Give room joins a brief moment to settle
      await new Promise((r) => setTimeout(r, 100));

      let received = 0;
      const start = performance.now();
      const allReceived = new Promise<void>((resolve) => {
        for (const s of sockets) {
          s.once('auction:event', () => {
            received += 1;
            if (received === VIEWERS) resolve();
          });
        }
      });

      hub.broadcast({
        seq: 1,
        auctionId: 'auc-bench',
        type: 'bid.placed',
        source: 'MANUAL',
        at: new Date().toISOString(),
        payload: { lotId: 'lot-1', franchiseSeasonId: 1, amountLakhs: 200 },
      });

      await allReceived;
      const elapsedMs = performance.now() - start;
      expect(received).toBe(VIEWERS);
      expect(elapsedMs).toBeLessThan(1000);
    } finally {
      for (const s of sockets) s.disconnect();
      await hub.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 30000);
});
