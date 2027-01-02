import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class SectionLabelDto {
  @ApiProperty({ example: 'Button Hole' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  label!: string;
}

export class UpdateStyleFieldsDto {
  @ApiProperty({ type: [String], example: ['Collar', 'Cuff', 'Pocket'] })
  @IsArray()
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  styleFields!: string[];
}
