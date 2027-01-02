import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../common/dto/api-response.dto';
import { Public } from '../auth/decorators/public.decorator';
import { HealthStatusDto } from './dto/health-response.dto';
import { HealthService } from './health.service';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({
    summary: 'Check backend and PostgreSQL health',
    description:
      'Reports whether the NestJS backend is running and whether PostgreSQL connectivity is healthy.',
  })
  @ApiOkResponse({
    description: 'Backend and PostgreSQL database are healthy',
    type: HealthStatusDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'Backend is running, but PostgreSQL database is unavailable',
    type: ApiErrorResponseDto,
  })
  check(): Promise<HealthStatusDto> {
    return this.healthService.check();
  }
}
