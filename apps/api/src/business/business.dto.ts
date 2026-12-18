import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength
} from 'class-validator';
import { ProductStatus, WorkspaceApplicationStatus, WorkspaceApplicationType } from '@prisma/client';
import { CreateProductDto } from '../shops/shops.dto';

export class VoucherDto {
  @IsString()
  @Matches(/^[A-Z0-9_-]{3,80}$/i)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsIn(['PERCENTAGE', 'FIXED'])
  discountType!: 'PERCENTAGE' | 'FIXED';

  @IsInt()
  @Min(1)
  @Max(1000000000)
  discountValue!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxDiscountVnd?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  minimumProductPriceVnd?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  minimumSubtotalVnd?: number;

  @IsInt()
  @Min(1)
  @Max(1000000)
  maxUses!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  maxUsesPerUser?: number;

  @IsInt()
  @Min(1)
  @Max(2000000000)
  budgetVnd!: number;

  @IsDateString()
  startsAt!: string;

  @IsDateString()
  endsAt!: string;
}

export class VoucherPackageDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsInt()
  @Min(1)
  @Max(2000000000)
  purchasePriceVnd!: number;

  @IsInt()
  @Min(1)
  @Max(2000000000)
  discountBudgetVnd!: number;

  @IsInt()
  @Min(1)
  @Max(1000000)
  voucherUses!: number;
}

export class VoucherPackagePurchaseDto {
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  packageId!: string;
}

export class AffiliateLinkDto {
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  productId!: string;
}

export class FinanceQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}

export class WorkspaceApplicationDto {
  @IsEnum(WorkspaceApplicationType)
  type!: WorkspaceApplicationType;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  shopName?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[0-9+()\-\s]{8,20}$/)
  contactPhone?: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  introduction?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  channelUrl?: string;
}

export class WorkspaceApplicationDecisionDto {
  @IsEnum(WorkspaceApplicationStatus)
  status!: WorkspaceApplicationStatus;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewNote?: string;
}

export class AdminProductUpdateDto extends CreateProductDto {
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  variantId!: string;

  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;
}
