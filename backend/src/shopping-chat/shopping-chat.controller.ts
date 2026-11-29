import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  CurrentActor,
  type AuthenticatedActor,
} from '../shared/decorators/current-actor.decorator.js';
import { AuthGuard } from '../shared/guards/auth.guard.js';
import { ShoppingChatMessageDto } from './shopping-chat.dto.js';
import { ShoppingChatService } from './shopping-chat.service.js';

const MAX_CHAT_IMAGE_BYTES = 5 * 1024 * 1024;
const acceptedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function hasValidImageSignature(image: Express.Multer.File) {
  if (image.mimetype === 'image/jpeg')
    return image.buffer[0] === 0xff && image.buffer[1] === 0xd8;
  if (image.mimetype === 'image/png')
    return image.buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return (
    image.mimetype === 'image/webp' &&
    image.buffer.toString('ascii', 0, 4) === 'RIFF' &&
    image.buffer.toString('ascii', 8, 12) === 'WEBP'
  );
}

function assertValidImage(image?: Express.Multer.File): Express.Multer.File {
  if (
    !image ||
    !acceptedImageTypes.has(image.mimetype) ||
    !hasValidImageSignature(image)
  )
    throw new BadRequestException({ code: 'INVALID_CHAT_IMAGE' });
  return image;
}

@Controller('shopping')
export class ShoppingImageSearchController {
  constructor(private readonly chat: ShoppingChatService) {}

  // Public storefront search by image; visitors do not need an account.
  @Post('image-search')
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_CHAT_IMAGE_BYTES, files: 1 },
    }),
  )
  searchByImage(@UploadedFile() image?: Express.Multer.File) {
    return this.chat.imageSearch(assertValidImage(image));
  }
}

@Controller('shopping-chat')
@UseGuards(AuthGuard)
export class ShoppingChatController {
  constructor(private readonly chat: ShoppingChatService) {}

  @Get('conversation')
  getConversation(@CurrentActor() actor: AuthenticatedActor) {
    return this.chat.getConversation(actor.userId);
  }

  @Delete('conversation')
  deleteConversation(@CurrentActor() actor: AuthenticatedActor) {
    return this.chat.deleteConversation(actor.userId);
  }

  @Post('messages')
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_CHAT_IMAGE_BYTES, files: 1 },
    }),
  )
  sendJson(
    @CurrentActor() actor: AuthenticatedActor,
    @Body() body: ShoppingChatMessageDto,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    const validImage = image ? assertValidImage(image) : undefined;
    return this.chat.sendMessage(actor.userId, body, validImage);
  }
}
