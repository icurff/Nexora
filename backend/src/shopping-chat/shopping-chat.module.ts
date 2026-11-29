import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { AppCacheModule } from '../shared/cache/cache.module.js';
import {
  ShoppingChatController,
  ShoppingImageSearchController,
} from './shopping-chat.controller.js';
import { ShoppingChatService } from './shopping-chat.service.js';

@Module({
  imports: [AuthModule, CatalogModule, AppCacheModule],
  controllers: [ShoppingChatController, ShoppingImageSearchController],
  providers: [ShoppingChatService],
})
export class ShoppingChatModule {}
