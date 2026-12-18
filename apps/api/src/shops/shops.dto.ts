import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  IsArray,
  ArrayMaxSize
} from 'class-validator';

export class CreateProductDto {
  @IsString()
  @MinLength(2)
  @MaxLength(191)
  name!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(5000)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  brand?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  categoryId?: string;

  @IsString()
  @Matches(/^[A-Za-z0-9._-]{2,80}$/)
  sku!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  variantName?: string;

  @IsInt()
  @Min(1)
  @Max(1000000000)
  priceVnd!: number;

  @IsInt()
  @Min(0)
  @Max(1000000)
  stockQuantity!: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @Matches(/^\/uploads\/[A-Za-z0-9._-]+$/, { each: true })
  mediaUrls?: string[];
}

export class UpdateStockDto {
  @IsInt()
  @Min(0)
  @Max(1000000)
  stockQuantity!: number;
}

export class AddShopStaffDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;

  @IsIn(['CONSULTANT', 'PACKER'])
  role!: 'CONSULTANT' | 'PACKER';
}

export class CreateShipmentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  carrier!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  trackingNumber!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(191)
  courierEmail?: string;
}

export class ResolveReturnDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  resolutionNote?: string;
}
