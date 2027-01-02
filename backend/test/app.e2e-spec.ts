import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { TransformResponseInterceptor } from '../src/common/interceptors/transform-response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Foundation Health & Pipeline (e2e)', () => {
  let app: INestApplication;
  const mockPrismaService = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    checkConnection: jest.fn(),
  };

  beforeAll(async () => {
    process.env.DATABASE_URL ??=
      'postgresql://postgres:placeholder@localhost:5432/garments_db?schema=public';
    process.env.JWT_ACCESS_SECRET ??=
      'test_access_secret_minimum_16_chars_long';
    process.env.JWT_REFRESH_SECRET ??=
      'test_refresh_secret_minimum_16_chars_long';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.enableCors({ origin: ['http://localhost:5173'], credentials: true });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalInterceptors(new TransformResponseInterceptor());
    app.useGlobalFilters(new AllExceptionsFilter());

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health returns wrapped healthy payload when DB is up', async () => {
    mockPrismaService.checkConnection.mockResolvedValue({
      status: 'up',
      latencyMs: 2,
    });

    const response = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173')
      .expect(200);

    expect(response.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    );
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe('ok');
    expect(response.body.data.database.status).toBe('up');
  });

  it('GET /api/v1/health returns structured 503 error when DB is down', async () => {
    mockPrismaService.checkConnection.mockResolvedValue({
      status: 'down',
      error: 'Authentication failed',
    });

    const response = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(503);

    expect(response.body.success).toBe(false);
    expect(response.body.statusCode).toBe(503);
    expect(response.body.details.database.status).toBe('down');
  });
});
