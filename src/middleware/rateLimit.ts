import rateLimit from "express-rate-limit";

import { AppError } from "./errorHandler";
import { logger } from "../utils/logger";

interface RateRecord {
  count: number;
  resetAt: number;
}

export class SocketRateLimiter {
  private readonly records = new Map<string, RateRecord>();

  public consume(key: string, max: number, windowMs: number): boolean {
    const now = Date.now();
    const record = this.records.get(key);

    if (!record || record.resetAt <= now) {
      this.records.set(key, {
        count: 1,
        resetAt: now + windowMs
      });
      return true;
    }

    if (record.count >= max) {
      return false;
    }

    record.count += 1;
    return true;
  }
}

export const createApiRateLimit = () =>
  rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (request, response) => {
      logger.warn({
        event: "http:rate_limit",
        message: "HTTP rate limit exceeded",
        ip: request.ip
      });
      response.status(429).json({
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests"
      });
    }
  });

export const assertRateLimit = (
  limiter: SocketRateLimiter,
  key: string,
  max: number,
  windowMs: number,
  event: string,
  userId?: string,
  ip?: string
): void => {
  const allowed = limiter.consume(key, max, windowMs);
  if (allowed) {
    return;
  }

  logger.warn({
    event,
    message: "Socket rate limit exceeded",
    userId,
    ip,
    code: "RATE_LIMIT_EXCEEDED"
  });
  throw new AppError(429, "RATE_LIMIT_EXCEEDED", "Too many requests");
};
