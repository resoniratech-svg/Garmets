import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProductionPersonType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export const VALID_SECTION_IDS = [
  'cutting',
  'printing',
  'embroidery',
  'stitching',
  'khaja',
  'washing',
  'checking',
  'steam',
  'packing',
  'dispatch',
] as const;

export const VALID_CHARGE_BASES = [
  'per_piece',
  'per_kg',
  'per_m',
  'per_design',
  'per_batch',
] as const;

const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

const isPresent = (_: unknown, value: unknown) =>
  value !== null && value !== undefined;

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const parseOptionalBool = ({ value }: { value: unknown }) => {
  if (value === undefined || value === '') return undefined;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return value;
};

/* ==================== Queries ==================== */

export class PeopleListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: VALID_SECTION_IDS })
  @IsOptional()
  @IsIn(VALID_SECTION_IDS)
  section?: string;

  @ApiPropertyOptional({ enum: ProductionPersonType })
  @IsOptional()
  @IsEnum(ProductionPersonType)
  type?: ProductionPersonType;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(parseOptionalBool)
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;
}

export class VendorRateListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vendor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  chargeKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  style?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  product?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(parseOptionalBool)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;
}

/* ==================== ProductionPerson DTOs ==================== */

export class CreatePersonDto {
  @ApiProperty({ example: 'Ramesh' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiProperty({ enum: ProductionPersonType, example: ProductionPersonType.outside })
  @IsEnum(ProductionPersonType)
  type!: ProductionPersonType;

  @ApiProperty({ type: [String], example: ['cutting', 'stitching'] })
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(VALID_SECTION_IDS, { each: true })
  sections!: string[];

  @ApiPropertyOptional({ example: '9876543210' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ description: 'Optional link to EmployeeProfile (UUID)' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsUUID()
  employeeProfileId?: string;

  @ApiPropertyOptional({ description: 'Optional link to JobWorkUnit' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  jobWorkUnitId?: string;
}

export class UpdatePersonDto {
  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ enum: ProductionPersonType })
  @IsOptional()
  @IsEnum(ProductionPersonType)
  type?: ProductionPersonType;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(VALID_SECTION_IDS, { each: true })
  sections?: string[];

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsUUID()
  employeeProfileId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(64)
  jobWorkUnitId?: string | null;
}

/* ==================== VendorRate DTOs ==================== */

export class CreateVendorRateDto {
  @ApiProperty({ example: 'Ravi Prints' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  vendor!: string;

  @ApiProperty({ example: 'printing' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  chargeKey!: string;

  @ApiPropertyOptional({ example: 'Chest Printing' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string;

  @ApiProperty({ example: 18.5 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate!: number;

  @ApiPropertyOptional({ enum: VALID_CHARGE_BASES, default: 'per_piece' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsIn(VALID_CHARGE_BASES)
  basis?: string;

  @ApiPropertyOptional({ example: 'TRN 1000' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  style?: string;

  @ApiPropertyOptional({ example: 'Round Neck Tshirt' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  product?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  personId?: string;
}

export class UpdateVendorRateDto {
  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  vendor?: string;

  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  chargeKey?: string;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(120)
  label?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate?: number;

  @ApiPropertyOptional({ enum: VALID_CHARGE_BASES })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsIn(VALID_CHARGE_BASES)
  basis?: string;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(80)
  style?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(120)
  product?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(64)
  personId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
