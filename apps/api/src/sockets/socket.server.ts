import type { Server as HttpServer } from 'node:http';
import { createAdapter } from '@socket.io/redis-adapter';
import type Redis from 'ioredis';
import { Server, type Socket } from 'socket.io';
import { getRedisClient } from '../cache/redis.js';
import { query } from '../config/database.js';
import { loadEnv } from '../config/env.js';
import type { JwtAccessPayload } from '../domain/types.js';
import { verifyAccessToken } from '../utils/jwt.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface AuthenticatedSocket extends Socket {
  data: {
    user?: JwtAccessPayload;
  };
}

let ioInstance: Server | null = null;
let pubClientRef: Redis | null = null;
let subClientRef: Redis | null = null;

export function tenantRoom(tenantId: string): string {
  return `tenant:${tenantId}`;
}

export function tenantAdminsRoom(tenantId: string): string {
  return `tenant:${tenantId}:admins`;
}

export function tenantUserRoom(tenantId: string, userId: string): string {
  return `tenant:${tenantId}:user:${userId}`;
}

export function tenantEventRoom(tenantId: string, eventId: string): string {
  return `tenant:${tenantId}:event:${eventId}`;
}

export function getSocketServer(): Server | null {
  return ioInstance;
}

export function disconnectUserSockets(tenantId: string, userId: string): void {
  if (!ioInstance) return;
  try {
    ioInstance.in(tenantUserRoom(tenantId, userId)).disconnectSockets(true);
  } catch {
    // Non-fatal
  }
}

export async function initSocketServer(httpServer: HttpServer): Promise<Server> {
  if (ioInstance) {
    return ioInstance;
  }

  const env = loadEnv();
  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  const baseRedis = getRedisClient();
  if (baseRedis) {
    pubClientRef = baseRedis.duplicate();
    subClientRef = baseRedis.duplicate();
    pubClientRef.on('error', () => undefined);
    subClientRef.on('error', () => undefined);
    io.adapter(createAdapter(pubClientRef, subClientRef));
  }

  // Authenticate every socket handshake via JWT access token
  io.use((socket: AuthenticatedSocket, next) => {
    try {
      const authToken =
        typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : undefined;
      const headerAuth = socket.handshake.headers.authorization;
      const bearerToken =
        headerAuth && headerAuth.startsWith('Bearer ')
          ? headerAuth.slice('Bearer '.length).trim()
          : undefined;

      const token = authToken ?? bearerToken;
      if (!token) {
        next(new Error('Unauthorized: missing token'));
        return;
      }

      const payload = verifyAccessToken(token);
      socket.data.user = payload;
      next();
    } catch {
      next(new Error('Unauthorized: invalid token'));
    }
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    const user = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    // Isolated tenant and personal user rooms
    void socket.join(tenantRoom(user.tenantId));
    void socket.join(tenantUserRoom(user.tenantId, user.sub));
    if (user.role === 'TENANT_ADMIN' || user.role === 'SUPER_ADMIN') {
      void socket.join(tenantAdminsRoom(user.tenantId));
    }
    if (user.role === 'SUPER_ADMIN') {
      void socket.join('platform:superadmins');
    }

    socket.on(
      'event:join',
      async (
        payload: { eventId?: string },
        ack?: (res: { ok: boolean; room?: string; error?: string }) => void
      ) => {
        const eventId = payload?.eventId?.trim();
        if (!eventId || !UUID_REGEX.test(eventId)) {
          ack?.({ ok: false, error: 'INVALID_EVENT_ID' });
          return;
        }

        // Strict tenant boundary check: reject joining event rooms from other tenants
        const res = await query<{ id: string }>(
          'SELECT id FROM events WHERE id = $1 AND tenant_id = $2 LIMIT 1',
          [eventId, user.tenantId]
        );
        if (!res.rowCount || res.rowCount === 0) {
          ack?.({ ok: false, error: 'FORBIDDEN_CROSS_TENANT_OR_MISSING_EVENT' });
          socket.emit('room:error', {
            code: 'FORBIDDEN',
            message: 'Event is not accessible within your organization',
          });
          return;
        }

        const room = tenantEventRoom(user.tenantId, eventId);
        await socket.join(room);
        ack?.({ ok: true, room });
      }
    );

    socket.on('event:leave', async (payload: { eventId?: string }) => {
      const eventId = payload?.eventId?.trim();
      if (!eventId || !UUID_REGEX.test(eventId)) return;
      await socket.leave(tenantEventRoom(user.tenantId, eventId));
    });
  });

  ioInstance = io;
  return io;
}

export async function closeSocketServer(): Promise<void> {
  if (ioInstance) {
    const io = ioInstance;
    ioInstance = null;
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
  }
  if (pubClientRef) {
    const p = pubClientRef;
    pubClientRef = null;
    await p.quit().catch(() => p.disconnect());
  }
  if (subClientRef) {
    const s = subClientRef;
    subClientRef = null;
    await s.quit().catch(() => s.disconnect());
  }
}
