import { Global, Module } from '@nestjs/common';
import { AuthController, MeController } from './auth.controller.js';
import { AuthUserLoader } from './auth-user.loader.js';
import { CredentialsService } from './credentials.service.js';
import { SessionAuth } from './session-auth.provider.js';
import { DatabaseSessionStore } from './session.store.js';

@Global()
@Module({
  controllers: [AuthController, MeController],
  providers: [DatabaseSessionStore, SessionAuth, AuthUserLoader, CredentialsService],
  exports: [CredentialsService],
})
export class AuthModule {}
