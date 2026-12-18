import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class OpenChatThreadDto {
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  shopId!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  productId?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  sku?: string;
}

export class ChatMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  productId?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  sku?: string;
}
