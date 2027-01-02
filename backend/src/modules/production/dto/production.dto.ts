import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ManufacturingMethod, Measure, ProductionType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  CreateCuttingDto,
  CuttingBomItemDto,
  CutSizeGroupDto,
} from './cutting.dto';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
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

export class ProductionTakeInputDto {
  @ApiProperty({ example: 'cminward123' })
  @IsString()
  @IsNotEmpty()
  inwardId!: string;

  @ApiProperty({ example: 'cmpiece123' })
  @IsString()
  @IsNotEmpty()
  pieceId!: string;

  @ApiProperty({ example: 25.5, description: 'Quantity to allocate (> 0, up to 3 decimals)' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  qty!: number;
}

export class CreateProductionDto {
  @ApiPropertyOptional({ example: 'P-0001', description: 'Optional Production No; auto-generated if omitted' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  no?: string;

  @ApiPropertyOptional({ example: 'MI1', description: 'Optional Material Issue ID; auto-generated if omitted' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  miId?: string;

  @ApiProperty({ enum: Measure, example: Measure.kg })
  @IsEnum(Measure)
  measure!: Measure;

  @ApiPropertyOptional({ enum: ProductionType, example: ProductionType.knitted })
  @IsOptional()
  @IsEnum(ProductionType)
  productionType?: ProductionType;

  @ApiPropertyOptional({ enum: ManufacturingMethod, default: ManufacturingMethod.inHouse })
  @IsOptional()
  @IsEnum(ManufacturingMethod)
  manufacturingMethod?: ManufacturingMethod;

  @ApiPropertyOptional({ example: 'cmstyle123' })
  @IsOptional()
  @IsString()
  styleId?: string;

  @ApiPropertyOptional({
    example: { styleName: 'Polo Tee', styleId: 'PT-01', product: 'T-Shirts', fabric: 'Cotton Pique' },
  })
  @IsOptional()
  @IsObject()
  styleSnapshot?: Record<string, unknown>;

  @ApiPropertyOptional({ example: 'Priority summer batch' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({ example: 'Black', nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(80)
  colour?: string | null;

  @ApiPropertyOptional({ type: [CutSizeGroupDto], nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CutSizeGroupDto)
  sizeGroups?: CutSizeGroupDto[] | null;

  @ApiPropertyOptional({ type: [CuttingBomItemDto], nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CuttingBomItemDto)
  bom?: CuttingBomItemDto[] | null;

  @ApiPropertyOptional({ example: { cutting: 8, stitching: 22 } })
  @IsOptional()
  @IsObject()
  charges?: Record<string, unknown>;

  @ApiPropertyOptional({ example: [] })
  @IsOptional()
  @IsArray()
  processCharges?: unknown[];

  @ApiProperty({ type: [ProductionTakeInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProductionTakeInputDto)
  takes!: ProductionTakeInputDto[];

  @ApiPropertyOptional({ type: [CreateCuttingDto], description: 'Optional initial cuttings (e.g. C1 from Step 2)' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCuttingDto)
  cuttings?: CreateCuttingDto[];
}

export class UpdateProductionDto {
  @ApiPropertyOptional({ enum: ManufacturingMethod })
  @IsOptional()
  @IsEnum(ManufacturingMethod)
  manufacturingMethod?: ManufacturingMethod;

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

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  charges?: Record<string, unknown>;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsArray()
  processCharges?: unknown[] | null;

  @ApiPropertyOptional({ example: 'Navy', nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(80)
  colour?: string | null;

  @ApiPropertyOptional({ type: [CutSizeGroupDto], nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CutSizeGroupDto)
  sizeGroups?: CutSizeGroupDto[] | null;

  @ApiPropertyOptional({ type: [CuttingBomItemDto], nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CuttingBomItemDto)
  bom?: CuttingBomItemDto[] | null;
}

export class AllocateTakesDto {
  @ApiProperty({ type: [ProductionTakeInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProductionTakeInputDto)
  takes!: ProductionTakeInputDto[];

  @ApiPropertyOptional({ type: [CreateCuttingDto], description: 'Optional initial cuttings (e.g. C1 from Step 2)' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCuttingDto)
  cuttings?: CreateCuttingDto[];
}

export class ProductionListQueryDto {
  @ApiPropertyOptional({ description: 'Search by production no, MI ID, or fabric name' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: Measure })
  @IsOptional()
  @IsEnum(Measure)
  measure?: Measure;

  @ApiPropertyOptional({ enum: ProductionType })
  @IsOptional()
  @IsEnum(ProductionType)
  productionType?: ProductionType;

  @ApiPropertyOptional({ enum: ['open', 'closed'] })
  @IsOptional()
  @IsIn(['open', 'closed'])
  status?: 'open' | 'closed';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
