import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HealthStatusDto } from './dto/health-response.dto';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  /** Evaluates backend runtime and PostgreSQL database connectivity. */
  async check(): Promise<HealthStatusDto> {
    const db = await this.prisma.checkConnection();
    const payload: HealthStatusDto = {
      status: db.status === 'up' ? 'ok' : 'degraded',
      service: 'garments-backend',
      backend: 'up',
      database: db,
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      timestamp: new Date().toISOString(),
    };

    if (db.status !== 'up') {
      throw new ServiceUnavailableException({
        error: 'Service Unavailable',
        message: 'Backend is running, but database connection is unhealthy',
        details: payload,
      });
    }

    return payload;
  }
}
