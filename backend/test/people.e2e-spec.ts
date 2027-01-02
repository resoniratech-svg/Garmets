import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ProductionPersonType, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { TransformResponseInterceptor } from '../src/common/interceptors/transform-response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Milestone D People & Vendor Rates (PostgreSQL E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString();
  const password = 'PeoplePassword123!';
  const superAdminUsername = `ppl_e2e_sa_${suffix}`;
  const jobAdminUsername = `ppl_e2e_job_${suffix}`;
  const inwardAdminUsername = `ppl_e2e_inw_${suffix}`;
  const empUsername = `ppl_e2e_emp_${suffix}`;

  let superToken = '';
  let jobAdminToken = '';
  let inwardAdminToken = '';
  let empToken = '';
  let employeeProfileId = '';
  let jobWorkUnitId = '';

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
        fullName: 'People E2E Super Admin',
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });

    const jobMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'JOB_WORKERS' },
    });
    const inwMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'INWARD' },
    });

    await prisma.user.create({
      data: {
        username: jobAdminUsername,
        fullName: 'People E2E Job Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        adminModules: { create: { moduleId: jobMod.id, grantedById: sa.id } },
      },
    });

    await prisma.user.create({
      data: {
        username: inwardAdminUsername,
        fullName: 'People E2E Inward Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        adminModules: { create: { moduleId: inwMod.id, grantedById: sa.id } },
      },
    });

    const empUser = await prisma.user.create({
      data: {
        username: empUsername,
        fullName: 'People E2E Employee',
        passwordHash,
        role: UserRole.EMPLOYEE,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        employeeProfile: {
          create: {
            employeeCode: `PPL-EMP-${suffix.slice(-8)}`,
            isActive: true,
            createdByAdmin: { connect: { id: sa.id } },
          },
        },
      },
      include: { employeeProfile: true },
    });
    employeeProfileId = empUser.employeeProfile!.id;

    superToken = await loginAs(superAdminUsername);
    jobAdminToken = await loginAs(jobAdminUsername);
    inwardAdminToken = await loginAs(inwardAdminUsername);
    empToken = await loginAs(empUsername);

    const jwuRes = await request(app.getHttpServer())
      .post('/api/v1/masters/job-units')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        code: `PPL-JWU-${suffix.slice(-5)}`,
        unitName: `People E2E Unit ${suffix}`,
        workTypes: ['Printing'],
      })
      .expect(201);
    jobWorkUnitId = jwuRes.body.data.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('supports ProductionPerson CRUD, optional EmployeeProfile/JobWorkUnit linking, section filtering, duplicate 409, and soft-deactivation', async () => {
    // Validation: empty sections -> 400
    await request(app.getHttpServer())
      .post('/api/v1/people')
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .send({
        name: `PPL BadSec ${suffix}`,
        type: ProductionPersonType.outside,
        sections: [],
      })
      .expect(400);

    // Invalid employeeProfileId -> 400 INVALID_EMPLOYEE_REFERENCE
    const badEmp = await request(app.getHttpServer())
      .post('/api/v1/people')
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .send({
        name: `PPL BadEmp ${suffix}`,
        type: ProductionPersonType.inhouse,
        sections: ['cutting'],
        employeeProfileId: '11111111-1111-4111-8111-111111111111',
      })
      .expect(400);
    expect(badEmp.body.code).toBe('INVALID_EMPLOYEE_REFERENCE');

    // Create inhouse person linked to EmployeeProfile
    const inhouseName = `E2E Ramesh ${suffix}`;
    const createInhouse = await request(app.getHttpServer())
      .post('/api/v1/people')
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .send({
        name: inhouseName,
        type: ProductionPersonType.inhouse,
        sections: ['cutting', 'checking'],
        phone: '9876543210',
        employeeProfileId,
      })
      .expect(201);
    const inhouseId = createInhouse.body.data.id;
    expect(createInhouse.body.data).toMatchObject({
      name: inhouseName,
      type: 'inhouse',
      sections: ['cutting', 'checking'],
      employeeProfileId,
      active: true,
    });

    // Create outside person linked to JobWorkUnit
    const outsideName = `E2E Ravi Prints ${suffix}`;
    const createOutside = await request(app.getHttpServer())
      .post('/api/v1/people')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        name: outsideName,
        type: ProductionPersonType.outside,
        sections: ['printing'],
        jobWorkUnitId,
      })
      .expect(201);
    const outsideId = createOutside.body.data.id;

    // Duplicate name -> 409 DUPLICATE_PERSON
    await request(app.getHttpServer())
      .post('/api/v1/people')
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .send({
        name: inhouseName.toLowerCase(),
        type: ProductionPersonType.inhouse,
        sections: ['cutting'],
      })
      .expect(409);

    // Section filter
    const secList = await request(app.getHttpServer())
      .get(`/api/v1/people?section=printing&search=${encodeURIComponent(outsideName)}`)
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .expect(200);
    expect(secList.body.data.items).toHaveLength(1);
    expect(secList.body.data.items[0].id).toBe(outsideId);

    // Nullable PATCH clears phone & employeeProfileId
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/people/${inhouseId}`)
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .send({ phone: null, employeeProfileId: '' })
      .expect(200);
    expect(patchRes.body.data.phone).toBeNull();
    expect(patchRes.body.data.employeeProfileId).toBeNull();

    // Soft-deactivate
    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/people/${inhouseId}`)
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .expect(200);
    expect(delRes.body.data.active).toBe(false);
  });

  it('supports VendorRate CRUD, inactive Person rejection, duplicate 409, nullable PATCH, and soft-deactivation', async () => {
    const personRes = await request(app.getHttpServer())
      .post('/api/v1/people')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        name: `E2E VR Vendor ${suffix}`,
        type: ProductionPersonType.outside,
        sections: ['stitching'],
      })
      .expect(201);
    const personId = personRes.body.data.id;

    // Create VendorRate
    const vendorName = `E2E VR Vendor ${suffix}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/vendor-rates')
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .send({
        vendor: vendorName,
        chargeKey: 'stitching',
        label: 'Full Sleeve Stitch',
        rate: 28.5,
        basis: 'per_piece',
        style: 'TRN 1000',
        product: 'Shirt',
        personId,
      })
      .expect(201);
    const vrId = createRes.body.data.id;
    expect(createRes.body.data).toMatchObject({
      vendor: vendorName,
      chargeKey: 'stitching',
      rate: 28.5,
      basis: 'per_piece',
      style: 'TRN 1000',
      product: 'Shirt',
      personId,
      isActive: true,
    });

    // Duplicate scope -> 409 DUPLICATE_VENDOR_RATE
    await request(app.getHttpServer())
      .post('/api/v1/vendor-rates')
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .send({
        vendor: vendorName.toLowerCase(),
        chargeKey: 'STITCHING',
        rate: 30,
        style: 'trn 1000',
        product: 'shirt',
      })
      .expect(409);

    // Negative rate -> 400
    await request(app.getHttpServer())
      .patch(`/api/v1/vendor-rates/${vrId}`)
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .send({ rate: -5 })
      .expect(400);

    // Clear nullable fields via PATCH
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/vendor-rates/${vrId}`)
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .send({ style: null, product: '', personId: null, rate: 32 })
      .expect(200);
    expect(patchRes.body.data).toMatchObject({
      style: null,
      product: null,
      personId: null,
      rate: 32,
    });

    // Soft-deactivate person & verify linking inactive person to VendorRate is rejected (400)
    await request(app.getHttpServer())
      .delete(`/api/v1/people/${personId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);

    const badPersonVr = await request(app.getHttpServer())
      .post('/api/v1/vendor-rates')
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .send({
        vendor: vendorName,
        chargeKey: 'checking',
        rate: 5,
        personId,
      })
      .expect(400);
    expect(badPersonVr.body.code).toBe('INVALID_PERSON_REFERENCE');

    // Soft-deactivate VendorRate
    const delVr = await request(app.getHttpServer())
      .delete(`/api/v1/vendor-rates/${vrId}`)
      .set('Authorization', `Bearer ${jobAdminToken}`)
      .expect(200);
    expect(delVr.body.data.isActive).toBe(false);
  });

  it('enforces RBAC on /people and /vendor-rates (EMPLOYEE 403, INWARD-only ADMIN 403, SUPER_ADMIN 200)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/people')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/vendor-rates')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/people')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/vendor-rates')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/people')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
  });
});
