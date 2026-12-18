import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested
} from 'class-validator';

export class CheckoutLineDto {
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  variantId!: string;

  @IsInt()
  @Min(1)
  @Max(99)
  quantity!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  expectedUnitPriceVnd?: number;
}

export class CheckoutQuoteDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CheckoutLineDto)
  lines!: CheckoutLineDto[];

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z0-9_-]{3,80}$/i)
  voucherCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  trackingCode?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  recipientName!: string;

  @IsString()
  @Matches(/^(0\d{9}|\+84\d{9})$/, { message: 'Số điện thoại phải có 10 số hoặc bắt đầu bằng +84.' })
  recipientPhone!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(300)
  addressLine!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  province!: string;
}

export class CreateShopReturnRequestDto {
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;
}
