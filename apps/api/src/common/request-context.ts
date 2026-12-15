import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

export interface RequestInfo {
  ip: string | null;
  userAgent: string | null;
}

const storage = new AsyncLocalStorage<RequestInfo>();

/** Who is calling, for the audit log. Empty outside a request (seed scripts, jobs). */
export function requestInfo(): RequestInfo {
  return storage.getStore() ?? { ip: null, userAgent: null };
}

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    storage.run({ ip: req.ip ?? null, userAgent: req.get('user-agent') ?? null }, next);
  }
}
