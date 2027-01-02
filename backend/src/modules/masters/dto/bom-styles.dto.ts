import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Measure } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

const nullableNumberTransform = ({ value }: { value: unknown }) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    const num = Number(trimmed);
    return Number.isNaN(num) ? value : num;
  }
  return value;
};

const normalizeMeasure = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return value;
  if (typeof value !== 'string') return value;
  const lower = value.trim().toLowerCase();
  if (lower === 'kg' || lower === 'kgs') return Measure.kg;
  if (lower === 'm' || lower === 'mtr') return Measure.m;
  return value;
};

const nullableMeasureTransform = ({ value }: { value: unknown }) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const lower = value.trim().toLowerCase();
  if (lower === '') return null;
  if (lower === 'kg' || lower === 'kgs') return Measure.kg;
  if (lower === 'm' || lower === 'mtr') return Measure.m;
  return value;
};

const isPresent = (_: unknown, value: unknown) =>
  value !== null && value !== undefined;

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/* ==================== Query DTOs ==================== */

export class StyleListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  product?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fabric?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === '') return undefined;
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  })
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

export class BomListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  styleId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  productCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === '') return undefined;
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  })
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

/* ==================== Style DTOs ==================== */

export class StyleSizeGroupDto {
  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sizeMasterId?: string;

  @ApiProperty({ example: 'S.M.L.XL' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  label!: string;

  @ApiProperty({ type: [String], example: ['S', 'M', 'L', 'XL'] })
  @IsArray()
  @IsString({ each: true })
  sizes!: string[];

  @ApiProperty({ example: 0.35 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  fabricPerPiece!: number;

  @ApiPropertyOptional({ example: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  makingRate?: number;
}

export class StyleBomItemDto {
  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  rawMaterialId?: string;

  @ApiProperty({ example: 'Buttons' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  item!: string;

  @ApiProperty({ example: 7 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  qtyPerPiece!: number;

  @ApiProperty({ example: 'pcs' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  unit!: string;

  @ApiProperty({ example: 0.5 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate!: number;

  @ApiPropertyOptional({ example: 'pcs' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  consumeUnit?: string;

  @ApiPropertyOptional({ example: 144 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @IsPositive()
  conversionFactor?: number;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  availableStock?: number;
}

export class StyleProcessChargeDto {
  @ApiProperty({ example: 'stitching' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  key!: string;

  @ApiPropertyOptional({ example: 'Stitching' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiProperty({ example: 22 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate!: number;

  @ApiPropertyOptional({ example: 'per_piece' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  basis?: string;

  @ApiPropertyOptional({ example: 'own' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  doneBy?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  vendor?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  effectiveDate?: string;
}

export class CreateStyleDto {
  @ApiProperty({ example: 'Urban Check' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  styleName!: string;

  @ApiProperty({ example: 'S 290' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  styleNo!: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  styleNoRevised?: string;

  @ApiProperty({ example: 'Formal Shirts' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  product!: string;

  @ApiPropertyOptional({ example: 'Mens Wear' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  productCategory?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  productCategoryId?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  productTypeId?: string;

  @ApiPropertyOptional({ example: 'Slim Fit' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  fit?: string;

  @ApiPropertyOptional({ example: 'Full' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(60)
  sleeves?: string;

  @ApiProperty({ example: 'DOL-Dobby' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  fabric!: string;

  @ApiPropertyOptional({ example: 'Woven' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(60)
  fabricType?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  fabricMasterId?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  colour?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  gsm?: string;

  @ApiPropertyOptional({ example: '120x80' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(60)
  reedPick?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  width?: string;

  @ApiPropertyOptional({ example: 'Check' })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  pattern?: string;

  @ApiPropertyOptional({ example: 'Regular' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  status?: string;

  @ApiPropertyOptional({ example: '20' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  boxMode?: string;

  @ApiPropertyOptional({ example: 0.3 })
  @Transform(nullableNumberTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  fabricPerPiece?: number | null;

  @ApiPropertyOptional({ enum: Measure })
  @Transform(normalizeMeasure)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsEnum(Measure)
  fabricPerPieceUnit?: Measure | null;

  @ApiPropertyOptional({ example: 'inHouse' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  defaultMethod?: string;

  @ApiPropertyOptional()
  @Transform(nullableNumberTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  inHousePerPiece?: number | null;

  @ApiPropertyOptional()
  @Transform(nullableNumberTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  outsidePerPiece?: number | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  hiddenFields?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  customFields?: Array<Record<string, unknown>>;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  applicableUnits?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  charges?: Record<string, number>;

  @ApiPropertyOptional({ type: [StyleSizeGroupDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StyleSizeGroupDto)
  sizeGroups?: StyleSizeGroupDto[];

  @ApiPropertyOptional({ type: [StyleBomItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StyleBomItemDto)
  bom?: StyleBomItemDto[];

  @ApiPropertyOptional({ type: [StyleProcessChargeDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StyleProcessChargeDto)
  processCharges?: StyleProcessChargeDto[];
}

export class UpdateStyleDto {
  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  styleName?: string;

  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  styleNo?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(80)
  styleNoRevised?: string | null;

  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  product?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(120)
  productCategory?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(64)
  productCategoryId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(64)
  productTypeId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(80)
  fit?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(60)
  sleeves?: string | null;

  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  fabric?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(60)
  fabricType?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(64)
  fabricMasterId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(80)
  colour?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(40)
  gsm?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(60)
  reedPick?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(40)
  width?: string | null;

  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  pattern?: string;

  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  status?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(20)
  boxMode?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(nullableNumberTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  fabricPerPiece?: number | null;

  @ApiPropertyOptional({ enum: Measure, nullable: true })
  @Transform(nullableMeasureTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsEnum(Measure)
  fabricPerPieceUnit?: Measure | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(20)
  defaultMethod?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(nullableNumberTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  inHousePerPiece?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(nullableNumberTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  outsidePerPiece?: number | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  hiddenFields?: string[];

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsArray()
  customFields?: Array<Record<string, unknown>> | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  applicableUnits?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  charges?: Record<string, number>;

  @ApiPropertyOptional({ type: [StyleSizeGroupDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StyleSizeGroupDto)
  sizeGroups?: StyleSizeGroupDto[];

  @ApiPropertyOptional({ type: [StyleBomItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StyleBomItemDto)
  bom?: StyleBomItemDto[];

  @ApiPropertyOptional({ type: [StyleProcessChargeDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StyleProcessChargeDto)
  processCharges?: StyleProcessChargeDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ImportStylesDto {
  @ApiProperty({ type: [CreateStyleDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateStyleDto)
  rows!: CreateStyleDto[];
}

/* ==================== BOM Template DTOs ==================== */

export class BomMaterialRowDto {
  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  rawMaterialId?: string;

  @ApiProperty({ example: '14mm Pearl Button' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiProperty({ example: 7 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  qty!: number;

  @ApiPropertyOptional({ example: 'pcs' })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  unit?: string;

  @ApiProperty({ example: 0.5 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate!: number;
}

export class BomChargeRowDto {
  @ApiProperty({ example: 'Stitching' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  qty!: number;

  @ApiProperty({ example: 35 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate!: number;
}

export class BomSizePriceRowDto {
  @ApiProperty({ example: 'S.M.L.XL' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  sizeLabel!: string;

  @ApiProperty({ example: 1.45 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  fabAvg!: number;

  @ApiPropertyOptional({ example: 290 })
  @Transform(nullableNumberTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rmCost?: number | null;

  @ApiPropertyOptional({ example: 95 })
  @Transform(nullableNumberTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  abcAmount?: number | null;

  @ApiPropertyOptional({ example: 385 })
  @Transform(nullableNumberTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  landingPrice?: number | null;
}

export class CreateBomTemplateDto {
  @ApiProperty({ example: 'Formal Shirt — Standard BOM' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  styleId?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  styleName?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  styleNo?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  brand?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  productCategory?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  productType?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  productCategoryId?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  productTypeId?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(60)
  fabricType?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  fabricMasterId?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  fabricRate?: number;

  @ApiPropertyOptional({ type: [BomMaterialRowDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BomMaterialRowDto)
  materials?: BomMaterialRowDto[];

  @ApiPropertyOptional({ type: [BomChargeRowDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BomChargeRowDto)
  jobWorkCharges?: BomChargeRowDto[];

  @ApiPropertyOptional({ type: [BomChargeRowDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BomChargeRowDto)
  additionalCharges?: BomChargeRowDto[];

  @ApiPropertyOptional({ type: [BomSizePriceRowDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BomSizePriceRowDto)
  sizePrices?: BomSizePriceRowDto[];
}

export class UpdateBomTemplateDto {
  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(64)
  styleId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(150)
  styleName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(80)
  styleNo?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(120)
  brand?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(120)
  productCategory?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(120)
  productType?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(64)
  productCategoryId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(64)
  productTypeId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(60)
  fabricType?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(64)
  fabricMasterId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  fabricRate?: number;

  @ApiPropertyOptional({ type: [BomMaterialRowDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BomMaterialRowDto)
  materials?: BomMaterialRowDto[];

  @ApiPropertyOptional({ type: [BomChargeRowDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BomChargeRowDto)
  jobWorkCharges?: BomChargeRowDto[];

  @ApiPropertyOptional({ type: [BomChargeRowDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BomChargeRowDto)
  additionalCharges?: BomChargeRowDto[];

  @ApiPropertyOptional({ type: [BomSizePriceRowDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BomSizePriceRowDto)
  sizePrices?: BomSizePriceRowDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
