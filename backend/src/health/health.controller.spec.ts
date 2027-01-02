import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  let controller: HealthController;
  let prismaService: { checkConnection: jest.Mock };

  beforeEach(async () => {
    prismaService = {
      checkConnection: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        HealthService,
        {
          provide: PrismaService,
          useValue: prismaService,
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('returns healthy status when PostgreSQL is reachable', async () => {
    prismaService.checkConnection.mockResolvedValue({
      status: 'up',
      latencyMs: 3,
    });

    const result = await controller.check();

    expect(result.status).toBe('ok');
    expect(result.backend).toBe('up');
    expect(result.service).toBe('garments-backend');
    expect(result.database).toEqual({ status: 'up', latencyMs: 3 });
  });

  it('throws ServiceUnavailableException when PostgreSQL is unreachable', async () => {
    prismaService.checkConnection.mockResolvedValue({
      status: 'down',
      error: 'Connection refused',
    });

    await expect(controller.check()).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
