import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service.js';
import { CorePolicy, PlatformPolicy, SelfPolicy } from './policies.js';

@Global()
@Module({
  providers: [AuditService, CorePolicy, PlatformPolicy, SelfPolicy],
  exports: [AuditService],
})
export class CommonModule {}
