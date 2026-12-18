import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CustomerAddressDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  label!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  recipientName!: string;

  @IsString()
  @Matches(/^(0\d{9}|\+84\d{9})$/)
  recipientPhone!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(300)
  addressLine!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  province!: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
