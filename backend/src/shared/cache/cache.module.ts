import { Module } from '@nestjs/common';
import { AppCacheService } from './cache.service.js';

@Module({
  providers: [AppCacheService],
  exports: [AppCacheService],
})
export class AppCacheModule {}
