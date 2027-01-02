import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class DatabaseHealthDto {
  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  status!: 'up' | 'down';

  @ApiPropertyOptional({ example: 4 })
  latencyMs?: number;

  @ApiPropertyOptional({ example: 'Database unreachable' })
  error?: string;
}

export class HealthStatusDto {
  @ApiProperty({ enum: ['ok', 'degraded'], example: 'ok' })
  status!: 'ok' | 'degraded';

  @ApiProperty({ example: 'garments-backend' })
  service!: string;

  @ApiProperty({ example: 'up' })
  backend!: 'up';

  @ApiProperty({ type: DatabaseHealthDto })
  database!: DatabaseHealthDto;

  @ApiProperty({ example: 12.34 })
  uptimeSeconds!: number;

  @ApiProperty({ example: '2026-12-18T05:45:00.000Z' })
  timestamp!: string;
}
