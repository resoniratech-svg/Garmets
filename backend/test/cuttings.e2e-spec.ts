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

describe('Milestone E2 Production Cuttings, Lay Marking, Form & Notes (PostgreSQL E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString();
  const password = 'CutPassword123!';
  const saUsername = `cut_e2e_sa_${suffix}`;
  const prodAdminUsername = `cut_e2e_pa_${suffix}`;
  const inwardAdminUsername = `cut_e2e_ia_${suffix}`;
  const cuttingEmpUsername = `cut_e2e_ce_${suffix}`;
  const stitchEmpUsername = `cut_e2e_se_${suffix}`;

  let saToken = '';
  let prodAdminToken = '';
  let inwardAdminToken = '';
  let cuttingEmpToken = '';
  let stitchEmpToken = '';

  let inwardId = '';
  let pieceId = '';
  let styleId = '';
  let nonCuttingSectionPersonId = '';
  let productionId = '';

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
        fullName: 'Cut E2E SA',
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    const prodAdmin = await prisma.user.create({
      data: {
        username: prodAdminUsername,
        fullName: 'Cut E2E Prod Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    const inwardAdmin = await prisma.user.create({
      data: {
        username: inwardAdminUsername,
        fullName: 'Cut E2E Inward Admin',
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    const cutEmpUser = await prisma.user.create({
      data: {
        username: cuttingEmpUsername,
        fullName: 'Cut E2E Cutting Emp',
        passwordHash,
        role: UserRole.EMPLOYEE,
        isActive: true,
        mustChangePassword: false,
      },
    });
    const stitchEmpUser = await prisma.user.create({
      data: {
        username: stitchEmpUsername,
        fullName: 'Cut E2E Stitch Emp',
        passwordHash,
        role: UserRole.EMPLOYEE,
        isActive: true,
        mustChangePassword: false,
      },
    });

    const [prodMod, inwardMod, cutStage, stitchStage] = await Promise.all([
      prisma.systemModule.findUniqueOrThrow({ where: { code: 'PRODUCTION' } }),
      prisma.systemModule.findUniqueOrThrow({ where: { code: 'INWARD' } }),
      prisma.manufacturingStage.findUniqueOrThrow({ where: { code: 'CUTTING' } }),
      prisma.manufacturingStage.findUniqueOrThrow({ where: { code: 'STITCHING' } }),
    ]);

    await prisma.adminModulePermission.createMany({
      data: [
        { userId: prodAdmin.id, moduleId: prodMod.id, grantedById: sa.id },
        { userId: inwardAdmin.id, moduleId: inwardMod.id, grantedById: sa.id },
      ],
    });

    const cutEmpProf = await prisma.employeeProfile.create({
      data: { userId: cutEmpUser.id, employeeCode: `CE-${suffix}`, createdByAdminId: sa.id },
    });
    const stitchEmpProf = await prisma.employeeProfile.create({
      data: { userId: stitchEmpUser.id, employeeCode: `SE-${suffix}`, createdByAdminId: sa.id },
    });
    await prisma.employeeStageAssignment.createMany({
      data: [
        { employeeProfileId: cutEmpProf.id, stageId: cutStage.id, assignedById: sa.id },
        { employeeProfileId: stitchEmpProf.id, stageId: stitchStage.id, assignedById: sa.id },
      ],
    });

    saToken = await loginAs(saUsername);
    prodAdminToken = await loginAs(prodAdminUsername);
    inwardAdminToken = await loginAs(inwardAdminUsername);
    cuttingEmpToken = await loginAs(cuttingEmpUsername);
    stitchEmpToken = await loginAs(stitchEmpUsername);

    const style = await prisma.style.create({
      data: {
        styleName: `E2 Style ${suffix}`,
        styleNo: `E2-${suffix}`,
        styleNoNormalized: `e2-${suffix}`,
        product: 'Shirts',
        fabric: `Cotton E2 ${suffix}`,
        pattern: '',
        patternNormalized: '',
      },
    });
    styleId = style.id;

    // Person intentionally has only ['stitching'] to verify confirmed rule #7 (any active person allowed)
    const person = await prisma.productionPerson.create({
      data: {
        name: `Cutter Any ${suffix}`,
        nameNormalized: `cutter any ${suffix}`,
        type: ProductionPersonType.inhouse,
        sections: ['stitching'],
        active: true,
      },
    });
    nonCuttingSectionPersonId = person.id;

    const inwRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        no: `INW-E2-${suffix}`,
        grd: '2026-12-28',
        supplier: `Mill E2 ${suffix}`,
        billUnit: 'kg',
        billQty: 120,
        billAmount: 24000,
        fabrics: [{ id: 'f1', name: `Cotton E2 ${suffix}`, price: 200 }],
        pieces: [{ fabricId: 'f1', type: 'Roll', unit: 'kg', qty: 120 }],
      })
      .expect(201);

    inwardId = inwRes.body.data.id;
    pieceId = inwRes.body.data.pieces[0].id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('rolls back entire transaction if initial C1 cutting validation fails during POST /productions', async () => {
    const beforePiece = await prisma.inwardPiece.findUniqueOrThrow({ where: { id: pieceId } });

    await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: `P-E2-RB-${suffix}`,
        measure: 'kg',
        takes: [{ inwardId, pieceId, qty: 20 }],
        cuttings: [
          {
            colour: 'Black',
            styleId,
            sizeGrid: [
              { size: 'M', value: 2 },
              { size: 'm', value: 1 }, // duplicate size -> 400
            ],
            layMarkingAvg: 2.5,
            personId: nonCuttingSectionPersonId,
          },
        ],
      })
      .expect(400);

    const afterPiece = await prisma.inwardPiece.findUniqueOrThrow({ where: { id: pieceId } });
    expect(Number(afterPiece.usedQty)).toBe(Number(beforePiece.usedQty));
    const p = await prisma.production.findUnique({ where: { noNormalized: `p-e2-rb-${suffix}` } });
    expect(p).toBeNull();
  });

  it('executes full C1..C3 lifecycle, lay marking, form, notes, summary, and RBAC', async () => {
    // 1. Two-step creation with initial C1 (multi-size + sizeGroups)
    const prodRes = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        no: `P-E2-${suffix}`,
        measure: 'kg',
        styleId,
        takes: [{ inwardId, pieceId, qty: 100 }],
        cuttings: [
          {
            colour: 'Black',
            styleId,
            sizeGrid: [
              { size: '28', value: 1 },
              { size: 'M', value: 2 },
              { size: 'L', value: 2 },
            ],
            sizeGroups: [
              { name: 'Boys', sizes: ['28'] },
              { name: 'Men', sizes: ['M', 'L'] },
            ],
            layMarkingAvg: 2.5,
            fabricToUse: 60,
            personId: nonCuttingSectionPersonId,
          },
        ],
      })
      .expect(201);

    productionId = prodRes.body.data.id;

    // 2. Add C2 & C3, delete C3 while notSent
    const c2Res = await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        colour: 'Navy',
        styleId,
        sizeGrid: [{ size: 'XL', value: 3 }],
        layMarkingAvg: 1.8,
        fabricToUse: 40,
        personId: nonCuttingSectionPersonId,
      })
      .expect(201);
    const c2Id = c2Res.body.data.id;
    expect(c2Res.body.data.no).toBe(2);

    const c3Res = await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({
        colour: 'White',
        sizeGrid: [{ size: 'S', value: 1 }],
        layMarkingAvg: 1.2,
      })
      .expect(201);
    expect(c3Res.body.data.no).toBe(3);

    await request(app.getHttpServer())
      .delete(`/api/v1/productions/${productionId}/cuttings/${c3Res.body.data.id}`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(200);

    // List cuttings -> C1, C2
    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/productions/${productionId}/cuttings`)
      .set('Authorization', `Bearer ${cuttingEmpToken}`)
      .expect(200);
    expect(listRes.body.data).toHaveLength(2);
    const c1Id = listRes.body.data[0].id;

    // 3. RBAC negative checks
    await request(app.getHttpServer())
      .get(`/api/v1/productions/${productionId}/cuttings`)
      .set('Authorization', `Bearer ${stitchEmpToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/productions/${productionId}/cuttings`)
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings/${c1Id}/send`)
      .set('Authorization', `Bearer ${cuttingEmpToken}`)
      .expect(403);

    // 4. Send -> Recall -> Edit -> Send -> Receive
    await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings/${c1Id}/send`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings/${c1Id}/recall`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/productions/${productionId}/cuttings/${c1Id}`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({ layMarkingAvg: 2.6 })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings/${c1Id}/send`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings/${c1Id}/receive`)
      .set('Authorization', `Bearer ${cuttingEmpToken}`)
      .expect(201);

    // Cannot delete or recall after received
    await request(app.getHttpServer())
      .delete(`/api/v1/productions/${productionId}/cuttings/${c1Id}`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(409);

    // 5. Cutting Notes create, read, update
    const noteRes = await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings/${c1Id}/notes`)
      .set('Authorization', `Bearer ${cuttingEmpToken}`)
      .send({ text: 'First roll slightly tight' })
      .expect(201);
    const noteId = noteRes.body.data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/productions/${productionId}/cuttings/${c1Id}/notes/${noteId}`)
      .set('Authorization', `Bearer ${cuttingEmpToken}`)
      .send({ text: 'First roll checked and OK' })
      .expect(200);

    const notesList = await request(app.getHttpServer())
      .get(`/api/v1/productions/${productionId}/cuttings/${c1Id}/notes`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(200);
    expect(notesList.body.data[0].text).toBe('First roll checked and OK');

    // 6. Save draft form, reject mismatched cutBySize, submit, sendBack, resubmit, confirm
    await request(app.getHttpServer())
      .patch(`/api/v1/productions/${productionId}/cuttings/${c1Id}/form`)
      .set('Authorization', `Bearer ${cuttingEmpToken}`)
      .send({
        rollWeight: 60,
        layMarkingQty: 5,
        onePcAvg: 0.52,
        layQty: 10,
        cuttingQty: 50,
        consumedFabric: 58,
        balance: 2,
        cutBySize: [
          { size: '28', pcs: 10 },
          { size: 'M', pcs: 20 },
          { size: 'L', pcs: 20 },
        ],
      })
      .expect(200);

    // Mismatched cutBySize -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings/${c1Id}/submit`)
      .set('Authorization', `Bearer ${cuttingEmpToken}`)
      .send({
        rollWeight: 60,
        layMarkingQty: 5,
        onePcAvg: 0.52,
        layQty: 10,
        cuttingQty: 50,
        consumedFabric: 58,
        balance: 2,
        cutBySize: [{ size: '28', pcs: 10 }],
      })
      .expect(400);

    // Valid submit
    await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings/${c1Id}/submit`)
      .set('Authorization', `Bearer ${cuttingEmpToken}`)
      .send({
        rollWeight: 60,
        layMarkingQty: 5,
        onePcAvg: 0.52,
        layQty: 10,
        cuttingQty: 50,
        consumedFabric: 58,
        balance: 2,
        cutBySize: [
          { size: '28', pcs: 10 },
          { size: 'M', pcs: 20 },
          { size: 'L', pcs: 20 },
        ],
      })
      .expect(201);

    // Send back with note
    const sbRes = await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings/${c1Id}/send-back`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .send({ note: 'Verify L pcs' })
      .expect(201);
    expect(sbRes.body.data.status).toBe('sentBack');

    // Resubmit & confirm
    await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings/${c1Id}/submit`)
      .set('Authorization', `Bearer ${cuttingEmpToken}`)
      .send({
        rollWeight: 60,
        layMarkingQty: 5,
        onePcAvg: 0.52,
        layQty: 10,
        cuttingQty: 50,
        consumedFabric: 58,
        balance: 2,
        cutBySize: [
          { size: '28', pcs: 10 },
          { size: 'M', pcs: 20 },
          { size: 'L', pcs: 20 },
        ],
      })
      .expect(201);

    const confRes = await request(app.getHttpServer())
      .post(`/api/v1/productions/${productionId}/cuttings/${c1Id}/confirm`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(201);
    expect(confRes.body.data.status).toBe('confirmed');
    expect(confRes.body.data.sendBackNote).toBeNull();

    // 7. Cutting summary (C1 confirmed, C2 open)
    const sumRes = await request(app.getHttpServer())
      .get(`/api/v1/productions/${productionId}/cutting-summary`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(200);
    expect(sumRes.body.data).toEqual({
      fabricIssued: 100,
      sumRollWeight: 60,
      notGiven: 40,
      sumConsumed: 58,
      sumBalance: 2,
      endBits: 42,
      returned: 0,
      plannedEndBits: 0,
      openCuttings: 1,
      endBitsAvailable: 0,
    });

    // 404 for invalid cuttingId
    await request(app.getHttpServer())
      .get(`/api/v1/productions/${productionId}/cuttings/missing-cut`)
      .set('Authorization', `Bearer ${prodAdminToken}`)
      .expect(404);
    expect(c2Id).toBeTruthy();
  });
});
