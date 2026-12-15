import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, SessionCookieProvider, type SessionRecord } from '@nestjs/authentication';
import type { AuthUser } from './auth-user.js';
import { AuthUserLoader } from './auth-user.loader.js';

/** Signs in browser requests by their session cookie. */
@Injectable()
export class SessionAuth extends SessionCookieProvider<AuthUser> {
  constructor(
    private readonly loader: AuthUserLoader,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  // Runs on every request with a live session. Null (deactivated user, suspended company) ends the session.
  validate(session: SessionRecord) {
    return this.loader.load(session.userId);
  }
}
