import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { TransformResponseInterceptor } from '../src/common/interceptors/transform-response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

const ORIGIN = 'http://localhost:5173';

function parseCookies(setCookieHeader: string[] | string | undefined) {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const map: Record<string, { value: string; raw: string }> = {};
  for (const item of list) {
    const [pair] = item.split(';');
    const eq = pair.indexOf('=');
    if (eq > 0) {
      map[pair.slice(0, eq).trim()] = {
        value: pair.slice(eq + 1).trim(),
        raw: item,
      };
    }
  }
  return map;
}

describe('Auth & RBAC Security Integration (e2e against PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const suffix = Date.now().toString(36);
  const adminAUser = `e2e_admin_a_${suffix}`;
  const adminBUser = `e2e_admin_b_${suffix}`;
  const empUnassignedUser = `e2e_emp_unassigned_${suffix}`;
  const empMultiUser = `e2e_emp_multi_${suffix}`;
  const empCut1User = `e2e_emp_cut1_${suffix}`;
  const empCut2User = `e2e_emp_cut2_${suffix}`;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.enableCors({
      origin: [ORIGIN],
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalInterceptors(new TransformResponseInterceptor());
    app.useGlobalFilters(new AllExceptionsFilter());

    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma) {
      const testUsers = await prisma.user.findMany({
        where: { username: { startsWith: 'e2e_' } },
        select: { id: true },
      });
      const ids = testUsers.map((u) => u.id);
      if (ids.length) {
        await prisma.employeeStageAssignment.deleteMany({
          where: {
            OR: [
              { assignedById: { in: ids } },
              { employeeProfile: { userId: { in: ids } } },
            ],
          },
        });
        await prisma.employeeProfile.deleteMany({
          where: {
            OR: [{ userId: { in: ids } }, { createdByAdminId: { in: ids } }],
          },
        });
        await prisma.adminModulePermission.deleteMany({
          where: {
            OR: [{ userId: { in: ids } }, { grantedById: { in: ids } }],
          },
        });
        await prisma.adminStageScope.deleteMany({
          where: {
            OR: [{ userId: { in: ids } }, { grantedById: { in: ids } }],
          },
        });
        await prisma.refreshToken.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.authAuditLog.deleteMany({
          where: {
            OR: [{ actorUserId: { in: ids } }, { targetUserId: { in: ids } }],
          },
        });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('executes full Auth, Cookie/CSRF, Reuse Detection, mustChangePassword, and Strict-Subset RBAC flows', async () => {
    const server = app.getHttpServer();

    // 0. Health remains public
    await request(server).get('/api/v1/health').expect(200);

    // 1. Unauthenticated protected call -> 401
    await request(server).get('/api/v1/auth/me').expect(401);

    // 2. Super Admin login sets HttpOnly SameSite=Lax cookie & CSRF cookie
    const saUsername = process.env.SUPER_ADMIN_USERNAME || 'superadmin';
    const saPassword = process.env.SUPER_ADMIN_PASSWORD!;
    const saLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ username: saUsername, password: saPassword })
      .expect(200);

    const saToken = saLogin.body.data.accessToken as string;
    expect(saLogin.body.data.refreshToken).toBeUndefined();
    expect(saLogin.body.data.user.role).toBe('SUPER_ADMIN');

    const saCookies = parseCookies(saLogin.headers['set-cookie']);
    expect(saCookies.garments_rt.raw).toContain('HttpOnly');
    expect(saCookies.garments_rt.raw).toContain('SameSite=Lax');
    expect(saCookies.garments_csrf.value).toBeTruthy();

    // 3. Super Admin creates Admin A (INWARD, EMPLOYEES + stages CUTTING, STITCHING)
    //    and Admin B (INWARD only, no EMPLOYEES)
    const createAdminA = await request(server)
      .post('/api/v1/super-admin/admins')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        username: adminAUser,
        fullName: 'E2E Admin A',
        password: 'InitPass@123',
        moduleCodes: ['INWARD', 'EMPLOYEES'],
        stageCodes: ['CUTTING', 'STITCHING'],
      })
      .expect(201);
    expect(createAdminA.body.data.mustChangePassword).toBe(true);

    await request(server)
      .post('/api/v1/super-admin/admins')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        username: adminBUser,
        fullName: 'E2E Admin B',
        password: 'InitPass@123',
        moduleCodes: ['INWARD'],
        stageCodes: ['CUTTING'],
      })
      .expect(201);

    // 4. Super Admin creates an unassigned employee (0 stages) and multi-scope employee [CUTTING, PACKING]
    const unassignedRes = await request(server)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        employeeCode: `E2E-UN-${suffix}`,
        fullName: 'Unassigned Emp',
        username: empUnassignedUser,
        password: 'InitPass@123',
        stageCodes: [],
      })
      .expect(201);
    const unassignedId = unassignedRes.body.data.id as string;

    const multiRes = await request(server)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        employeeCode: `E2E-MU-${suffix}`,
        fullName: 'Multi Scope Emp',
        username: empMultiUser,
        password: 'InitPass@123',
        stageCodes: ['CUTTING', 'PACKING'],
      })
      .expect(201);
    const multiId = multiRes.body.data.id as string;

    // 5. Admin A logs in -> mustChangePassword=true blocks business APIs with 403 PASSWORD_CHANGE_REQUIRED
    const adminALogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ username: adminAUser, password: 'InitPass@123' })
      .expect(200);
    const adminAToken = adminALogin.body.data.accessToken as string;
    const adminACookies = parseCookies(adminALogin.headers['set-cookie']);

    await request(server)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);

    const blockedRes = await request(server)
      .get('/api/v1/employees')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(403);
    expect(blockedRes.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    // Refresh works while mustChangePassword=true, and requires CSRF + Origin
    await request(server)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`garments_rt=${adminACookies.garments_rt.value}`, `garments_csrf=${adminACookies.garments_csrf.value}`])
      .expect(403); // Missing Origin & X-CSRF-Token

    const refreshRes = await request(server)
      .post('/api/v1/auth/refresh')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', adminACookies.garments_csrf.value)
      .set('Cookie', [
        `garments_rt=${adminACookies.garments_rt.value}`,
        `garments_csrf=${adminACookies.garments_csrf.value}`,
      ])
      .expect(200);
    const rotatedCookies = parseCookies(refreshRes.headers['set-cookie']);

    // Password change unlocks Admin A
    await request(server)
      .patch('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ currentPassword: 'InitPass@123', newPassword: 'NewPass@1234' })
      .expect(200);

    // 6. Admin A cannot access Super Admin routes or Admin B without EMPLOYEES
    await request(server)
      .get('/api/v1/super-admin/admins')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(403);

    // 7. Admin A strict-subset & unassigned employee enforcement
    const adminAList = await request(server)
      .get('/api/v1/employees')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    const listedUsernames = (adminAList.body.data.items as { username: string }[]).map(
      (x) => x.username,
    );
    expect(listedUsernames).not.toContain(empUnassignedUser);
    expect(listedUsernames).not.toContain(empMultiUser);

    await request(server)
      .get(`/api/v1/employees/${unassignedId}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(403);

    await request(server)
      .get(`/api/v1/employees/${multiId}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(403);

    await request(server)
      .put(`/api/v1/employees/${multiId}/stages`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ stageCodes: ['CUTTING'] })
      .expect(403);

    // Admin A cannot create 0-stage employee or out-of-scope stage
    await request(server)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        employeeCode: `E2E-BAD0-${suffix}`,
        fullName: 'Bad 0',
        username: `e2e_bad0_${suffix}`,
        password: 'InitPass@123',
        stageCodes: [],
      })
      .expect(403);

    await request(server)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        employeeCode: `E2E-BADP-${suffix}`,
        fullName: 'Bad Pack',
        username: `e2e_badp_${suffix}`,
        password: 'InitPass@123',
        stageCodes: ['PACKING'],
      })
      .expect(403);

    // Admin A creates two employees both assigned to CUTTING
    const cut1Res = await request(server)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        employeeCode: `E2E-C1-${suffix}`,
        fullName: 'Cut Emp 1',
        username: empCut1User,
        password: 'InitPass@123',
        stageCodes: ['CUTTING'],
      })
      .expect(201);
    const cut1Id = cut1Res.body.data.id as string;

    await request(server)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        employeeCode: `E2E-C2-${suffix}`,
        fullName: 'Cut Emp 2',
        username: empCut2User,
        password: 'InitPass@123',
        stageCodes: ['CUTTING'],
      })
      .expect(201);

    // Admin A cannot empty stages on Cut Emp 1
    await request(server)
      .put(`/api/v1/employees/${cut1Id}/stages`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ stageCodes: [] })
      .expect(403);

    // Admin B (lacks EMPLOYEES) cannot access /employees
    const adminBLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ username: adminBUser, password: 'InitPass@123' })
      .expect(200);
    const adminBToken = adminBLogin.body.data.accessToken as string;
    await request(server)
      .patch('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${adminBToken}`)
      .send({ currentPassword: 'InitPass@123', newPassword: 'NewPass@1234' })
      .expect(200);
    await request(server)
      .get('/api/v1/employees')
      .set('Authorization', `Bearer ${adminBToken}`)
      .expect(403);

    // Employee login, mustChangePassword enforcement, and RBAC denial
    const empLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ username: empCut1User, password: 'InitPass@123' })
      .expect(200);
    const empToken = empLogin.body.data.accessToken as string;
    expect(empLogin.body.data.user.stages).toEqual(['CUTTING']);
    await request(server)
      .patch('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ currentPassword: 'InitPass@123', newPassword: 'NewPass@1234' })
      .expect(200);
    await request(server)
      .get('/api/v1/employees')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    // 8. Refresh token reuse detection revokes entire family
    const saLogin2 = await request(server)
      .post('/api/v1/auth/login')
      .send({ username: saUsername, password: saPassword })
      .expect(200);
    const firstCookies = parseCookies(saLogin2.headers['set-cookie']);
    const rot1 = await request(server)
      .post('/api/v1/auth/refresh')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', firstCookies.garments_csrf.value)
      .set('Cookie', [
        `garments_rt=${firstCookies.garments_rt.value}`,
        `garments_csrf=${firstCookies.garments_csrf.value}`,
      ])
      .expect(200);
    const rot1Cookies = parseCookies(rot1.headers['set-cookie']);

    // Replay OLD token -> 401 + revokes family
    await request(server)
      .post('/api/v1/auth/refresh')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', firstCookies.garments_csrf.value)
      .set('Cookie', [
        `garments_rt=${firstCookies.garments_rt.value}`,
        `garments_csrf=${firstCookies.garments_csrf.value}`,
      ])
      .expect(401);

    // Now even the NEWEST rotated token in that family is revoked!
    await request(server)
      .post('/api/v1/auth/refresh')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', rot1Cookies.garments_csrf.value)
      .set('Cookie', [
        `garments_rt=${rot1Cookies.garments_rt.value}`,
        `garments_csrf=${rot1Cookies.garments_csrf.value}`,
      ])
      .expect(401);

    // 9. Logout works with an expired/invalid Bearer access token (CSRF + Origin verified)
    const logoutRes = await request(server)
      .post('/api/v1/auth/logout')
      .set('Authorization', 'Bearer expired.invalid.jwt')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', rotatedCookies.garments_csrf.value)
      .set('Cookie', [
        `garments_rt=${rotatedCookies.garments_rt.value}`,
        `garments_csrf=${rotatedCookies.garments_csrf.value}`,
      ])
      .expect(200);
    expect(logoutRes.body.data.loggedOut).toBe(true);
  }, 30000);
});
