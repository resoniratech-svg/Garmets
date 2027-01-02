import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

export interface DatabaseCheckResult {
  status: 'up' | 'down';
  latencyMs?: number;
  error?: string;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.logger.log('Connected to PostgreSQL via Prisma');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown connection error';
      this.logger.error(
        `Initial PostgreSQL connection failed: ${message}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /** Runs a lightweight query to verify live PostgreSQL connectivity. */
  async checkConnection(): Promise<DatabaseCheckResult> {
    const start = Date.now();
    try {
      await this.$queryRaw`SELECT 1`;
      return {
        status: 'up',
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Database unreachable';
      return {
        status: 'down',
        error: message,
      };
    }
  }
}
