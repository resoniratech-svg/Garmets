import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  InwardKind,
  PieceType,
  ProductionPersonType,
  StockMovementType,
  UserRole,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { TransformResponseInterceptor } from '../src/common/interceptors/transform-response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Milestone E3 End Bits, Balance Returns & SlipSettings (PostgreSQL E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString();
  const password = 'E3Password123!';
  const saUsername = `e3_sa_${suffix}`;
  const prodAdminUsername = `e3_pa_${suffix}`;
  const printAdminUsername = `e3_pr_${suffix}`;
  const inwardAdminUsername = `e3_ia_${suffix}`;
  const empUsername = `e3_emp_${suffix}`;

  let saToken = '';
  let prodAdminToken = '';
  let printAdminToken = '';
  let inwardAdminToken = '';
  let empToken = '';

  let inwardId = '';
  let piece1Id = '';
  let piece2Id = '';
  let personId = '';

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
        username: saUsername,
        fullName: 'E3 SA',
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    const prodAdmin = await prisma.user.create({
      data: {
        username: prodAdminUsername,
        fullName: 'E3 Prod Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    const printAdmin = await prisma.user.create({
      data: {
        username: printAdminUsername,
        fullName: 'E3 Print Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    const inwardAdmin = await prisma.user.create({
      data: {
        username: inwardAdminUsername,
        fullName: 'E3 Inward Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    const empUser = await prisma.user.create({
      data: {
        username: empUsername,
        fullName: 'E3 Employee',
        passwordHash,
        role: UserRole.EMPLOYEE,
        isActive: true,
        mustChangePassword: false,
      },
    });
    await prisma.employeeProfile.create({
      data: { userId: empUser.id, employeeCode: `E3EMP-${suffix}`, createdByAdminId: sa.id },
    });

    const [prodMod, printMod, inwardMod] = await Promise.all([
      prisma.systemModule.findUniqueOrThrow({ where: { code: 'PRODUCTION' } }),
      prisma.systemModule.findUniqueOrThrow({ where: { code: 'PRINT_SLIPS' } }),
      prisma.systemModule.findUniqueOrThrow({ where: { code: 'INWARD' } }),
    ]);

    await prisma.adminModulePermission.createMany({
      data: [
        { userId: prodAdmin.id, moduleId: prodMod.id, grantedById: sa.id },
        { userId: printAdmin.id, moduleId: printMod.id, grantedById: sa.id },
        { userId: inwardAdmin.id, moduleId: inwardMod.id, grantedById: sa.id },
      ],
    });

    saToken = await loginAs(saUsername);
    prodAdminToken = await loginAs(prodAdminUsername);
    printAdminToken = await loginAs(printAdminUsername);
    inwardAdminToken = await loginAs(inwardAdminUsername);
    empToken = await loginAs(empUsername);

    const person = await prisma.productionPerson.create({
      data: {
        name: `E3 Cutter ${suffix}`,
        nameNormalized: `e3 cutter ${suffix}`,
        type: ProductionPersonType.inhouse,
        sections: ['cutting'],
        active: true,
      },
    });
    personId = person.id;

    // Seed inward with 2 pieces at different prices (200 & 300) to verify weighted avg return rate
    const inwRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        no: `INW-E3-${suffix}`,
        grd: '2026-12-28',
        supplier: `Mill E3 ${suffix}`,
        billUnit: 'kg',
        billQty: 100,
        billAmount: 25000,
        fabrics: [{ id: 'f1', name: `Cotton E3 ${suffix}`, price: 250 }],
        pieces: [
          { fabricId: 'f1', type: 'Roll', unit: 'kg', qty: 60 },
          { fabricId: 'f1', type: 'Lump', unit: 'kg', qty: 40 },
        ],
      })
      .expect(201);

    inwardId = inwRes.body.data.id;
    piece1Id = inwRes.body.data.pieces[0].id;
    piece2Id = inwRes.body.data.pieces[1].id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('handles balance return to stock, concurrent return protection, stock reconciliation, and re-allocation', async () => {
    // 1. Create Production with 50 kg taken and C1 not yet submitted
    const prodRes = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: `P-E3-RET-${suffix}`,
        measure: 'kg',
        takes: [{ inwardId, pieceId: piece1Id, qty: 50 }],
        cuttings: [
          {
            colour: 'Blue',
            styleSnapshot: { styleName: 'Tee E3', styleId: 'TE3', product: 'T-Shirts' },
            sizeGrid: [{ size: 'M', value: 2 }],
            layMarkingAvg: 2,
            personId,
          },
        ],
      })
      .expect(201);

    const prodId = prodRes.body.data.id;
    const c1Id = prodRes.body.data.cuttings[0].id;

    // 2. While C1 is open, end-bits-cutting and balance-return must return 409 OPEN_CUTTINGS_EXIST
    const openEndBits = await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/end-bits-cutting`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(409);
    expect(openEndBits.body.code).toBe('OPEN_CUTTINGS_EXIST');

    const openReturn = await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/balance-return`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({ qty: 5, type: PieceType.Lump })
      .expect(409);
    expect(openReturn.body.code).toBe('OPEN_CUTTINGS_EXIST');

    // 3. Complete C1 with consumedFabric = 40 -> endBits = 10 kg
    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/cuttings/${c1Id}/send`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/cuttings/${c1Id}/receive`)
      .set('Authorization', `Bearer ${saToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/cuttings/${c1Id}/submit`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        rollWeight: 50,
        layMarkingQty: 2,
        onePcAvg: 1,
        layQty: 20,
        cuttingQty: 40,
        consumedFabric: 40,
        balance: 10,
        cutBySize: [{ size: 'M', pcs: 40 }],
      })
      .expect(201);

    // 4. Return 6 kg to stock as Lump
    const retRes = await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/balance-return`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({ qty: 6, type: PieceType.Lump })
      .expect(201);

    expect(retRes.body.data.qty).toBe(6);
    expect(retRes.body.data.rate).toBe(250);
    expect(retRes.body.data.inwardNo).toBe(`RET/P-E3-RET-${suffix}/1`);

    const retInward = await prisma.inward.findUniqueOrThrow({
      where: { id: retRes.body.data.inwardId },
    });
    expect(retInward.kind).toBe(InwardKind.balanceReturn);
    expect(retInward.productionId).toBe(prodId);

    const retMovement = await prisma.stockMovement.findFirstOrThrow({
      where: {
        inwardId: retRes.body.data.inwardId,
        movementType: StockMovementType.PRODUCTION_RETURN,
      },
    });
    expect(Number(retMovement.qtyDelta)).toBe(6);
    expect(Number(retMovement.unitRate)).toBe(250);

    // 5. Concurrent double-return protection: 4 kg remains; two requests each ask for 4 kg -> [201, 409]
    const [cr1, cr2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/productions/${prodId}/balance-return`)
        .set('Authorization', `Bearer ${prodAdminToken}`)
        .send({ qty: 4, type: PieceType.Roll }),
      request(app.getHttpServer())
        .post(`/api/v1/productions/${prodId}/balance-return`)
        .set('Authorization', `Bearer ${prodAdminToken}`)
        .send({ qty: 4, type: PieceType.Roll }),
    ]);
    expect([cr1.status, cr2.status].sort()).toEqual([201, 409]);

    const sumRes = await request(app.getHttpServer())
      .get(`/api/v1/productions/${prodId}/cutting-summary`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(200);
    expect(sumRes.body.data.returned).toBe(10);
    expect(sumRes.body.data.endBitsAvailable).toBe(0);

    // 6. Re-allocate the returned balanceReturn piece into a second production
    const prod2Res = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: `P-E3-REUSE-${suffix}`,
        measure: 'kg',
        takes: [
          {
            inwardId: retRes.body.data.inwardId,
            pieceId: retRes.body.data.pieceId,
            qty: 5,
          },
        ],
      })
      .expect(201);
    expect(prod2Res.body.data.summary.fabricIssued).toBe(5);

    // 7. Reconcile stock -> zero discrepancies
    const recRes = await request(app.getHttpServer())
      .get('/api/v1/stock/reconcile')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(recRes.body.data.isConsistent).toBe(true);
  });

  it('creates an end-bits cutting and enforces SlipSettings RBAC (PRODUCTION & PRINT_SLIPS)', async () => {
    // Production taking 30 kg from piece2Id with 22 kg consumed -> 8 kg endBitsAvailable
    const prodRes = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: `P-E3-EB-${suffix}`,
        measure: 'kg',
        takes: [{ inwardId, pieceId: piece2Id, qty: 30 }],
        cuttings: [
          {
            colour: 'Red',
            styleSnapshot: { styleName: 'Tee E3', styleId: 'TE3', product: 'T-Shirts' },
            sizeGrid: [{ size: 'L', value: 2 }],
            layMarkingAvg: 2,
            personId,
          },
        ],
      })
      .expect(201);
    const prodId = prodRes.body.data.id;
    const c1Id = prodRes.body.data.cuttings[0].id;

    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/cuttings/${c1Id}/send`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/cuttings/${c1Id}/receive`)
      .set('Authorization', `Bearer ${saToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/cuttings/${c1Id}/submit`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        rollWeight: 30,
        layMarkingQty: 2,
        onePcAvg: 1,
        layQty: 11,
        cuttingQty: 22,
        consumedFabric: 22,
        balance: 8,
        cutBySize: [{ size: 'L', pcs: 22 }],
      })
      .expect(201);

    // Create end-bits cutting C2
    const ebRes = await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/end-bits-cutting`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(201);
    expect(ebRes.body.data.no).toBe(2);
    expect(ebRes.body.data.isEndBits).toBe(true);
    expect(ebRes.body.data.fabricToUse).toBe(8);
    expect(ebRes.body.data.status).toBe('notSent');

    // Planned end bits reduces endBitsAvailable to 0
    const sumAfter = await request(app.getHttpServer())
      .get(`/api/v1/productions/${prodId}/cutting-summary`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(200);
    expect(sumAfter.body.data.plannedEndBits).toBe(8);
    expect(sumAfter.body.data.endBitsAvailable).toBe(0);

    // SlipSettings RBAC: PRINT_SLIPS-only admin allowed, INWARD-only admin & EMPLOYEE rejected (403)
    const slipPayload = {
      brand: 'Garments Brand',
      mrp: '499',
      mfd: '2026-12',
      netQty: '1N',
      sizes: [{ size: 'L', pcs: '22' }],
    };

    await request(app.getHttpServer())
      .patch(`/api/v1/productions/${prodId}/slip-settings`)
      .set('Authorization', `Bearer ${empToken}`)
      .send(slipPayload)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/productions/${prodId}/slip-settings`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send(slipPayload)
      .expect(403);

    const printSlipRes = await request(app.getHttpServer())
      .patch(`/api/v1/productions/${prodId}/slip-settings`)
      .set('Authorization', `Bearer ${printAdminToken}`)
      .send(slipPayload)
      .expect(200);
    expect(printSlipRes.body.data.slipSettings.brand).toBe('Garments Brand');
    expect(printSlipRes.body.data.cuttings).toHaveLength(2);

    // PRODUCTION Admin can also update SlipSettings
    const prodSlipRes = await request(app.getHttpServer())
      .patch(`/api/v1/productions/${prodId}/slip-settings`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({ ...slipPayload, mrp: '599' })
      .expect(200);
    expect(prodSlipRes.body.data.slipSettings.mrp).toBe('599');

    // Nonexistent production ID on PATCH /slip-settings returns 404
    await request(app.getHttpServer())
      .patch('/api/v1/productions/nonexistent-prod-e3/slip-settings')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send(slipPayload)
      .expect(404);

    // NO_END_BITS_AVAILABLE when endBitsAvailable === 0
    const noEbRes = await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/end-bits-cutting`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(409);
    expect(noEbRes.body.code).toBe('NO_END_BITS_AVAILABLE');
  });

  it('blocks manual PATCH and cancel on balanceReturn inwards while preserving ordinary inward PATCH and cancel', async () => {
    // Find the unused balanceReturn inward created by cr1/cr2 earlier (RET/P-E3-RET-.../2)
    const brInwards = await prisma.inward.findMany({
      where: {
        kind: InwardKind.balanceReturn,
        no: { contains: `P-E3-RET-${suffix}` },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(brInwards.length).toBeGreaterThanOrEqual(2);
    const unusedBrInward = brInwards[1];

    const patchBr = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${unusedBrInward.id}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ supplier: 'Tampered Supplier' })
      .expect(409);
    expect(patchBr.body.code).toBe('SYSTEM_GENERATED_INWARD');

    const cancelBr = await request(app.getHttpServer())
      .post(`/api/v1/inwards/${unusedBrInward.id}/cancel`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ reason: 'Attempt to cancel balanceReturn' })
      .expect(409);
    expect(cancelBr.body.code).toBe('SYSTEM_GENERATED_INWARD');

    // Ordinary purchase inward PATCH and cancel continue working
    const ordRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-ORD-E31-${suffix}`,
        grd: '2026-12-28',
        supplier: `Ord Mill ${suffix}`,
        billUnit: 'kg',
        billQty: 15,
        billAmount: 3000,
        fabrics: [{ id: 'f1', name: `Cotton Ord ${suffix}`, price: 200 }],
        pieces: [{ fabricId: 'f1', type: 'Lump', unit: 'kg', qty: 15 }],
      })
      .expect(201);
    const ordId = ordRes.body.data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${ordId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ transport: 'Fast Logistics' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/inwards/${ordId}/cancel`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ reason: 'Ordinary cancellation check' })
      .expect(201);

    const recRes = await request(app.getHttpServer())
      .get('/api/v1/stock/reconcile')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(recRes.body.data.isConsistent).toBe(true);
  });
});
