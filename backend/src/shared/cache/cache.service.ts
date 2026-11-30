import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';

const CONNECT_TIMEOUT_MS = 2_000;
const COMMAND_TIMEOUT_MS = 2_000;

/**
 * Shared read-through cache for data that is identical for every account.
 * Entries live under the "nexora:cache:" namespace with a TTL; failures are
 * swallowed so callers fall back to the source of truth (best-effort cache).
 */
@Injectable()
export class AppCacheService implements OnModuleDestroy {
  private readonly redis = new Redis(
    process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
    {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: CONNECT_TIMEOUT_MS,
      commandTimeout: COMMAND_TIMEOUT_MS,
    },
  );

  constructor() {
    void this.redis.connect().catch(() => undefined);
  }

  isReady() {
    return this.redis.status === 'ready';
  }

  async getJson<T>(key: string): Promise<T | null> {
    try {
      const value = await this.redis.get(key);
      return value ? (JSON.parse(value) as T) : null;
    } catch {
      return null;
    }
  }

  async mgetJson<T>(keys: string[]): Promise<Array<T | null>> {
    if (keys.length === 0) return [];
    try {
      const values = await this.redis.mget(...keys);
      return values.map((value) => (value ? (JSON.parse(value) as T) : null));
    } catch {
      return keys.map(() => null);
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number) {
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // Cache is best-effort; the source of truth remains the database.
    }
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
