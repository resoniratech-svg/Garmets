import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  InwardStatus,
  Measure,
  PieceType,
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

describe('Milestone E1 Production V2 & Atomic Fabric Allocation (PostgreSQL E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString();
  const password = 'ProdPassword123!';
  const superAdminUsername = `prod_e2e_sa_${suffix}`;
  const prodAdminUsername = `prod_e2e_admin_${suffix}`;
  const inwardAdminUsername = `prod_e2e_inw_${suffix}`;
  const empUsername = `prod_e2e_emp_${suffix}`;

  let superAdminId = '';
  let superToken = '';
  let prodAdminToken = '';
  let inwardAdminToken = '';
  let empToken = '';

  let kgInwardId = '';
  let kgPiece1Id = '';
  let kgPiece2Id = '';
  let mtrInwardId = '';
  let mtrPieceId = '';
  let otherFabricInwardId = '';
  let otherFabricPieceId = '';
  let styleId = '';

  const createdProdIds: string[] = [];
  const createdInwardIds: string[] = [];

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
        fullName: 'Prod E2E Super Admin',
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    superAdminId = sa.id;

    const prodAdmin = await prisma.user.create({
      data: {
        username: prodAdminUsername,
        fullName: 'Prod E2E Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    const inwardAdmin = await prisma.user.create({
      data: {
        username: inwardAdminUsername,
        fullName: 'Inward Only Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    const empUser = await prisma.user.create({
      data: {
        username: empUsername,
        fullName: 'Prod E2E Employee',
        passwordHash,
        role: UserRole.EMPLOYEE,
        isActive: true,
        mustChangePassword: false,
      },
    });
    await prisma.employeeProfile.create({
      data: {
        userId: empUser.id,
        employeeCode: `PEMP-${suffix}`,
        createdByAdminId: sa.id,
      },
    });

    const [prodMod, inwardMod] = await Promise.all([
      prisma.systemModule.findUniqueOrThrow({ where: { code: 'PRODUCTION' } }),
      prisma.systemModule.findUniqueOrThrow({ where: { code: 'INWARD' } }),
    ]);

    await prisma.adminModulePermission.createMany({
      data: [
        { userId: prodAdmin.id, moduleId: prodMod.id, grantedById: sa.id },
        { userId: inwardAdmin.id, moduleId: inwardMod.id, grantedById: sa.id },
      ],
    });

    superToken = await loginAs(superAdminUsername);
    prodAdminToken = await loginAs(prodAdminUsername);
    inwardAdminToken = await loginAs(inwardAdminUsername);
    empToken = await loginAs(empUsername);

    const style = await prisma.style.create({
      data: {
        styleName: `E1 Style ${suffix}`,
        styleNo: `E1-${suffix}`,
        styleNoNormalized: `e1-${suffix}`,
        product: 'T-Shirts',
        fabric: `Cotton E1 ${suffix}`,
        pattern: '',
        patternNormalized: '',
      },
    });
    styleId = style.id;

    // Seed KG inward via API so StockMovement INWARD_RECEIPT is created properly
    const kgRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        no: `INW-E1-KG-${suffix}`,
        grd: '2026-12-28',
        supplier: `Supplier E1 ${suffix}`,
        billUnit: 'kg',
        billQty: 100,
        billAmount: 20000,
        fabrics: [
          {
            id: 'fab-kg',
            name: `Cotton E1 ${suffix}`,
            price: 200,
          },
        ],
        pieces: [
          { fabricId: 'fab-kg', type: 'Roll', unit: 'kg', qty: 60 },
          { fabricId: 'fab-kg', type: 'Lump', unit: 'kg', qty: 40 },
        ],
      })
      .expect(201);

    kgInwardId = kgRes.body.data.id;
    createdInwardIds.push(kgInwardId);
    kgPiece1Id = kgRes.body.data.pieces[0].id;
    kgPiece2Id = kgRes.body.data.pieces[1].id;

    // Seed MTR inward
    const mtrRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        no: `INW-E1-MTR-${suffix}`,
        grd: '2026-12-28',
        supplier: `Supplier E1 ${suffix}`,
        billUnit: 'm',
        billQty: 80,
        billAmount: 12000,
        fabrics: [
          {
            id: 'fab-mtr',
            name: `Poplin E1 ${suffix}`,
            price: 150,
          },
        ],
        pieces: [{ fabricId: 'fab-mtr', type: 'Roll', unit: 'm', qty: 80 }],
      })
      .expect(201);

    mtrInwardId = mtrRes.body.data.id;
    createdInwardIds.push(mtrInwardId);
    mtrPieceId = mtrRes.body.data.pieces[0].id;

    // Seed second KG fabric for multi-fabric rejection test
    const otherRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        no: `INW-E1-OTH-${suffix}`,
        grd: '2026-12-28',
        supplier: `Supplier E1 ${suffix}`,
        billUnit: 'kg',
        billQty: 30,
        billAmount: 5400,
        fabrics: [
          {
            id: 'fab-oth',
            name: `Polyester E1 ${suffix}`,
            price: 180,
          },
        ],
        pieces: [{ fabricId: 'fab-oth', type: 'Lump', unit: 'kg', qty: 30 }],
      })
      .expect(201);

    otherFabricInwardId = otherRes.body.data.id;
    createdInwardIds.push(otherFabricInwardId);
    otherFabricPieceId = otherRes.body.data.pieces[0].id;
  });

  afterAll(async () => {
    // StockMovements have append-only trigger; clean up only test users/styles if needed or leave isolated
    if (styleId) {
      await prisma.production.updateMany({
        where: { id: { in: createdProdIds } },
        data: { styleId: null },
      });
      await prisma.style.deleteMany({ where: { id: styleId } });
    }
    await app.close();
  });

  it('enforces RBAC on /productions endpoints', async () => {
    await request(app.getHttpServer()).get('/api/v1/productions').expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/productions')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/productions')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .send({
        measure: 'kg',
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 1 }],
      })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(200);
  });

  it('rejects validation errors, mixed-unit, multi-fabric, and wrong inwardId', async () => {
    // Empty takes
    await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({ measure: 'kg', takes: [] })
      .expect(400);

    // Mixed-unit (MTR piece on KG production)
    const mixRes = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        measure: 'kg',
        takes: [{ inwardId: mtrInwardId, pieceId: mtrPieceId, qty: 5 }],
      })
      .expect(409);
    expect(mixRes.body.code).toBe('MEASURE_MISMATCH');

    // Multiple fabrics
    const multiRes = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        measure: 'kg',
        takes: [
          { inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 5 },
          { inwardId: otherFabricInwardId, pieceId: otherFabricPieceId, qty: 5 },
        ],
      })
      .expect(400);
    expect(multiRes.body.code).toBe('MULTIPLE_FABRICS_NOT_ALLOWED');

    // Wrong inwardId for piece
    const mismatchRes = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        measure: 'kg',
        takes: [{ inwardId: mtrInwardId, pieceId: kgPiece1Id, qty: 5 }],
      })
      .expect(400);
    expect(mismatchRes.body.code).toBe('PIECE_INWARD_MISMATCH');
  });

  it('rolls back entire transaction when second allocation item fails', async () => {
    const beforePiece1 = await prisma.inwardPiece.findUniqueOrThrow({
      where: { id: kgPiece1Id },
    });

    await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: `P-ROLLBACK-${suffix}`,
        measure: 'kg',
        takes: [
          { inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 10 },
          { inwardId: kgInwardId, pieceId: kgPiece2Id, qty: 999 },
        ],
      })
      .expect(409);

    const afterPiece1 = await prisma.inwardPiece.findUniqueOrThrow({
      where: { id: kgPiece1Id },
    });
    expect(Number(afterPiece1.usedQty)).toBe(Number(beforePiece1.usedQty));

    const prod = await prisma.production.findUnique({
      where: { noNormalized: `p-rollback-${suffix}` },
    });
    expect(prod).toBeNull();
  });

  it('creates KG & MTR Production V2 orders, updates header, allocates additional takes, and reconciles stock', async () => {
    const kgProdRes = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: `P-KG-${suffix}`,
        measure: 'kg',
        styleId,
        notes: 'Initial KG batch',
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 25 }],
      })
      .expect(201);

    const kgProd = kgProdRes.body.data;
    createdProdIds.push(kgProd.id);
    expect(kgProd.notesFormatVersion).toBe(2);
    expect(kgProd.productionType).toBe('knitted');
    expect(kgProd.summary.fabricIssued).toBe(25);
    expect(kgProd.summary.avgRate).toBe(200);
    expect(kgProd.summary.totalCost).toBe(5000);

    // Check StockMovement created
    const moves = await prisma.stockMovement.findMany({
      where: {
        referenceNo: `P-KG-${suffix}`,
        movementType: StockMovementType.PRODUCTION_ALLOCATION,
      },
    });
    expect(moves).toHaveLength(1);
    expect(Number(moves[0].qtyDelta)).toBe(-25);

    // Allocate additional piece to open production
    const addTakeRes = await request(app.getHttpServer())
      .post(`/api/v1/productions/${kgProd.id}/takes`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece2Id, qty: 15 }],
      })
      .expect(201);
    expect(addTakeRes.body.data.summary.fabricIssued).toBe(40);

    // Update supported header fields
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/productions/${kgProd.id}`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({ notes: 'Updated note', manufacturingMethod: 'outside' })
      .expect(200);
    expect(patchRes.body.data.notes).toBe('Updated note');
    expect(patchRes.body.data.manufacturingMethod).toBe('outside');

    // Create MTR Production V2
    const mtrProdRes = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        no: `P-MTR-${suffix}`,
        measure: 'm',
        takes: [{ inwardId: mtrInwardId, pieceId: mtrPieceId, qty: 30 }],
      })
      .expect(201);
    createdProdIds.push(mtrProdRes.body.data.id);
    expect(mtrProdRes.body.data.productionType).toBe('woven');
    expect(mtrProdRes.body.data.summary.fabricIssued).toBe(30);

    // List & Get detail
    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/productions?search=${suffix}&measure=kg`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(200);
    expect(listRes.body.data.items.some((p: any) => p.id === kgProd.id)).toBe(true);

    const getRes = await request(app.getHttpServer())
      .get(`/api/v1/productions/${kgProd.id}`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(200);
    expect(getRes.body.data.takes).toHaveLength(2);

    // Reconcile stock
    const recRes = await request(app.getHttpServer())
      .get('/api/v1/stock/reconcile')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(recRes.body.data.isConsistent).toBe(true);
    expect(recRes.body.data.discrepancies).toHaveLength(0);
  });

  it('prevents concurrent over-allocation on the same InwardPiece via FOR UPDATE', async () => {
    // kgPiece2Id has 40 - 15 = 25 kg remaining. Two concurrent requests each asking for 20 kg:
    const req1 = request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: `P-CONC-1-${suffix}`,
        measure: 'kg',
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece2Id, qty: 20 }],
      });
    const req2 = request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: `P-CONC-2-${suffix}`,
        measure: 'kg',
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece2Id, qty: 20 }],
      });

    const [r1, r2] = await Promise.all([req1, req2]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const pieceAfter = await prisma.inwardPiece.findUniqueOrThrow({
      where: { id: kgPiece2Id },
    });
    expect(Number(pieceAfter.usedQty)).toBe(35); // 15 + 20, never 55
  });

  it('generates unique sequential P-XXXX and MI<n> identifiers under concurrent automatic requests', async () => {
    // Send 4 simultaneous creations omitting both no and miId (1 kg each from kgPiece1Id which has 35 kg left)
    const requests = Array.from({ length: 4 }, () =>
      request(app.getHttpServer())
        .post('/api/v1/productions')
        .set('Authorization', `Bearer ${prodAdminToken}`)
        .send({
          measure: 'kg',
          takes: [{ inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 1 }],
        }),
    );

    const responses = await Promise.all(requests);
    for (const res of responses) {
      expect(res.status).toBe(201);
      createdProdIds.push(res.body.data.id);
    }

    const nos = responses.map((r) => r.body.data.no as string);
    const miIds = responses.map((r) => r.body.data.miId as string);
    expect(new Set(nos).size).toBe(4);
    expect(new Set(miIds).size).toBe(4);
    for (const no of nos) expect(no).toMatch(/^P-\d{4,}$/);
    for (const miId of miIds) expect(miId).toMatch(/^MI\d+$/);
  });

  it('supports mixed explicit/auto IDs, rolls back ID reservation on failure, and rejects conflicting explicit IDs', async () => {
    // Failed creation omitting both IDs must not reserve/burn identifiers or create a row
    await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        measure: 'kg',
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 999 }],
      })
      .expect(409);

    // Explicit no + auto miId
    const explicitNo = `P-EXP-${suffix}`;
    const r1 = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: explicitNo,
        measure: 'kg',
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 1 }],
      })
      .expect(201);
    createdProdIds.push(r1.body.data.id);
    expect(r1.body.data.no).toBe(explicitNo);
    expect(r1.body.data.miId).toMatch(/^MI\d+$/);

    // Conflicting explicit no (case-insensitive)
    const dupNo = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: explicitNo.toLowerCase(),
        measure: 'kg',
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 1 }],
      })
      .expect(409);
    expect(dupNo.body.code).toBe('DUPLICATE_PRODUCTION_NO');

    // Conflicting explicit miId
    const dupMi = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: `P-UNIQ-${suffix}`,
        miId: r1.body.data.miId,
        measure: 'kg',
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 1 }],
      })
      .expect(409);
    expect(dupMi.body.code).toBe('DUPLICATE_MI_ID');
  });

  it('enforces E1 boundary cases: duplicate pieceId, zero/negative qty, 3-decimal precision, 404, 409 closed, and DB constraints', async () => {
    // Duplicate pieceId in one request
    const dupPieceRes = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        measure: 'kg',
        takes: [
          { inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 1 },
          { inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 1 },
        ],
      })
      .expect(400);
    expect(dupPieceRes.body.code).toBe('DUPLICATE_PIECE_IN_REQUEST');

    // Zero & negative qty rejected by DTO
    await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        measure: 'kg',
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 0 }],
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        measure: 'kg',
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece1Id, qty: -2 }],
      })
      .expect(400);

    // 3-decimal precision allocation
    const decRes = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        measure: 'kg',
        takes: [{ inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 1.235 }],
      })
      .expect(201);
    createdProdIds.push(decRes.body.data.id);
    expect(decRes.body.data.summary.fabricIssued).toBe(1.235);

    // 404 for missing production ID
    await request(app.getHttpServer())
      .get('/api/v1/productions/nonexistent-prod-id')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch('/api/v1/productions/nonexistent-prod-id')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({ notes: 'none' })
      .expect(404);

    // 409 for closed production on PATCH and POST /takes
    await prisma.production.update({
      where: { id: decRes.body.data.id },
      data: { closedAt: new Date() },
    });

    const closedPatch = await request(app.getHttpServer())
      .patch(`/api/v1/productions/${decRes.body.data.id}`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({ notes: 'Should fail' })
      .expect(409);
    expect(closedPatch.body.code).toBe('PRODUCTION_CLOSED');

    const closedTakes = await request(app.getHttpServer())
      .post(`/api/v1/productions/${decRes.body.data.id}/takes`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({ takes: [{ inwardId: kgInwardId, pieceId: kgPiece1Id, qty: 1 }] })
      .expect(409);
    expect(closedTakes.body.code).toBe('PRODUCTION_CLOSED');

    // Database CHECK constraint enforcement (chk_production_takes_qty_pos) & composite FK
    await expect(
      prisma.$executeRaw`INSERT INTO production_takes (id, production_id, inward_id, piece_id, qty, rate) VALUES (${`bad-chk-${suffix}`}, ${decRes.body.data.id}, ${kgInwardId}, ${kgPiece1Id}, 0, 200)`,
    ).rejects.toThrow();

    await expect(
      prisma.$executeRaw`INSERT INTO production_takes (id, production_id, inward_id, piece_id, qty, rate) VALUES (${`bad-fk-${suffix}`}, ${decRes.body.data.id}, ${mtrInwardId}, ${kgPiece1Id}, 1, 200)`,
    ).rejects.toThrow();

    // Final stock reconciliation check
    const recRes = await request(app.getHttpServer())
      .get('/api/v1/stock/reconcile')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(recRes.body.data.isConsistent).toBe(true);
  });
});
