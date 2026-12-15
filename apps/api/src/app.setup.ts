import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Env } from './config/env.js';

/** Everything `main.ts` sets on the app besides listening, shared with the e2e tests. */
export function configureApp(app: NestExpressApplication, config: Env) {
  // Behind a load balancer the client's address is in X-Forwarded-For; trusting it otherwise
  // would let anyone choose their own address, and so their rate limit.
  if (config.TRUST_PROXY) app.set('trust proxy', 1);

  app.setGlobalPrefix('api');
  // Unsafe requests (POST, PATCH, DELETE) from another site are refused, so a page elsewhere can't
  // act with a signed-in user's cookie. The web app is trusted; it also proxies /api on its own origin.
  app.enableCsrfProtection({ trustedOrigins: config.WEB_ORIGINS });
  app.useSecurityHeaders();
  return app;
}
