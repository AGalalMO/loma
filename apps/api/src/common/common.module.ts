import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service.js';
import { FileStorage } from './file-storage.js';
import { CorePolicy, PlatformPolicy, SelfPolicy } from './policies.js';

@Global()
@Module({
  providers: [AuditService, FileStorage, CorePolicy, PlatformPolicy, SelfPolicy],
  exports: [AuditService, FileStorage],
})
export class CommonModule {}
