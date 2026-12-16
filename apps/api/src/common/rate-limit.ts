import { type CanActivate, type ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { accountEmail } from '../auth/account-email.js';

export interface Limit {
  limit: number;
  ttlMs: number;
}

/** `default` counts per client address; `account` per account named in the body (sign-in guessing). */
export interface Limits {
  default?: Limit;
  account?: Limit;
}

export const minutes = (n: number) => n * 60_000;

const DEFAULTS: Required<Limits> = {
  default: { limit: 300, ttlMs: minutes(1) },
  account: { limit: 1000, ttlMs: minutes(15) },
};

/** Tightens the limits of one route, e.g. `@RateLimit({ default: { limit: 10, ttlMs: minutes(15) } })`. */
export const RateLimit = Reflector.createDecorator<Limits>();

/**
 * Fixed-window rate limiting, counted per route. Kept in memory: on serverless each warm instance
 * counts on its own, which is enough for a test deployment; move to Redis/Postgres for production.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private nextSweep = 0;

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const route = `${context.getClass().name}.${context.getHandler().name}`;
    const custom = this.reflector.get(RateLimit, context.getHandler()) ?? {};
    const now = Date.now();
    this.sweep(now);

    const checks: [string, Limit, string][] = [
      ['default', custom.default ?? DEFAULTS.default, req.ip ?? 'unknown'],
      ['account', custom.account ?? DEFAULTS.account, accountEmail(req)],
    ];
    for (const [name, rule, tracker] of checks) {
      if (!tracker) continue;
      const key = `${name}:${route}:${tracker}`;
      let entry = this.hits.get(key);
      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + rule.ttlMs };
        this.hits.set(key, entry);
      }
      entry.count += 1;
      if (entry.count > rule.limit) {
        http.getResponse<Response>().setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
        throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
      }
    }
    return true;
  }

  private sweep(now: number) {
    if (now < this.nextSweep) return;
    this.nextSweep = now + minutes(1);
    for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
  }
}
