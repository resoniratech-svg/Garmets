import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Measure, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { TransformResponseInterceptor } from '../src/common/interceptors/transform-response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Milestone B Fabric & Material Masters (PostgreSQL E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString();
  const password = 'FabricMatPassword123!';
  const superAdminUsername = `fm_e2e_sa_${suffix}`;
  const fabricAdminUsername = `fm_e2e_fab_${suffix}`;
  const empUsername = `fm_e2e_emp_${suffix}`;

  let superToken = '';
  let fabricAdminToken = '';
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
        fullName: 'FM E2E Super Admin',
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });

    const fabMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'FABRIC_MASTER' },
    });

    await prisma.user.create({
      data: {
        username: fabricAdminUsername,
        fullName: 'FM E2E Fabric Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        adminModules: { create: { moduleId: fabMod.id, grantedById: sa.id } },
      },
    });

    await prisma.user.create({
      data: {
        username: empUsername,
        fullName: 'FM E2E Employee',
        passwordHash,
        role: UserRole.EMPLOYEE,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        employeeProfile: {
          create: {
            employeeCode: `FM-EMP-${suffix.slice(-8)}`,
            isActive: true,
            createdByAdmin: { connect: { id: sa.id } },
          },
        },
      },
    });

    superToken = await loginAs(superAdminUsername);
    fabricAdminToken = await loginAs(fabricAdminUsername);
    empToken = await loginAs(empUsername);
  });

  afterAll(async () => {
    await app.close();
  });

  it('supports FabricMaster CRUD, MediaAsset & Supplier validation, nullable PATCH, duplicate 409, and soft-delete', async () => {
    // Upload a valid PNG swatch via MediaModule
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const mediaRes = await request(app.getHttpServer())
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .attach('file', validPng, {
        filename: 'fabric.png',
        contentType: 'image/png',
      })
      .expect(201);
    const mediaId = mediaRes.body.data.id;
    const mediaUrl = mediaRes.body.data.url;

    // Create Supplier
    const supRes = await request(app.getHttpServer())
      .post('/api/v1/masters/suppliers')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({ name: `FM E2E Mill ${suffix}` })
      .expect(201);
    const supplierId = supRes.body.data.id;

    // Invalid supplierId -> 400 INVALID_SUPPLIER_REFERENCE
    const badSup = await request(app.getHttpServer())
      .post('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({
        name: `FM Bad Sup ${suffix}`,
        purchaseUnit: 'kgs',
        purchaseRate: 200,
        supplierId: 'nonexistent-sup',
      })
      .expect(400);
    expect(badSup.body.code).toBe('INVALID_SUPPLIER_REFERENCE');

    // Invalid mediaAssetId -> 400 INVALID_MEDIA_ASSET
    const badMed = await request(app.getHttpServer())
      .post('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({
        name: `FM Bad Med ${suffix}`,
        purchaseUnit: 'mtr',
        purchaseRate: 150,
        mediaAssetId: 'nonexistent-med',
      })
      .expect(400);
    expect(badMed.body.code).toBe('INVALID_MEDIA_ASSET');

    // Invalid purchaseUnit & negative rate -> 400
    await request(app.getHttpServer())
      .post('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({
        name: `FM Bad Unit ${suffix}`,
        purchaseUnit: 'pcs',
        purchaseRate: -10,
      })
      .expect(400);

    // Valid FabricMaster creation (with frontend 'kgs' alias -> Measure.kg)
    const fabName = `E2E DotNet ${suffix}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({
        name: fabName,
        fabricType: 'Knitted',
        category: 'Cotton',
        description: 'Solid Plain',
        supplierName: `FM E2E Mill ${suffix}`,
        supplierId,
        purchaseUnit: 'kgs',
        purchaseRate: 245.5,
        gsm: '180',
        width: '60"',
        composition: '100% Cotton',
        fabricMode: 'Open Roll',
        imageUrl: mediaUrl,
        mediaAssetId: mediaId,
      })
      .expect(201);

    const fabricId = createRes.body.data.id;
    expect(createRes.body.data).toMatchObject({
      name: fabName,
      purchaseUnit: Measure.kg,
      purchaseRate: 245.5,
      supplierId,
      mediaAssetId: mediaId,
      isActive: true,
    });

    // Duplicate name (case-insensitive) -> 409 DUPLICATE_FABRIC
    await request(app.getHttpServer())
      .post('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({
        name: fabName.toLowerCase(),
        purchaseUnit: Measure.kg,
        purchaseRate: 245.5,
      })
      .expect(409);

    // MediaAsset referenced by active FabricMaster cannot be deleted -> 409 MEDIA_IN_USE
    const delMedInUse = await request(app.getHttpServer())
      .delete(`/api/v1/uploads/${mediaId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .expect(409);
    expect(delMedInUse.body.code).toBe('MEDIA_IN_USE');

    // PATCH omitting fields preserves them; PATCH null clears nullable fields
    const patchOmit = await request(app.getHttpServer())
      .patch(`/api/v1/masters/fabrics/${fabricId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({ purchaseRate: 260 })
      .expect(200);
    expect(patchOmit.body.data).toMatchObject({
      purchaseRate: 260,
      supplierId,
      mediaAssetId: mediaId,
      gsm: '180',
    });

    const patchClear = await request(app.getHttpServer())
      .patch(`/api/v1/masters/fabrics/${fabricId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({ supplierId: null, gsm: null, imageUrl: '', mediaAssetId: null })
      .expect(200);
    expect(patchClear.body.data).toMatchObject({
      supplierId: null,
      gsm: null,
      imageUrl: null,
      mediaAssetId: null,
    });

    // Search & pagination
    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/masters/fabrics?search=${encodeURIComponent(fabName)}&isActive=true&page=1&limit=10`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .expect(200);
    expect(listRes.body.data.items).toHaveLength(1);

    // Soft-delete
    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/masters/fabrics/${fabricId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .expect(200);
    expect(delRes.body.data.isActive).toBe(false);
  });

  it('supports RawMaterial CRUD, duplicate 409, nullable stockQty PATCH, search/filter, and soft-delete', async () => {
    const matName = `E2E Button ${suffix}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/masters/materials')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({
        name: matName,
        unit: 'gross',
        rate: 120,
        stockQty: 40.5,
      })
      .expect(201);

    const matId = createRes.body.data.id;
    expect(createRes.body.data).toMatchObject({
      name: matName,
      unit: 'gross',
      rate: 120,
      stockQty: 40.5,
      isActive: true,
    });

    // Duplicate name -> 409
    await request(app.getHttpServer())
      .post('/api/v1/masters/materials')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({ name: matName.toLowerCase(), unit: 'gross', rate: 120 })
      .expect(409);

    // Negative rate/stockQty -> 400
    await request(app.getHttpServer())
      .patch(`/api/v1/masters/materials/${matId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({ stockQty: -1 })
      .expect(400);

    // Clear stockQty with null & update rate
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/masters/materials/${matId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({ rate: 135, stockQty: null })
      .expect(200);
    expect(patchRes.body.data).toMatchObject({
      rate: 135,
      stockQty: null,
    });

    // Soft-delete & filter isActive=false
    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/masters/materials/${matId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .expect(200);
    expect(delRes.body.data.isActive).toBe(false);

    const inactiveList = await request(app.getHttpServer())
      .get(`/api/v1/masters/materials?search=${encodeURIComponent(matName)}&isActive=false`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(inactiveList.body.data.items).toHaveLength(1);
  });

  it('enforces RBAC on FabricMaster & RawMaterial routes (EMPLOYEE 403 and unauthorized ADMIN 403)', async () => {
    const fgMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'FINISHED_GOODS' },
    });
    const sa = await prisma.user.findUniqueOrThrow({
      where: { username: superAdminUsername },
      select: { id: true, passwordHash: true },
    });
    const fgAdminUsername = `fm_e2e_fg_${suffix}`;
    await prisma.user.create({
      data: {
        username: fgAdminUsername,
        fullName: 'FM E2E FG Only Admin',
        passwordHash: sa.passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        adminModules: { create: { moduleId: fgMod.id, grantedById: sa.id } },
      },
    });
    const fgAdminToken = await loginAs(fgAdminUsername);

    await request(app.getHttpServer())
      .get('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/masters/materials')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${fgAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/masters/materials')
      .set('Authorization', `Bearer ${fgAdminToken}`)
      .expect(403);
  });

  it('rejects inactive Supplier on FabricMaster, blocks MediaAsset delete on inactive FabricMaster, handles RawMaterial stockQty omission/empty-string, and handles concurrent media delete vs link safely', async () => {
    // 1) Inactive Supplier cannot be linked on POST or PATCH
    const supRes = await request(app.getHttpServer())
      .post('/api/v1/masters/suppliers')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({ name: `FM B1 Inactive Sup ${suffix}` })
      .expect(201);
    const inactiveSupId = supRes.body.data.id;

    await request(app.getHttpServer())
      .delete(`/api/v1/masters/suppliers/${inactiveSupId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .expect(200);

    const badSupCreate = await request(app.getHttpServer())
      .post('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({
        name: `FM B1 InactSup Fab ${suffix}`,
        purchaseUnit: 'kgs',
        purchaseRate: 180,
        supplierId: inactiveSupId,
      })
      .expect(400);
    expect(badSupCreate.body.code).toBe('INVALID_SUPPLIER_REFERENCE');

    // 2) Inactive FabricMaster still prevents referenced MediaAsset deletion (409 MEDIA_IN_USE)
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const medRes = await request(app.getHttpServer())
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .attach('file', validPng, { filename: 'b1.png', contentType: 'image/png' })
      .expect(201);
    const medId = medRes.body.data.id;

    const fabRes = await request(app.getHttpServer())
      .post('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({
        name: `FM B1 MediaLock ${suffix}`,
        purchaseUnit: 'mtr',
        purchaseRate: 150,
        imageUrl: medRes.body.data.url,
        mediaAssetId: medId,
      })
      .expect(201);
    const fabId = fabRes.body.data.id;

    // PATCH with inactive supplier rejected
    const badSupPatch = await request(app.getHttpServer())
      .patch(`/api/v1/masters/fabrics/${fabId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({ supplierId: inactiveSupId })
      .expect(400);
    expect(badSupPatch.body.code).toBe('INVALID_SUPPLIER_REFERENCE');

    // Soft-deactivate FabricMaster
    await request(app.getHttpServer())
      .delete(`/api/v1/masters/fabrics/${fabId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .expect(200);

    // MediaAsset delete still blocked with 409 MEDIA_IN_USE
    const delMedAfterDeactivate = await request(app.getHttpServer())
      .delete(`/api/v1/uploads/${medId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .expect(409);
    expect(delMedAfterDeactivate.body.code).toBe('MEDIA_IN_USE');

    // 3) RawMaterial stockQty omission preserves value; "" clears to null
    const matRes = await request(app.getHttpServer())
      .post('/api/v1/masters/materials')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({
        name: `FM B1 Mat ${suffix}`,
        unit: 'pcs',
        rate: 25,
        stockQty: 75,
      })
      .expect(201);
    const matId = matRes.body.data.id;

    const matOmit = await request(app.getHttpServer())
      .patch(`/api/v1/masters/materials/${matId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({ rate: 30 })
      .expect(200);
    expect(matOmit.body.data).toMatchObject({ rate: 30, stockQty: 75 });

    const matClearEmpty = await request(app.getHttpServer())
      .patch(`/api/v1/masters/materials/${matId}`)
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .send({ stockQty: '' })
      .expect(200);
    expect(matClearEmpty.body.data.stockQty).toBeNull();

    // 4) Concurrent DELETE /uploads/:id vs POST /masters/fabrics { mediaAssetId }
    const concMed = await request(app.getHttpServer())
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${fabricAdminToken}`)
      .attach('file', validPng, { filename: 'conc.png', contentType: 'image/png' })
      .expect(201);
    const concMedId = concMed.body.data.id;

    const [delRes, linkRes] = await Promise.all([
      request(app.getHttpServer())
        .delete(`/api/v1/uploads/${concMedId}`)
        .set('Authorization', `Bearer ${fabricAdminToken}`),
      request(app.getHttpServer())
        .post('/api/v1/masters/fabrics')
        .set('Authorization', `Bearer ${fabricAdminToken}`)
        .send({
          name: `FM B1 Conc ${suffix}`,
          purchaseUnit: 'kgs',
          purchaseRate: 190,
          imageUrl: concMed.body.data.url,
          mediaAssetId: concMedId,
        }),
    ]);

    // Never 500; strictly one of two valid serialized outcomes:
    if (delRes.status === 200) {
      expect(linkRes.status).toBe(400);
      expect(linkRes.body.code).toBe('INVALID_MEDIA_ASSET');
    } else {
      expect(delRes.status).toBe(409);
      expect(delRes.body.code).toBe('MEDIA_IN_USE');
      expect(linkRes.status).toBe(201);
    }
  });
});
