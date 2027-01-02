import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const emptyToNull = ({ value }: { value: unknown }) => {
  if (value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  return value;
};

const isPresent = (_obj: unknown, value: unknown) =>
  value !== undefined && value !== null;

export class SizeCellDto {
  @ApiProperty({ example: 'M' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  size!: string;

  @ApiProperty({ example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  value!: number;
}

export class CutSizeGroupDto {
  @ApiProperty({ example: 'Men' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;

  @ApiProperty({ example: ['M', 'L', 'XL'] })
  @IsArray()
  @IsString({ each: true })
  sizes!: string[];
}

export class CuttingBomItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty({ example: 'Buttons' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  item!: string;

  @ApiProperty({ example: 5 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  qtyPerPiece!: number;

  @ApiPropertyOptional({ example: 'pcs' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  unit?: string;

  @ApiProperty({ example: 1.5 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  consumeUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  conversionFactor?: number;
}

export class CreateCuttingDto {
  @ApiPropertyOptional({ example: 'Black' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  colour?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf(isPresent)
  @IsString()
  styleId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  styleSnapshot?: Record<string, unknown>;

  @ApiProperty({ type: [SizeCellDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SizeCellDto)
  sizeGrid!: SizeCellDto[];

  @ApiPropertyOptional({ type: [CutSizeGroupDto], nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CutSizeGroupDto)
  sizeGroups?: CutSizeGroupDto[] | null;

  @ApiProperty({ example: 2.9 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  layMarkingAvg!: number;

  @ApiPropertyOptional({ example: 120, nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  fabricToUse?: number | null;

  @ApiPropertyOptional({ type: [CuttingBomItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CuttingBomItemDto)
  bom?: CuttingBomItemDto[];

  @ApiPropertyOptional({ example: { cutting: 8, stitching: 22 } })
  @IsOptional()
  @IsObject()
  charges?: Record<string, number>;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf(isPresent)
  @IsString()
  personId?: string | null;
}

export class UpdateCuttingDto {
  @ApiPropertyOptional({ example: 'Navy' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  colour?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf(isPresent)
  @IsString()
  styleId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  styleSnapshot?: Record<string, unknown>;

  @ApiPropertyOptional({ type: [SizeCellDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SizeCellDto)
  sizeGrid?: SizeCellDto[];

  @ApiPropertyOptional({ type: [CutSizeGroupDto], nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CutSizeGroupDto)
  sizeGroups?: CutSizeGroupDto[] | null;

  @ApiPropertyOptional({ example: 3.1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  layMarkingAvg?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  fabricToUse?: number | null;

  @ApiPropertyOptional({ type: [CuttingBomItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CuttingBomItemDto)
  bom?: CuttingBomItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  charges?: Record<string, number>;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf(isPresent)
  @IsString()
  personId?: string | null;
}

export class SizePcsDto {
  @ApiProperty({ example: 'M' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  size!: string;

  @ApiProperty({ example: 40 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  pcs!: number;
}

export class CuttingFormDto {
  @ApiProperty({ example: 25 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  rollWeight!: number;

  @ApiProperty({ example: 4 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  layMarkingQty!: number;

  @ApiProperty({ example: 0.725 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  onePcAvg!: number;

  @ApiProperty({ example: 10 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  layQty!: number;

  @ApiProperty({ example: 40 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  cuttingQty!: number;

  @ApiProperty({ example: 24.2 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  consumedFabric!: number;

  @ApiProperty({ example: 0.8 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  balance!: number;

  @ApiProperty({ type: [SizePcsDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SizePcsDto)
  cutBySize!: SizePcsDto[];
}

export class SendBackCuttingDto {
  @ApiProperty({ example: 'Recheck L size count' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  note!: string;
}

export class CreateCuttingNoteDto {
  @ApiProperty({ example: 'Roll had slight shade variation on edge' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  text!: string;
}

export class UpdateCuttingNoteDto {
  @ApiProperty({ example: 'Updated note text' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  text!: string;
}
