import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { TransformResponseInterceptor } from '../src/common/interceptors/transform-response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Milestone A Core Masters (PostgreSQL E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString();
  const password = 'MastersPassword123!';
  const superAdminUsername = `mst_e2e_sa_${suffix}`;
  const productAdminUsername = `mst_e2e_prod_${suffix}`;
  const inwardAdminUsername = `mst_e2e_inw_${suffix}`;
  const empUsername = `mst_e2e_emp_${suffix}`;

  let superToken = '';
  let productAdminToken = '';
  let inwardAdminToken = '';
  let empToken = '';

  async function loginAs(username: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);
    return res.body.data.accessToken;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new TransformResponseInterceptor());
    await app.init();

    prisma = app.get(PrismaService);
    const passwordHash = await bcrypt.hash(password, 10);

    const sa = await prisma.user.create({
      data: {
        username: superAdminUsername,
        fullName: 'Masters E2E Super Admin',
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });

    const prodMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'PRODUCT_MASTER' },
    });
    const inwMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'INWARD' },
    });

    await prisma.user.create({
      data: {
        username: productAdminUsername,
        fullName: 'Masters E2E Product Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        adminModules: { create: { moduleId: prodMod.id, grantedById: sa.id } },
      },
    });

    await prisma.user.create({
      data: {
        username: inwardAdminUsername,
        fullName: 'Masters E2E Inward Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        adminModules: { create: { moduleId: inwMod.id, grantedById: sa.id } },
      },
    });

    await prisma.user.create({
      data: {
        username: empUsername,
        fullName: 'Masters E2E Employee',
        passwordHash,
        role: UserRole.EMPLOYEE,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        employeeProfile: {
          create: {
            employeeCode: `MST-EMP-${suffix.slice(-8)}`,
            isActive: true,
            createdByAdmin: { connect: { id: sa.id } },
          },
        },
      },
    });

    superToken = await loginAs(superAdminUsername);
    productAdminToken = await loginAs(productAdminUsername);
    inwardAdminToken = await loginAs(inwardAdminUsername);
    empToken = await loginAs(empUsername);
  });

  afterAll(async () => {
    await app.close();
  });

  it('supports Product Categories & Types CRUD, duplicate guard, and soft-delete', async () => {
    const catName = `E2E Shirts ${suffix}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/masters/product-categories')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        name: catName,
        sortOrder: 1,
        types: [{ name: 'Formal' }, { name: 'Casual' }],
      })
      .expect(201);

    const catId = createRes.body.data.id;
    expect(createRes.body.data.types).toHaveLength(2);

    // Duplicate category rejected with 409
    await request(app.getHttpServer())
      .post('/api/v1/masters/product-categories')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({ name: catName.toLowerCase() })
      .expect(409);

    // Update category & types
    const firstTypeId = createRes.body.data.types[0].id;
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/masters/product-categories/${catId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        types: [
          { id: firstTypeId, name: 'Formal Executive' },
          { name: 'Half Sleeve' },
        ],
      })
      .expect(200);
    expect(patchRes.body.data.types.map((t: { name: string }) => t.name)).toEqual([
      'Formal Executive',
      'Half Sleeve',
    ]);

    // Search & soft-delete
    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/masters/product-categories?search=${encodeURIComponent(catName)}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .expect(200);
    expect(listRes.body.data.items).toHaveLength(1);

    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/masters/product-categories/${catId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .expect(200);
    expect(delRes.body.data.isActive).toBe(false);
  });

  it('supports SizeMaster CRUD and duplicate protection', async () => {
    const sizeName = `SZ-${suffix.slice(-5)}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/masters/sizes')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({ name: sizeName, sortOrder: 10 })
      .expect(201);

    const sizeId = createRes.body.data.id;
    await request(app.getHttpServer())
      .post('/api/v1/masters/sizes')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({ name: sizeName.toLowerCase() })
      .expect(409);

    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/masters/sizes/${sizeId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({ sortOrder: 15 })
      .expect(200);
    expect(patchRes.body.data.sortOrder).toBe(15);

    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/masters/sizes/${sizeId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .expect(200);
    expect(delRes.body.data.isActive).toBe(false);
  });

  it('supports Transport, Supplier, Customer, and JobWorkUnit CRUD + transport FK validation', async () => {
    const trCode = `TR-${suffix.slice(-6)}`;
    const trRes = await request(app.getHttpServer())
      .post('/api/v1/masters/transports')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        name: `E2E KPN ${suffix}`,
        code: trCode,
        city: 'Tiruppur',
        chargePerKg: 14.5,
        fixedParcelRate: 220,
      })
      .expect(201);
    const transportId = trRes.body.data.id;
    expect(trRes.body.data.chargePerKg).toBe(14.5);

    // Supplier linked to Transport
    const supRes = await request(app.getHttpServer())
      .post('/api/v1/masters/suppliers')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        name: `E2E Mill ${suffix}`,
        city: 'Erode',
        gstNo: '33AAAAA0000A1Z5',
        transportId,
      })
      .expect(201);
    expect(supRes.body.data.transportId).toBe(transportId);

    // Invalid transportId rejected with 400
    await request(app.getHttpServer())
      .post('/api/v1/masters/suppliers')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ name: `E2E Bad Mill ${suffix}`, transportId: 'missing-tr' })
      .expect(400);

    // Customer & JobWorkUnit via SUPER_ADMIN
    const custRes = await request(app.getHttpServer())
      .post('/api/v1/masters/customers')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ name: `E2E Buyer ${suffix}`, city: 'Chennai', transportId })
      .expect(201);
    expect(custRes.body.data.name).toBe(`E2E Buyer ${suffix}`);

    const jwuRes = await request(app.getHttpServer())
      .post('/api/v1/masters/job-units')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        code: `JWU-${suffix.slice(-6)}`,
        unitName: `E2E Stitching ${suffix}`,
        workTypes: ['Stitching', 'Checking'],
      })
      .expect(201);
    expect(jwuRes.body.data.workTypes).toEqual(['Stitching', 'Checking']);
  });

  it('enforces RBAC on Core Masters endpoints (EMPLOYEE 403, missing module 403)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/masters/suppliers')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    // Product-only admin cannot access suppliers (requires INWARD or FABRIC_MASTER)
    await request(app.getHttpServer())
      .get('/api/v1/masters/suppliers')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .expect(403);

    // Inward-only admin cannot access product-categories (requires PRODUCT_MASTER or PRODUCTION)
    await request(app.getHttpServer())
      .get('/api/v1/masters/product-categories')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(403);
  });

  it('handles nullable PATCH clearing/omission, invalid value rejection, Customer transport contract, JobWorkUnit PATCH/DELETE, and 409 DUPLICATE_CODE', async () => {
    // 1) Transport: create with code & rates, duplicate code -> 409, omit preserves, null/"" clears, invalid -> 400
    const trCode1 = `TR-A1-${suffix.slice(-5)}`;
    const tr1 = await request(app.getHttpServer())
      .post('/api/v1/masters/transports')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        name: `E2E A1 Trans1 ${suffix}`,
        code: trCode1,
        chargePerKg: 18.5,
        fixedParcelRate: 300,
      })
      .expect(201);
    const tr1Id = tr1.body.data.id;

    await request(app.getHttpServer())
      .post('/api/v1/masters/transports')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ name: `E2E A1 Trans Dup ${suffix}`, code: trCode1 })
      .expect(409);

    const trOmit = await request(app.getHttpServer())
      .patch(`/api/v1/masters/transports/${tr1Id}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ city: 'Salem' })
      .expect(200);
    expect(trOmit.body.data).toMatchObject({
      code: trCode1,
      chargePerKg: 18.5,
      fixedParcelRate: 300,
      city: 'Salem',
    });

    const trClear = await request(app.getHttpServer())
      .patch(`/api/v1/masters/transports/${tr1Id}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ code: null, chargePerKg: null, fixedParcelRate: '' })
      .expect(200);
    expect(trClear.body.data).toMatchObject({
      code: null,
      chargePerKg: null,
      fixedParcelRate: null,
    });

    for (const badPayload of [
      { chargePerKg: -5 },
      { chargePerKg: 'not-a-number' },
      { code: 12345 },
    ]) {
      await request(app.getHttpServer())
        .patch(`/api/v1/masters/transports/${tr1Id}`)
        .set('Authorization', `Bearer ${inwardAdminToken}`)
        .send(badPayload)
        .expect(400);
    }

    // 2) Supplier: clear transportId with null, reject invalid transportId, soft-delete Transport preserves Supplier
    const sup = await request(app.getHttpServer())
      .post('/api/v1/masters/suppliers')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ name: `E2E A1 Sup ${suffix}`, transportId: tr1Id })
      .expect(201);
    const supId = sup.body.data.id;

    const supClear = await request(app.getHttpServer())
      .patch(`/api/v1/masters/suppliers/${supId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ transportId: null })
      .expect(200);
    expect(supClear.body.data.transportId).toBeNull();

    await request(app.getHttpServer())
      .patch(`/api/v1/masters/suppliers/${supId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ transportId: tr1Id })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/masters/transports/${tr1Id}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);

    const supAfterTrDelete = await prisma.supplier.findUniqueOrThrow({
      where: { id: supId },
    });
    expect(supAfterTrDelete.transportId).toBe(tr1Id);

    // 3) Customer: POST with frontend `transport`, GET returns `transport`, PATCH updates/clears, DELETE soft-deactivates
    const custCreate = await request(app.getHttpServer())
      .post('/api/v1/masters/customers')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        name: `E2E A1 Cust ${suffix}`,
        transport: 'BlueDart',
        city: 'Madurai',
      })
      .expect(201);
    const custId = custCreate.body.data.id;
    expect(custCreate.body.data.transport).toBe('BlueDart');
    expect(custCreate.body.data.transportName).toBe('BlueDart');

    const custList = await request(app.getHttpServer())
      .get(`/api/v1/masters/customers?search=${encodeURIComponent(`E2E A1 Cust ${suffix}`)}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(custList.body.data.items[0].transport).toBe('BlueDart');

    const custPatch = await request(app.getHttpServer())
      .patch(`/api/v1/masters/customers/${custId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ transport: 'DTDC', transportId: null })
      .expect(200);
    expect(custPatch.body.data.transport).toBe('DTDC');

    const custDel = await request(app.getHttpServer())
      .delete(`/api/v1/masters/customers/${custId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(custDel.body.data.isActive).toBe(false);

    // 4) JobWorkUnit: duplicate code -> 409, PATCH clears code, DELETE soft-deactivates
    const jwuCode = `JWU-A1-${suffix.slice(-5)}`;
    const jwu = await request(app.getHttpServer())
      .post('/api/v1/masters/job-units')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        code: jwuCode,
        unitName: `E2E A1 Unit ${suffix}`,
        workTypes: ['Printing'],
      })
      .expect(201);
    const jwuId = jwu.body.data.id;

    await request(app.getHttpServer())
      .post('/api/v1/masters/job-units')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ code: jwuCode, unitName: `E2E A1 Unit Dup ${suffix}` })
      .expect(409);

    const jwuPatch = await request(app.getHttpServer())
      .patch(`/api/v1/masters/job-units/${jwuId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ code: null, workTypes: ['Printing', 'Embroidery'] })
      .expect(200);
    expect(jwuPatch.body.data.code).toBeNull();
    expect(jwuPatch.body.data.workTypes).toEqual(['Printing', 'Embroidery']);

    const jwuDel = await request(app.getHttpServer())
      .delete(`/api/v1/masters/job-units/${jwuId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(jwuDel.body.data.isActive).toBe(false);
  });
});
