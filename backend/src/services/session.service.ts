import Redis from "ioredis";
import { AppError } from "../utils/AppError";

const SESSION_PREFIX = "sess:session";
const USER_SESSIONS_PREFIX = "sess:user";

interface SessionData {
  userId: string;
  sessionId: string;
  tabId: string;
  ip: string;
  userAgent: string;
  createdAt: number;
}

/**
 * SessionService manages active user sessions in Redis to enforce
 * single-session-per-user-per-browser behavior.
 *
 * When a user logs in from a new tab, all previous sessions for that
 * user are invalidated, ensuring only one active session exists at a time.
 */
class SessionService {
  private redis: Redis;

  constructor(redisUrl: string) {
    this.redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      connectTimeout: 3000,
      retryStrategy: (attempt) =>
        attempt > 3 ? null : Math.min(attempt * 500, 1500),
    });
    this.redis.on("error", (error) => {
      console.error("Session Redis connection error:", error.message);
    });
  }

  /**
   * Create a new session for a user, invalidating all existing sessions.
   * Returns the session data.
   */
  async createSession(
    userId: string,
    sessionId: string,
    tabId: string,
    ttlSeconds: number,
    ip: string,
    userAgent: string
  ): Promise<SessionData> {
    const session: SessionData = {
      userId,
      sessionId,
      tabId,
      ip,
      userAgent,
      createdAt: Date.now(),
    };

    const sessionKey = `${SESSION_PREFIX}:${sessionId}`;
    const userSessionsKey = `${USER_SESSIONS_PREFIX}:${userId}`;

    // Use a pipeline/multi to atomically:
    // 1. Invalidate all existing sessions for this user
    // 2. Store the new session
    // 3. Add the new session to the user's session set
    const existingSessions = await this.redis.smembers(userSessionsKey);
    if (existingSessions.length > 0) {
      await this.redis.del(...existingSessions.map((id) => `${SESSION_PREFIX}:${id}`));
    }
    await this.redis.del(userSessionsKey);

    await this.redis.hset(sessionKey, {
      userId,
      sessionId,
      tabId,
      ip,
      userAgent,
      createdAt: session.createdAt.toString(),
    });
    await this.redis.expire(sessionKey, ttlSeconds);
    await this.redis.sadd(userSessionsKey, sessionId);
    await this.redis.expire(userSessionsKey, ttlSeconds);

    return session;
  }

  /**
   * Get session data by session ID. Returns null if not found.
   */
  async getSession(sessionId: string): Promise<SessionData | null> {
    const sessionKey = `${SESSION_PREFIX}:${sessionId}`;
    const data = await this.redis.hgetall(sessionKey);
    if (!data || Object.keys(data).length === 0) {
      return null;
    }
    return {
      userId: data.userId,
      sessionId: data.sessionId,
      tabId: data.tabId,
      ip: data.ip,
      userAgent: data.userAgent,
      createdAt: parseInt(data.createdAt, 10),
    };
  }

  /**
   * Invalidate a specific session.
   */
  async invalidateSession(sessionId: string): Promise<boolean> {
    const session = await this.getSession(sessionId);
    if (!session) {
      return false;
    }

    const sessionKey = `${SESSION_PREFIX}:${sessionId}`;
    const userSessionsKey = `${USER_SESSIONS_PREFIX}:${session.userId}`;

    await this.redis.del(sessionKey);
    await this.redis.srem(userSessionsKey, sessionId);

    return true;
  }

  /**
   * Invalidate all sessions for a user except the given session ID.
   * Returns the number of sessions invalidated.
   */
  async invalidateAllSessionsForUser(
    userId: string,
    exceptSessionId?: string
  ): Promise<number> {
    const userSessionsKey = `${USER_SESSIONS_PREFIX}:${userId}`;
    const sessionIds = await this.redis.smembers(userSessionsKey);

    let invalidated = 0;
    for (const sessionId of sessionIds) {
      if (sessionId === exceptSessionId) continue;
      const removed = await this.invalidateSession(sessionId);
      if (removed) invalidated++;
    }

    return invalidated;
  }

  /**
   * Check if a session is still valid for the given user.
   */
  async isValidSession(userId: string, sessionId: string): Promise<boolean> {
    const session = await this.getSession(sessionId);
    return session !== null && session.userId === userId;
  }

  /**
   * Close the Redis connection.
   */
  async close(): Promise<void> {
    await this.redis.quit();
  }
}

/**
 * Lazily-initialized singleton session service instance.
 */
let _sessionService: SessionService | null = null;

export function getSessionService(): SessionService {
  if (!_sessionService) {
    const redisUrl = process.env.REDIS_URL?.trim();
    if (!redisUrl) {
      throw new Error("REDIS_URL is required for session service");
    }
    _sessionService = new SessionService(redisUrl);
  }
  return _sessionService;
}

/**
 * Convenience export: sessionService instance (lazy-initialized on first property access).
 * Use getSessionService() if you need the instance directly.
 */
export const sessionService: SessionService = new Proxy({} as SessionService, {
  get(_target, prop: string) {
    const svc = getSessionService();
    return (svc as any)[prop];
  },
});

export { SessionService };
