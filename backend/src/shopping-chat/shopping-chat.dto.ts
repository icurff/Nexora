import { IsString, IsUUID, MaxLength } from 'class-validator';

export class ShoppingChatMessageDto {
  @IsString()
  @MaxLength(2000)
  text = '';

  @IsUUID()
  clientMessageId!: string;
}
