import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import type { FastifyReply } from 'fastify';
import type { EngineEvent } from '@ipl/engine';
import { env } from './config.js';

export interface RealtimeMetrics {
  socketCount: number;
  sseCount: number;
  lastEventLatencyMs: number;
  eventsBroadcasted: number;
}

export class RealtimeHub {
  private io: SocketIOServer | null = null;
  private sseClients = new Map<string, Set<FastifyReply>>();
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private metrics: RealtimeMetrics = {
    socketCount: 0,
    sseCount: 0,
    lastEventLatencyMs: 0,
    eventsBroadcasted: 0,
  };

  async init(httpServer: HttpServer): Promise<void> {
    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: env.CORS_ORIGIN,
        credentials: true,
      },
      transports: ['websocket', 'polling'],
    });

    if (env.REDIS_URL) {
      try {
        this.pubClient = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 2 });
        this.subClient = this.pubClient.duplicate();
        await Promise.all([this.pubClient.connect(), this.subClient.connect()]);
        this.io.adapter(createAdapter(this.pubClient, this.subClient));
      } catch {
        // Fallback to default in-memory adapter if Redis is unavailable
        this.pubClient?.disconnect();
        this.subClient?.disconnect();
        this.pubClient = null;
        this.subClient = null;
      }
    }

    this.io.on('connection', (socket) => {
      this.metrics.socketCount += 1;

      socket.on('join:auction', (auctionId: string) => {
        if (typeof auctionId === 'string' && auctionId.length > 0) {
          socket.join(`auction:${auctionId}`);
        }
      });

      socket.on('leave:auction', (auctionId: string) => {
        if (typeof auctionId === 'string' && auctionId.length > 0) {
          socket.leave(`auction:${auctionId}`);
        }
      });

      socket.on('disconnect', () => {
        this.metrics.socketCount = Math.max(0, this.metrics.socketCount - 1);
      });
    });
  }

  registerSseClient(auctionId: string, reply: FastifyReply): () => void {
    let set = this.sseClients.get(auctionId);
    if (!set) {
      set = new Set();
      this.sseClients.set(auctionId, set);
    }
    set.add(reply);
    this.metrics.sseCount += 1;

    return () => {
      set?.delete(reply);
      this.metrics.sseCount = Math.max(0, this.metrics.sseCount - 1);
    };
  }

  broadcast(event: EngineEvent): void {
    if (env.LIVE_FEED_KILL_SWITCH) return;
    const start = performance.now();

    if (this.io) {
      this.io.to(`auction:${event.auctionId}`).emit('auction:event', event);
      this.io.to(`auction:${event.auctionId}`).emit(event.type, event);
    }

    const clients = this.sseClients.get(event.auctionId);
    if (clients && clients.size > 0) {
      const frame = `id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
      for (const reply of clients) {
        try {
          reply.raw.write(frame);
        } catch {
          clients.delete(reply);
        }
      }
    }

    this.metrics.eventsBroadcasted += 1;
    this.metrics.lastEventLatencyMs = Math.round((performance.now() - start) * 100) / 100;
  }

  getMetrics(): RealtimeMetrics {
    return { ...this.metrics };
  }

  async close(): Promise<void> {
    if (this.io) {
      await this.io.close();
      this.io = null;
    }
    this.pubClient?.disconnect();
    this.subClient?.disconnect();
    this.sseClients.clear();
  }
}

export const realtimeHub = new RealtimeHub();
