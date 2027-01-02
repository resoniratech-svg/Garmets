import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Measure, PieceType, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { TransformResponseInterceptor } from '../src/common/interceptors/transform-response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Inward & Stock Module (e2e against PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString(36);
  const superAdminTokenPayload = {
    username: `inw_e2e_sa_${suffix}`,
    password: 'Password@123',
  };
  const inwardAdminUser = `inw_e2e_admin_${suffix}`;
  const prodAdminUser = `inw_e2e_prod_${suffix}`;
  const empUser = `inw_e2e_emp_${suffix}`;

  let saToken = '';
  let inwardAdminToken = '';
  let prodAdminToken = '';
  let empToken = '';

  const createdUserIds: string[] = [];

  async function loginAs(username: string, password: string): Promise<string> {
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
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalInterceptors(new TransformResponseInterceptor());
    app.useGlobalFilters(new AllExceptionsFilter());

    await app.init();
    prisma = app.get(PrismaService);

    const passwordHash = await bcrypt.hash(superAdminTokenPayload.password, 10);
    const sa = await prisma.user.create({
      data: {
        username: superAdminTokenPayload.username,
        fullName: 'E2E Super Admin',
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    createdUserIds.push(sa.id);
    saToken = await loginAs(
      superAdminTokenPayload.username,
      superAdminTokenPayload.password,
    );

    const inwardMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'INWARD' },
    });
    const prodMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'PRODUCTION' },
    });

    const inwardAdmin = await prisma.user.create({
      data: {
        username: inwardAdminUser,
        fullName: 'E2E Inward Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        adminModules: {
          create: { moduleId: inwardMod.id, grantedById: sa.id },
        },
      },
    });
    createdUserIds.push(inwardAdmin.id);
    inwardAdminToken = await loginAs(
      inwardAdminUser,
      superAdminTokenPayload.password,
    );

    const prodAdmin = await prisma.user.create({
      data: {
        username: prodAdminUser,
        fullName: 'E2E Prod Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        adminModules: {
          create: { moduleId: prodMod.id, grantedById: sa.id },
        },
      },
    });
    createdUserIds.push(prodAdmin.id);
    prodAdminToken = await loginAs(
      prodAdminUser,
      superAdminTokenPayload.password,
    );

    const emp = await prisma.user.create({
      data: {
        username: empUser,
        fullName: 'E2E Employee',
        passwordHash,
        role: UserRole.EMPLOYEE,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        employeeProfile: {
          create: {
            employeeCode: `EMP-E2E-${suffix}`,
            isActive: true,
            createdByAdmin: { connect: { id: sa.id } },
          },
        },
      },
    });
    createdUserIds.push(emp.id);
    empToken = await loginAs(empUser, superAdminTokenPayload.password);
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces RBAC: EMPLOYEE blocked (403), PRODUCTION admin can read stock but not create inward', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/inwards')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/stock/fabrics')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({})
      .expect(403);
  });

  it('creates inward, blocks duplicate no & active supplier billNo, allows optional blank billNo', async () => {
    const no1 = `E2E-INW-${suffix}-1`;
    const no2 = `E2E-INW-${suffix}-2`;
    const no3 = `E2E-INW-${suffix}-3`;
    const fabricName = `E2E Dot Net ${suffix}`;

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: no1,
        grd: '2026-12-21',
        supplier: `E2E Mill ${suffix}`,
        lot: 4,
        billNo: `BILL-${suffix}`,
        billDate: '2026-12-20',
        billAmount: 20000,
        billUnit: Measure.kg,
        billQty: 100,
        fabrics: [{ id: 'f1', name: fabricName, price: 200, colour: 'Black' }],
        pieces: [
          { fabricId: 'f1', type: PieceType.Lump, qty: 60 },
          { fabricId: 'f1', type: PieceType.Roll, qty: 40 },
        ],
      })
      .expect(201);

    const inwardId = createRes.body.data.id;
    expect(createRes.body.data.summary.enteredQty).toBe(100);
    expect(createRes.body.data.lot).toBe(4);

    // Duplicate manual Inward No blocked
    const dupNoRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: no1,
        grd: '2026-12-21',
        supplier: `Other Mill ${suffix}`,
        billUnit: Measure.kg,
        billQty: 10,
        fabrics: [{ id: 'f1', name: fabricName, price: 200 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 10 }],
      })
      .expect(409);
    expect(dupNoRes.body.code).toBe('DUPLICATE_INWARD_NO');

    // Duplicate active supplier + billNo blocked
    const dupBillRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: no2,
        grd: '2026-12-21',
        supplier: `E2E Mill ${suffix}`,
        billNo: `BILL-${suffix}`,
        billUnit: Measure.kg,
        billQty: 10,
        fabrics: [{ id: 'f1', name: fabricName, price: 200 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 10 }],
      })
      .expect(409);
    expect(dupBillRes.body.code).toBe('DUPLICATE_SUPPLIER_BILL_NO');

    // Optional blank billNo allowed multiple times for same supplier
    await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: no2,
        grd: '2026-12-21',
        supplier: `E2E Mill ${suffix}`,
        billNo: '',
        billUnit: Measure.kg,
        billQty: 20,
        fabrics: [{ id: 'f1', name: fabricName, price: 210 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 20 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: no3,
        grd: '2026-12-21',
        supplier: `E2E Mill ${suffix}`,
        billUnit: Measure.kg,
        billQty: 15,
        fabrics: [{ id: 'f1', name: fabricName, price: 210 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 15 }],
      })
      .expect(201);

    // Reject billUnit change on PATCH (409 BILL_UNIT_IMMUTABLE)
    const unitChangeRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ billUnit: Measure.m })
      .expect(409);
    expect(unitChangeRes.body.code).toBe('BILL_UNIT_IMMUTABLE');
  });

  it('protects stock_movements with PostgreSQL append-only trigger and reconciles kg & m stock', async () => {
    const noKg = `E2E-KG-${suffix}`;
    const noM = `E2E-M-${suffix}`;
    const fabricName = `E2E Jersey ${suffix}`;

    const kgRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        no: noKg,
        grd: '2026-12-21',
        supplier: `E2E Knit ${suffix}`,
        billNo: `KG-BILL-${suffix}`,
        billUnit: Measure.kg,
        billQty: 50,
        fabrics: [{ id: 'f1', name: fabricName, price: 250 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 50 }],
      })
      .expect(201);

    const kgInwardId = kgRes.body.data.id;
    const kgFabId = kgRes.body.data.fabrics[0].id;
    const kgPieceId = kgRes.body.data.pieces[0].id;

    // Update unused piece rate -> records qtyDelta=0 movement
    await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${kgInwardId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        fabrics: [{ id: kgFabId, name: fabricName, price: 275 }],
      })
      .expect(200);

    // Cancel kg inward and re-enter in meters
    await request(app.getHttpServer())
      .post(`/api/v1/inwards/${kgInwardId}/cancel`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ reason: 'Wrong bill unit entered' })
      .expect(201);

    // Cancelled inward no remains permanently reserved
    const reuseCancelledNo = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        no: noKg,
        grd: '2026-12-21',
        supplier: `E2E Knit ${suffix}`,
        billUnit: Measure.m,
        billQty: 120,
        fabrics: [{ id: 'f1', name: fabricName, price: 95 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 120 }],
      })
      .expect(409);
    expect(reuseCancelledNo.body.code).toBe('DUPLICATE_INWARD_NO');

    // Create corrected inward in meters (even reusing same supplier billNo is allowed because kg inward is cancelled)
    await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        no: noM,
        grd: '2026-12-21',
        supplier: `E2E Knit ${suffix}`,
        billNo: `KG-BILL-${suffix}`,
        billUnit: Measure.m,
        billQty: 120,
        fabrics: [{ id: 'f1', name: fabricName, price: 95 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 120 }],
      })
      .expect(201);

    // Verify PostgreSQL append-only trigger blocks direct UPDATE and DELETE on stock_movements
    await expect(
      prisma.$executeRaw`UPDATE stock_movements SET qty_delta = 999 WHERE piece_id = ${kgPieceId}`,
    ).rejects.toThrow();

    await expect(
      prisma.$executeRaw`DELETE FROM stock_movements WHERE piece_id = ${kgPieceId}`,
    ).rejects.toThrow();

    // Verify reconciliation across all stock keys
    const reconcileRes = await request(app.getHttpServer())
      .get('/api/v1/stock/reconcile')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);

    expect(reconcileRes.body.data.isConsistent).toBe(true);
    expect(reconcileRes.body.data.discrepancies).toHaveLength(0);
  });

  it('handles PATCH lifecycle: edit unused piece, soft-deactivate omitted piece, add fabric & piece, and rename unused fabric', async () => {
    const oldFabName = `E2E OldFab ${suffix}`;
    const newFabName = `E2E NewFab ${suffix}`;
    const addedFabName = `E2E AddedFab ${suffix}`;

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-PATCH-${suffix}`,
        grd: '2026-12-21',
        supplier: `E2E Patch Mill ${suffix}`,
        billUnit: Measure.kg,
        billQty: 100,
        fabrics: [{ id: 'fabA', name: oldFabName, price: 200 }],
        pieces: [
          { fabricId: 'fabA', type: PieceType.Lump, qty: 60 },
          { fabricId: 'fabA', type: PieceType.Roll, qty: 40 },
        ],
      })
      .expect(201);

    const inwardId = createRes.body.data.id;
    const fabAId = createRes.body.data.fabrics[0].id;
    const p1Id = createRes.body.data.pieces[0].id;

    // 1) Edit p1 qty (60 -> 70), omit p2 (soft-deactivate -> -40), add fabB & new piece (25)
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        fabrics: [
          { id: fabAId, name: oldFabName, price: 200 },
          { id: 'tmp-fabB', name: addedFabName, price: 300 },
        ],
        pieces: [
          { id: p1Id, fabricId: fabAId, type: PieceType.Lump, qty: 70 },
          { fabricId: 'tmp-fabB', type: PieceType.Roll, qty: 25 },
        ],
      })
      .expect(200);

    expect(patchRes.body.data.fabrics).toHaveLength(2);
    expect(patchRes.body.data.pieces).toHaveLength(2);
    expect(patchRes.body.data.summary.enteredQty).toBe(95);

    const fabBId = patchRes.body.data.fabrics.find(
      (f: { name: string }) => f.name === addedFabName,
    ).id;
    const p3Id = patchRes.body.data.pieces[1].id;

    const mvRes1 = await request(app.getHttpServer())
      .get(`/api/v1/stock/movements?inwardId=${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);

    const deltas = mvRes1.body.data.items.map((m: { qtyDelta: number }) => m.qtyDelta);
    expect(deltas).toEqual(expect.arrayContaining([60, 40, 10, -40, 25]));

    // 2) Rename unused fabA -> newFabName and verify old/new stockKey reconciliation
    await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        fabrics: [
          { id: fabAId, name: newFabName, price: 200 },
          { id: fabBId, name: addedFabName, price: 300 },
        ],
        pieces: [
          { id: p1Id, fabricId: fabAId, type: PieceType.Lump, qty: 70 },
          { id: p3Id, fabricId: fabBId, type: PieceType.Roll, qty: 25 },
        ],
      })
      .expect(200);

    const oldKey = `kg:${oldFabName.toLowerCase()}`;
    const newKey = `kg:${newFabName.toLowerCase()}`;

    const mvRes2 = await request(app.getHttpServer())
      .get(`/api/v1/stock/movements?inwardId=${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);

    const renameOut = mvRes2.body.data.items.find(
      (m: { stockKey: string; qtyDelta: number }) =>
        m.stockKey === oldKey && m.qtyDelta === -70,
    );
    const renameIn = mvRes2.body.data.items.find(
      (m: { stockKey: string; qtyDelta: number }) =>
        m.stockKey === newKey && m.qtyDelta === 70,
    );
    expect(renameOut).toBeDefined();
    expect(renameIn).toBeDefined();

    const reconcileRes = await request(app.getHttpServer())
      .get('/api/v1/stock/reconcile')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);

    expect(reconcileRes.body.data.isConsistent).toBe(true);
    const oldRow = reconcileRes.body.data.rows.find(
      (r: { stockKey: string }) => r.stockKey === oldKey,
    );
    const newRow = reconcileRes.body.data.rows.find(
      (r: { stockKey: string }) => r.stockKey === newKey,
    );
    expect(oldRow).toMatchObject({ pieceAvailableQty: 0, ledgerQty: 0, diff: 0, consistent: true });
    expect(newRow).toMatchObject({ pieceAvailableQty: 70, ledgerQty: 70, diff: 0, consistent: true });
  });

  it('protects usedQty > 0 stock against removal, invalid qty reduction, fabric rename, rate overwrite, and cancellation', async () => {
    const fabName = `E2E UsedFab ${suffix}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-USED-${suffix}`,
        grd: '2026-12-21',
        supplier: `E2E Used Mill ${suffix}`,
        billUnit: Measure.kg,
        billQty: 100,
        fabrics: [{ id: 'f1', name: fabName, price: 200 }],
        pieces: [
          { fabricId: 'f1', type: PieceType.Lump, qty: 60 },
          { fabricId: 'f1', type: PieceType.Roll, qty: 40 },
        ],
      })
      .expect(201);

    const inwardId = createRes.body.data.id;
    const fabId = createRes.body.data.fabrics[0].id;
    const pUsedId = createRes.body.data.pieces[0].id;
    const pUnusedId = createRes.body.data.pieces[1].id;

    const inwardAdminUserRecord = await prisma.user.findUniqueOrThrow({
      where: { username: inwardAdminUser },
      select: { id: true },
    });

    await prisma.$transaction([
      prisma.inwardPiece.update({
        where: { id: pUsedId },
        data: { usedQty: 25 },
      }),
      prisma.stockMovement.create({
        data: {
          inwardId,
          pieceId: pUsedId,
          movementType: 'PRODUCTION_ALLOCATION',
          stockKey: `kg:${fabName.toLowerCase()}`,
          measure: Measure.kg,
          qtyDelta: -25,
          unitRate: 200,
          referenceNo: `PROD-SIM-${suffix}`,
          note: 'Simulated production consumption for E2E test',
          createdById: inwardAdminUserRecord.id,
        },
      }),
    ]);

    // 1) Removal rejected
    const removeRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        fabrics: [{ id: fabId, name: fabName, price: 200 }],
        pieces: [{ id: pUnusedId, fabricId: fabId, type: PieceType.Roll, qty: 40 }],
      })
      .expect(409);
    expect(removeRes.body.code).toBe('PIECE_IN_USE');

    // 2) Reducing qty below usedQty rejected
    const shrinkRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        fabrics: [{ id: fabId, name: fabName, price: 200 }],
        pieces: [
          { id: pUsedId, fabricId: fabId, type: PieceType.Lump, qty: 20 },
          { id: pUnusedId, fabricId: fabId, type: PieceType.Roll, qty: 40 },
        ],
      })
      .expect(409);
    expect(shrinkRes.body.code).toBe('QTY_BELOW_USED');

    // 3) Fabric rename rejected
    const renameRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        fabrics: [{ id: fabId, name: `${fabName} Renamed`, price: 200 }],
      })
      .expect(409);
    expect(renameRes.body.code).toBe('FABRIC_NAME_LOCKED_BY_USAGE');

    // 4) Rate update preserves pUsed historical rate (200) while updating pUnused rate (230)
    const rateRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        fabrics: [{ id: fabId, name: fabName, price: 230 }],
      })
      .expect(200);

    const updatedUsed = rateRes.body.data.pieces.find((p: { id: string }) => p.id === pUsedId);
    const updatedUnused = rateRes.body.data.pieces.find((p: { id: string }) => p.id === pUnusedId);
    expect(updatedUsed.rate).toBe(200);
    expect(updatedUnused.rate).toBe(230);

    // 5) Cancellation rejected
    const cancelRes = await request(app.getHttpServer())
      .post(`/api/v1/inwards/${inwardId}/cancel`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ reason: 'Should fail because used' })
      .expect(409);
    expect(cancelRes.body.code).toBe('STOCK_ALREADY_CONSUMED');
  });

  it('covers inward list/detail/suggestions/packing-slip, FIFO stock detail, and stock movements filtering', async () => {
    const fifoFab = `E2E FIFO ${suffix}`;
    const supplier = `E2E FIFO Supplier ${suffix}`;

    // Create newer date first, older date second to verify FIFO orders by grd ASC, sno ASC
    const resNewer = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-FIFO-2-${suffix}`,
        grd: '2026-12-20',
        supplier,
        transport: `E2E Transport ${suffix}`,
        billUnit: Measure.kg,
        billQty: 50,
        fabrics: [{ id: 'f1', name: fifoFab, price: 190, colour: `Navy-${suffix}` }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 50 }],
      })
      .expect(201);

    const resOlder = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-FIFO-1-${suffix}`,
        grd: '2026-12-10',
        supplier,
        transport: `E2E Transport ${suffix}`,
        billUnit: Measure.kg,
        billQty: 40,
        fabrics: [{ id: 'f1', name: fifoFab, price: 180, colour: `Navy-${suffix}` }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 40 }],
      })
      .expect(201);

    const olderId = resOlder.body.data.id;
    const newerId = resNewer.body.data.id;

    // List with search, pagination, status, dateFrom/dateTo
    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/inwards?search=${encodeURIComponent(supplier)}&status=ACTIVE&dateFrom=2026-12-01&dateTo=2026-12-31&page=1&limit=10`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);
    expect(listRes.body.data.items).toHaveLength(2);
    expect(listRes.body.data.meta.total).toBe(2);

    // Detail
    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/inwards/${olderId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);
    expect(detailRes.body.data.no).toBe(`INW-FIFO-1-${suffix}`);
    expect(detailRes.body.data.summary.enteredQty).toBe(40);

    // Suggestions
    const sugRes = await request(app.getHttpServer())
      .get('/api/v1/inwards/suggestions')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);
    expect(sugRes.body.data.suppliers).toContain(supplier);
    expect(sugRes.body.data.transports).toContain(`E2E Transport ${suffix}`);
    expect(sugRes.body.data.fabricNames).toContain(fifoFab);
    expect(sugRes.body.data.colours).toContain(`Navy-${suffix}`);

    // Packing slip
    const slipRes = await request(app.getHttpServer())
      .get(`/api/v1/inwards/${olderId}/packing-slip`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);
    expect(slipRes.body.data.inward.id).toBe(olderId);
    expect(slipRes.body.data.groups).toHaveLength(1);

    // FIFO stock detail (older grd 2026-12-10 must appear before newer 2026-12-20)
    const stockKey = encodeURIComponent(`kg:${fifoFab.toLowerCase()}`);
    const fifoRes = await request(app.getHttpServer())
      .get(`/api/v1/stock/fabrics/${stockKey}`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(200);
    expect(fifoRes.body.data.pieces).toHaveLength(2);
    expect(fifoRes.body.data.pieces[0].inwardId).toBe(olderId);
    expect(fifoRes.body.data.pieces[1].inwardId).toBe(newerId);

    // Stock movements filtering
    const mvRes = await request(app.getHttpServer())
      .get(`/api/v1/stock/movements?stockKey=${stockKey}&inwardId=${olderId}&movementType=INWARD_RECEIPT&page=1&limit=10`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);
    expect(mvRes.body.data.items).toHaveLength(1);
    expect(mvRes.body.data.items[0].qtyDelta).toBe(40);
  });

  it('enforces database composite FK integrity and ON DELETE RESTRICT on inwards and inward_pieces', async () => {
    const resA = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        no: `INW-FK-A-${suffix}`,
        grd: '2026-12-21',
        supplier: `E2E FK Mill ${suffix}`,
        billUnit: Measure.kg,
        billQty: 10,
        fabrics: [{ id: 'f1', name: `E2E FK Fab ${suffix}`, price: 100 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 10 }],
      })
      .expect(201);

    const resB = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        no: `INW-FK-B-${suffix}`,
        grd: '2026-12-21',
        supplier: `E2E FK Mill ${suffix}`,
        billUnit: Measure.kg,
        billQty: 10,
        fabrics: [{ id: 'f1', name: `E2E FK Fab ${suffix}`, price: 100 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 10 }],
      })
      .expect(201);

    const inwardAId = resA.body.data.id;
    const pieceAId = resA.body.data.pieces[0].id;
    const inwardBId = resB.body.data.id;
    const fabBId = resB.body.data.fabrics[0].id;
    const saUser = await prisma.user.findUniqueOrThrow({
      where: { username: superAdminTokenPayload.username },
      select: { id: true },
    });

    // Cross-inward fabricId in inward_pieces rejected by composite FK
    await expect(
      prisma.$executeRaw`
        INSERT INTO inward_pieces (id, inward_id, fabric_id, sno, type, qty, used_qty, rate, is_active, is_cancelled, created_at, updated_at)
        VALUES (${`cross-pc-${suffix}`}, ${inwardAId}, ${fabBId}, 99, 'Lump', 10, 0, 100, true, false, NOW(), NOW())
      `,
    ).rejects.toThrow();

    // Cross-inward (piece_id, inward_id) in stock_movements rejected by composite FK
    await expect(
      prisma.$executeRaw`
        INSERT INTO stock_movements (id, inward_id, piece_id, movement_type, stock_key, measure, qty_delta, unit_rate, reference_no, created_by_id, created_at)
        VALUES (${`cross-mv-${suffix}`}, ${inwardBId}, ${pieceAId}, 'INWARD_RECEIPT', 'kg:test', 'kg', 10, 100, 'X', ${saUser.id}::uuid, NOW())
      `,
    ).rejects.toThrow();

    // ON DELETE RESTRICT on inward_pieces and inwards
    await expect(
      prisma.$executeRaw`DELETE FROM inward_pieces WHERE id = ${pieceAId}`,
    ).rejects.toThrow();

    await expect(
      prisma.$executeRaw`DELETE FROM inwards WHERE id = ${inwardAId}`,
    ).rejects.toThrow();
  });

  it('blocks ADMIN without INWARD permission (403) on inward read routes and stock ledger/reconcile routes', async () => {
    const anyInward = await prisma.inward.findFirst({
      select: { id: true },
    });
    const targetId = anyInward!.id;

    await request(app.getHttpServer())
      .get('/api/v1/inwards')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/inwards/${targetId}`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/inwards/suggestions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/inwards/${targetId}/packing-slip`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/stock/movements')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/stock/reconcile')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(403);
  });

  it('clears billDate with empty string on PATCH and preserves billDate when omitted', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-BDATE-${suffix}`,
        grd: '2026-12-21',
        supplier: `E2E BillDate Mill ${suffix}`,
        billNo: `BD-${suffix}`,
        billDate: '2026-12-20',
        billUnit: Measure.kg,
        billQty: 25,
        fabrics: [{ id: 'f1', name: `E2E BDate Fab ${suffix}`, price: 150 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 25 }],
      })
      .expect(201);

    const inwardId = createRes.body.data.id;
    expect(createRes.body.data.billDate).toBe('2026-12-20');

    // Omitting billDate preserves existing value
    const omitRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ transport: 'Updated Transport' })
      .expect(200);
    expect(omitRes.body.data.billDate).toBe('2026-12-20');

    // Sending billDate: "" clears it to null
    const clearRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ billDate: '' })
      .expect(200);
    expect(clearRes.body.data.billDate).toBeNull();
  });

  it('rejects unknown or deactivated pieces[].id on PATCH (400 INVALID_PIECE_REFERENCE) and rolls back cleanly', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-UNKPC-${suffix}`,
        grd: '2026-12-21',
        supplier: `E2E Original Supplier ${suffix}`,
        billUnit: Measure.kg,
        billQty: 50,
        fabrics: [{ id: 'f1', name: `E2E UnkPc Fab ${suffix}`, price: 100 }],
        pieces: [
          { fabricId: 'f1', type: PieceType.Lump, qty: 30 },
          { fabricId: 'f1', type: PieceType.Roll, qty: 20 },
        ],
      })
      .expect(201);

    const inwardId = createRes.body.data.id;
    const fabId = createRes.body.data.fabrics[0].id;
    const p1Id = createRes.body.data.pieces[0].id;
    const p2Id = createRes.body.data.pieces[1].id;

    // Soft-deactivate p2 first
    await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        fabrics: [{ id: fabId, name: `E2E UnkPc Fab ${suffix}`, price: 100 }],
        pieces: [{ id: p1Id, fabricId: fabId, type: PieceType.Lump, qty: 30 }],
      })
      .expect(200);

    const mvCountBefore = await prisma.stockMovement.count({ where: { inwardId } });

    // 1) Bogus pieces[].id alongside a supplier rename -> must reject 400 & roll back supplier rename
    const bogusRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        supplier: `Should Rollback ${suffix}`,
        pieces: [
          { id: 'non-existent-piece-id', fabricId: fabId, type: PieceType.Lump, qty: 30 },
        ],
      })
      .expect(400);
    expect(bogusRes.body.code).toBe('INVALID_PIECE_REFERENCE');

    // 2) Deactivated pieces[].id -> must also reject 400 & roll back
    const inactiveRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        supplier: `Should Also Rollback ${suffix}`,
        pieces: [
          { id: p2Id, fabricId: fabId, type: PieceType.Roll, qty: 20 },
        ],
      })
      .expect(400);
    expect(inactiveRes.body.code).toBe('INVALID_PIECE_REFERENCE');

    const inwardAfter = await prisma.inward.findUniqueOrThrow({ where: { id: inwardId } });
    const mvCountAfter = await prisma.stockMovement.count({ where: { inwardId } });
    expect(inwardAfter.supplier).toBe(`E2E Original Supplier ${suffix}`);
    expect(mvCountAfter).toBe(mvCountBefore);
  });

  it('handles concurrent duplicate inward no and concurrent duplicate supplier/billNo safely', async () => {
    const dupNo = `INW-CONC-${suffix}`;
    const payloadSameNo = {
      no: dupNo,
      grd: '2026-12-21',
      supplier: `E2E Conc Mill ${suffix}`,
      billUnit: Measure.kg,
      billQty: 10,
      fabrics: [{ id: 'f1', name: `E2E Conc Fab ${suffix}`, price: 100 }],
      pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 10 }],
    };

    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/inwards')
        .set('Authorization', `Bearer ${inwardAdminToken}`)
        .send(payloadSameNo),
      request(app.getHttpServer())
        .post('/api/v1/inwards')
        .set('Authorization', `Bearer ${inwardAdminToken}`)
        .send(payloadSameNo),
    ]);

    const noStatuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(noStatuses).toEqual([201, 409]);
    const failedNo = r1.status === 409 ? r1 : r2;
    expect(failedNo.body.code).toBe('DUPLICATE_INWARD_NO');

    const concBillSupplier = `E2E Conc Bill Mill ${suffix}`;
    const concBillNo = `CONC-BILL-${suffix}`;
    const [b1, b2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/inwards')
        .set('Authorization', `Bearer ${inwardAdminToken}`)
        .send({
          no: `INW-CB-1-${suffix}`,
          grd: '2026-12-21',
          supplier: concBillSupplier,
          billNo: concBillNo,
          billUnit: Measure.kg,
          billQty: 10,
          fabrics: [{ id: 'f1', name: `E2E Conc Fab ${suffix}`, price: 100 }],
          pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 10 }],
        }),
      request(app.getHttpServer())
        .post('/api/v1/inwards')
        .set('Authorization', `Bearer ${inwardAdminToken}`)
        .send({
          no: `INW-CB-2-${suffix}`,
          grd: '2026-12-21',
          supplier: concBillSupplier,
          billNo: concBillNo,
          billUnit: Measure.kg,
          billQty: 10,
          fabrics: [{ id: 'f1', name: `E2E Conc Fab ${suffix}`, price: 100 }],
          pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 10 }],
        }),
    ]);

    const billStatuses = [b1.status, b2.status].sort((a, b) => a - b);
    expect(billStatuses).toEqual([201, 409]);
    const failedBill = b1.status === 409 ? b1 : b2;
    expect(failedBill.body.code).toBe('DUPLICATE_SUPPLIER_BILL_NO');
  });

  it('allows PRINT_SLIPS-only ADMIN to read packing slip (200) while blocking inward list/create (403)', async () => {
    const printMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'PRINT_SLIPS' },
    });
    const sa = await prisma.user.findUniqueOrThrow({
      where: { username: superAdminTokenPayload.username },
      select: { id: true, passwordHash: true },
    });
    const printAdminUsername = `inw_e2e_print_${suffix}`;
    await prisma.user.create({
      data: {
        username: printAdminUsername,
        fullName: 'E2E Print Slips Admin',
        passwordHash: sa.passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        adminModules: {
          create: { moduleId: printMod.id, grantedById: sa.id },
        },
      },
    });
    const printToken = await loginAs(
      printAdminUsername,
      superAdminTokenPayload.password,
    );

    const anyInward = await prisma.inward.findFirstOrThrow({
      select: { id: true },
    });

    await request(app.getHttpServer())
      .get(`/api/v1/inwards/${anyInward.id}/packing-slip`)
      .set('Authorization', `Bearer ${printToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/inwards')
      .set('Authorization', `Bearer ${printToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${printToken}`)
      .send({})
      .expect(403);
  });

  it('tracks lumpsCount and rollsCount on /stock/fabrics excluding fully consumed pieces', async () => {
    const fabName = `E2E LR Stock ${suffix}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-LR-${suffix}`,
        grd: '2026-12-21',
        supplier: `E2E LR Mill ${suffix}`,
        billUnit: Measure.kg,
        billQty: 150,
        fabrics: [{ id: 'f1', name: fabName, price: 200 }],
        pieces: [
          { fabricId: 'f1', type: PieceType.Lump, qty: 60 },
          { fabricId: 'f1', type: PieceType.Lump, qty: 50 },
          { fabricId: 'f1', type: PieceType.Roll, qty: 40 },
        ],
      })
      .expect(201);

    const inwardId = createRes.body.data.id;
    const fullLumpId = createRes.body.data.pieces[0].id;
    const inwardAdminRecord = await prisma.user.findUniqueOrThrow({
      where: { username: inwardAdminUser },
      select: { id: true },
    });

    // Fully consume first Lump (qty 60 -> avail 0)
    await prisma.$transaction([
      prisma.inwardPiece.update({
        where: { id: fullLumpId },
        data: { usedQty: 60 },
      }),
      prisma.stockMovement.create({
        data: {
          inwardId,
          pieceId: fullLumpId,
          movementType: 'PRODUCTION_ALLOCATION',
          stockKey: `kg:${fabName.toLowerCase()}`,
          measure: Measure.kg,
          qtyDelta: -60,
          unitRate: 200,
          referenceNo: `PROD-LR-${suffix}`,
          createdById: inwardAdminRecord.id,
        },
      }),
    ]);

    const stockRes = await request(app.getHttpServer())
      .get(`/api/v1/stock/fabrics?search=${encodeURIComponent(fabName)}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);

    expect(stockRes.body.data).toHaveLength(1);
    expect(stockRes.body.data[0]).toMatchObject({
      stockKey: `kg:${fabName.toLowerCase()}`,
      piecesCount: 3,
      availablePiecesCount: 2,
      lumpsCount: 1,
      rollsCount: 1,
      availableQty: 90,
    });
  });

  it('handles LOT clearing (null and empty string), preservation when omitted, and rejects invalid LOT with 400', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-LOT-${suffix}`,
        grd: '2026-12-21',
        supplier: `E2E LOT Mill ${suffix}`,
        lot: 6,
        billUnit: Measure.kg,
        billQty: 30,
        fabrics: [{ id: 'f1', name: `E2E LOT Fab ${suffix}`, price: 150 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 30 }],
      })
      .expect(201);

    const inwardId = createRes.body.data.id;
    expect(createRes.body.data.lot).toBe(6);

    // Omitting lot preserves 6
    const omitRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ transport: 'Fast Cargo' })
      .expect(200);
    expect(omitRes.body.data.lot).toBe(6);

    // lot: "" clears to null
    const emptyRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ lot: '' })
      .expect(200);
    expect(emptyRes.body.data.lot).toBeNull();

    // Update to positive int 8
    const setRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ lot: 8 })
      .expect(200);
    expect(setRes.body.data.lot).toBe(8);

    // lot: null clears to null
    const nullRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ lot: null })
      .expect(200);
    expect(nullRes.body.data.lot).toBeNull();

    // Invalid lot values rejected with 400
    for (const invalidLot of [0, -2, 1.5, 'abc']) {
      await request(app.getHttpServer())
        .patch(`/api/v1/inwards/${inwardId}`)
        .set('Authorization', `Bearer ${inwardAdminToken}`)
        .send({ lot: invalidLot })
        .expect(400);
    }
  });

  it('returns enhanced packing slip with flat sno-ordered pieces[], fabric specs, and Lump/Roll counts', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-SLIP-${suffix}`,
        grd: '2026-12-21',
        supplier: `E2E Slip Mill ${suffix}`,
        billUnit: Measure.kg,
        billQty: 120,
        fabrics: [
          { id: 'f1', name: `E2E Slip Fab1 ${suffix}`, price: 200, colour: 'Navy', gsm: '180', width: '60"' },
          { id: 'f2', name: `E2E Slip Fab2 ${suffix}`, price: 240, colour: 'Red', gsm: '200', width: '58"' },
        ],
        pieces: [
          { fabricId: 'f1', type: PieceType.Lump, qty: 40, parcelNo: 'P1' },
          { fabricId: 'f2', type: PieceType.Roll, qty: 50, parcelNo: 'P2' },
          { fabricId: 'f1', type: PieceType.Roll, qty: 30, parcelNo: 'P3' },
        ],
      })
      .expect(201);

    const inwardId = createRes.body.data.id;
    const slipRes = await request(app.getHttpServer())
      .get(`/api/v1/inwards/${inwardId}/packing-slip`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);

    const slip = slipRes.body.data;
    expect(slip.inward.id).toBe(inwardId);
    expect(slip.summary).toMatchObject({
      enteredQty: 120,
      piecesCount: 3,
      lumpsCount: 1,
      rollsCount: 2,
    });
    expect(slip.groups).toHaveLength(2);
    expect(slip.groups[0]).toMatchObject({ lumpsCount: 1, rollsCount: 1, piecesCount: 2, totalQty: 70 });
    expect(slip.groups[1]).toMatchObject({ lumpsCount: 0, rollsCount: 1, piecesCount: 1, totalQty: 50 });

    expect(slip.pieces).toHaveLength(3);
    expect(slip.pieces.map((p: { sno: number }) => p.sno)).toEqual([1, 2, 3]);
    expect(slip.pieces[0]).toMatchObject({
      sno: 1,
      fabricName: `E2E Slip Fab1 ${suffix}`,
      colour: 'Navy',
      gsm: '180',
      width: '60"',
      type: 'Lump',
      qty: 40,
    });
    expect(slip.pieces[1]).toMatchObject({
      sno: 2,
      fabricName: `E2E Slip Fab2 ${suffix}`,
      colour: 'Red',
      type: 'Roll',
      qty: 50,
    });
  });

  it('supports mixed KG and MTR inward with Option 1 reconciliation, PIECE_UNIT_IMMUTABLE, and pieceType FIFO filter', async () => {
    const fabA = `E2E MixA ${suffix}`;
    const fabB = `E2E MixB ${suffix}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-MIX-${suffix}`,
        grd: '2026-12-28',
        supplier: `E2E Mix Mill ${suffix}`,
        billAmount: 70500,
        billUnit: Measure.kg,
        billQty: 120,
        fabrics: [
          { id: 'fa', name: fabA, price: 250 },
          { id: 'fb', name: fabB, price: 90 },
        ],
        pieces: [
          { fabricId: 'fa', code: `L1-${suffix}`, type: PieceType.Lump, unit: Measure.kg, qty: 120 },
          { fabricId: 'fb', code: `R1-${suffix}`, type: PieceType.Roll, unit: Measure.m, qty: 450 },
        ],
      })
      .expect(201);

    const inwardId = createRes.body.data.id;
    const fabAId = createRes.body.data.fabrics[0].id;
    const pcAId = createRes.body.data.pieces[0].id;

    expect(createRes.body.data.summary).toMatchObject({
      totalKg: 120,
      totalM: 450,
      enteredQty: 120,
      reconciledUnit: Measure.kg,
      qtyDiff: 0,
      enteredValue: 70500,
    });

    // Existing piece unit cannot be changed
    const unitChangeRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        pieces: [{ id: pcAId, fabricId: fabAId, type: PieceType.Lump, unit: Measure.m, qty: 120 }],
      })
      .expect(409);
    expect(unitChangeRes.body.code).toBe('PIECE_UNIT_IMMUTABLE');

    // Stock summaries keep KG and MTR separated
    const stockRes = await request(app.getHttpServer())
      .get(`/api/v1/stock/fabrics?search=${encodeURIComponent(`E2E Mix`)}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);
    const rowA = stockRes.body.data.find((r: { stockKey: string }) => r.stockKey === `kg:${fabA.toLowerCase()}`);
    const rowB = stockRes.body.data.find((r: { stockKey: string }) => r.stockKey === `m:${fabB.toLowerCase()}`);
    expect(rowA).toMatchObject({ measure: Measure.kg, availableQty: 120, avgRate: 250, lumpsCount: 1, rollsCount: 0 });
    expect(rowB).toMatchObject({ measure: Measure.m, availableQty: 450, avgRate: 90, lumpsCount: 0, rollsCount: 1 });

    // pieceType FIFO filter
    const fifoLump = await request(app.getHttpServer())
      .get(`/api/v1/stock/fabrics/${encodeURIComponent(`kg:${fabA.toLowerCase()}`)}?pieceType=Lump`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(200);
    expect(fifoLump.body.data.pieces).toHaveLength(1);
    expect(fifoLump.body.data.pieces[0].unit).toBe(Measure.kg);

    // Reconciliation consistent across mixed units
    const recRes = await request(app.getHttpServer())
      .get('/api/v1/stock/reconcile')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);
    expect(recRes.body.data.isConsistent).toBe(true);
  });

  it('handles MediaModule uploads (PNG upload, auth GET, spoofed MIME 400, >5MB 413, MEDIA_IN_USE 409, and delete)', async () => {
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

    // 1) Valid upload
    const upRes = await request(app.getHttpServer())
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .attach('file', validPng, { filename: 'swatch.png', contentType: 'image/png' })
      .expect(201);
    const mediaId = upRes.body.data.id;
    const mediaUrl = upRes.body.data.url;
    expect(mediaUrl).toBe(`/api/v1/uploads/${mediaId}`);

    // 2) Authenticated GET returns 200; unauthenticated returns 401
    await request(app.getHttpServer())
      .get(mediaUrl)
      .set('Authorization', `Bearer ${empToken}`)
      .expect(200);
    await request(app.getHttpServer()).get(mediaUrl).expect(401);

    // 3) Spoofed MIME rejected with 400 UNSUPPORTED_FILE_TYPE
    const badMimeRes = await request(app.getHttpServer())
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .attach('file', Buffer.from('MZ-fake-executable'), { filename: 'bad.png', contentType: 'image/png' })
      .expect(400);
    expect(badMimeRes.body.code).toBe('UNSUPPORTED_FILE_TYPE');

    // 4) >5 MB rejected with 413 FILE_TOO_LARGE
    const hugeBuf = Buffer.alloc(5 * 1024 * 1024 + 100);
    validPng.copy(hugeBuf);
    const tooLargeRes = await request(app.getHttpServer())
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .attach('file', hugeBuf, { filename: 'huge.png', contentType: 'image/png' })
      .expect(413);
    expect(tooLargeRes.body.code).toBe('FILE_TOO_LARGE');

    // 5) Link upload to an InwardFabric -> DELETE returns 409 MEDIA_IN_USE
    await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-MED-${suffix}`,
        grd: '2026-12-28',
        supplier: `E2E Med Mill ${suffix}`,
        billUnit: Measure.kg,
        billQty: 20,
        fabrics: [{ id: 'f1', name: `E2E Med Fab ${suffix}`, price: 150, imageUrl: mediaUrl, mediaAssetId: mediaId }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 20 }],
      })
      .expect(201);

    const delInUse = await request(app.getHttpServer())
      .delete(`/api/v1/uploads/${mediaId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(409);
    expect(delInUse.body.code).toBe('MEDIA_IN_USE');

    // 6) Unreferenced upload can be deleted cleanly
    const up2 = await request(app.getHttpServer())
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .attach('file', validPng, { filename: 'temp.png', contentType: 'image/png' })
      .expect(201);

    // Non-uploader EMPLOYEE and non-uploader ADMIN receive 403 on DELETE
    await request(app.getHttpServer())
      .delete(`/api/v1/uploads/${up2.body.data.id}`)
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .delete(`/api/v1/uploads/${up2.body.data.id}`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(403);

    // Uploader ADMIN can delete
    await request(app.getHttpServer())
      .delete(`/api/v1/uploads/${up2.body.data.id}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);

    // 7) >6 MB upload hits Multer limit and still returns 413 FILE_TOO_LARGE
    const over6MbBuf = Buffer.alloc(6 * 1024 * 1024 + 512);
    validPng.copy(over6MbBuf);
    const over6MbRes = await request(app.getHttpServer())
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .attach('file', over6MbBuf, { filename: 'over6mb.png', contentType: 'image/png' })
      .expect(413);
    expect(over6MbRes.body.code).toBe('FILE_TOO_LARGE');

    // 8) Invalid mediaAssetId on inward creation returns 400 INVALID_MEDIA_ASSET
    const badMediaRef = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-BADMED-${suffix}`,
        grd: '2026-12-28',
        supplier: `E2E BadMed Mill ${suffix}`,
        billUnit: Measure.kg,
        billQty: 10,
        fabrics: [{ id: 'f1', name: `E2E BadMed Fab ${suffix}`, price: 100, mediaAssetId: 'nonexistent-media-id' }],
        pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 10 }],
      })
      .expect(400);
    expect(badMediaRef.body.code).toBe('INVALID_MEDIA_ASSET');
  });

  it('supports mixed-unit PATCH piece addition, separate used/available summaries, and mixed-unit cancellation', async () => {
    const fabKg = `E2E MixPatchA ${suffix}`;
    const fabM = `E2E MixPatchB ${suffix}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        no: `INW-MIXP-${suffix}`,
        grd: '2026-12-28',
        supplier: `E2E MixPatch Mill ${suffix}`,
        billUnit: Measure.kg,
        billQty: 50,
        fabrics: [
          { id: 'fa', name: fabKg, price: 200 },
          { id: 'fb', name: fabM, price: 100 },
        ],
        pieces: [
          { fabricId: 'fa', type: PieceType.Lump, unit: Measure.kg, qty: 50 },
        ],
      })
      .expect(201);

    const inwardId = createRes.body.data.id;
    const fabAId = createRes.body.data.fabrics[0].id;
    const fabBId = createRes.body.data.fabrics[1].id;
    const pcAId = createRes.body.data.pieces[0].id;

    // PATCH adds an MTR piece to a KG-billUnit inward
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwardId}`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        fabrics: [
          { id: fabAId, name: fabKg, price: 200 },
          { id: fabBId, name: fabM, price: 100 },
        ],
        pieces: [
          { id: pcAId, fabricId: fabAId, type: PieceType.Lump, qty: 50 },
          { fabricId: fabBId, type: PieceType.Roll, unit: Measure.m, qty: 120 },
        ],
      })
      .expect(200);

    expect(patchRes.body.data.summary).toMatchObject({
      totalKg: 50,
      totalM: 120,
      usedKg: 0,
      usedM: 0,
      availableKg: 50,
      availableM: 120,
      usedQty: 0,
      availableQty: 50,
      reconciledUnit: Measure.kg,
    });

    // Cancel mixed-unit inward and verify separate KG and MTR reversal movements + reconciliation
    await request(app.getHttpServer())
      .post(`/api/v1/inwards/${inwardId}/cancel`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({ reason: 'Mixed-unit test cancellation' })
      .expect(201);

    const mvsRes = await request(app.getHttpServer())
      .get(`/api/v1/stock/movements?inwardId=${inwardId}&movementType=INWARD_CANCELLATION`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);

    expect(mvsRes.body.data.items).toHaveLength(2);
    const kgCancel = mvsRes.body.data.items.find((m: { measure: Measure }) => m.measure === Measure.kg);
    const mCancel = mvsRes.body.data.items.find((m: { measure: Measure }) => m.measure === Measure.m);
    expect(kgCancel).toMatchObject({ qtyDelta: -50, stockKey: `kg:${fabKg.toLowerCase()}` });
    expect(mCancel).toMatchObject({ qtyDelta: -120, stockKey: `m:${fabM.toLowerCase()}` });

    const recRes = await request(app.getHttpServer())
      .get('/api/v1/stock/reconcile')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(200);
    expect(recRes.body.data.isConsistent).toBe(true);
  });
});
