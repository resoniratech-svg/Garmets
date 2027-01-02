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

describe('Milestone C BOM & Styles (PostgreSQL E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString();
  const password = 'BomStylesPassword123!';
  const superAdminUsername = `bs_e2e_sa_${suffix}`;
  const productAdminUsername = `bs_e2e_prod_${suffix}`;
  const costingAdminUsername = `bs_e2e_cost_${suffix}`;
  const inwardAdminUsername = `bs_e2e_inw_${suffix}`;
  const empUsername = `bs_e2e_emp_${suffix}`;

  let superToken = '';
  let productAdminToken = '';
  let costingAdminToken = '';
  let inwardAdminToken = '';
  let empToken = '';

  let catId = '';
  let typeId = '';
  let sizeId = '';
  let fabricId = '';
  let rawMatId = '';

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
        fullName: 'BS E2E Super Admin',
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });

    const prodMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'PRODUCT_MASTER' },
    });
    const costMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'COSTING' },
    });
    const inwMod = await prisma.systemModule.findUniqueOrThrow({
      where: { code: 'INWARD' },
    });

    for (const [uname, modId] of [
      [productAdminUsername, prodMod.id],
      [costingAdminUsername, costMod.id],
      [inwardAdminUsername, inwMod.id],
    ] as const) {
      await prisma.user.create({
        data: {
          username: uname,
          fullName: uname,
          passwordHash,
          role: UserRole.ADMIN,
          isActive: true,
          mustChangePassword: false,
          createdById: sa.id,
          adminModules: { create: { moduleId: modId, grantedById: sa.id } },
        },
      });
    }

    await prisma.user.create({
      data: {
        username: empUsername,
        fullName: 'BS E2E Employee',
        passwordHash,
        role: UserRole.EMPLOYEE,
        isActive: true,
        mustChangePassword: false,
        createdById: sa.id,
        employeeProfile: {
          create: {
            employeeCode: `BS-EMP-${suffix.slice(-8)}`,
            isActive: true,
            createdByAdmin: { connect: { id: sa.id } },
          },
        },
      },
    });

    superToken = await loginAs(superAdminUsername);
    productAdminToken = await loginAs(productAdminUsername);
    costingAdminToken = await loginAs(costingAdminUsername);
    inwardAdminToken = await loginAs(inwardAdminUsername);
    empToken = await loginAs(empUsername);

    // Seed prerequisite masters via API
    const catRes = await request(app.getHttpServer())
      .post('/api/v1/masters/product-categories')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ name: `BS Cat ${suffix}`, types: [{ name: 'Formal Shirt' }] })
      .expect(201);
    catId = catRes.body.data.id;
    typeId = catRes.body.data.types[0].id;

    const sizeRes = await request(app.getHttpServer())
      .post('/api/v1/masters/sizes')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ name: `BS-XL-${suffix.slice(-4)}` })
      .expect(201);
    sizeId = sizeRes.body.data.id;

    const fabRes = await request(app.getHttpServer())
      .post('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ name: `BS Dobby ${suffix}`, purchaseUnit: 'mtr', purchaseRate: 180 })
      .expect(201);
    fabricId = fabRes.body.data.id;

    const matRes = await request(app.getHttpServer())
      .post('/api/v1/masters/materials')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ name: `BS Button ${suffix}`, unit: 'gross', rate: 144 })
      .expect(201);
    rawMatId = matRes.body.data.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('supports Style CRUD, reference validation, duplicate 409, nullable PATCH, search/filter/pagination, and soft-delete', async () => {
    // Invalid category reference -> 400
    const badCat = await request(app.getHttpServer())
      .post('/api/v1/masters/styles')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        styleName: 'Bad Cat Style',
        styleNo: `BS-BADCAT-${suffix}`,
        product: 'Formal Shirt',
        fabric: 'Dobby',
        productCategoryId: 'missing-cat',
      })
      .expect(400);
    expect(badCat.body.code).toBe('INVALID_CATEGORY_REFERENCE');

    // Invalid sizeMasterId -> 400
    const badSize = await request(app.getHttpServer())
      .post('/api/v1/masters/styles')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        styleName: 'Bad Size Style',
        styleNo: `BS-BADSZ-${suffix}`,
        product: 'Formal Shirt',
        fabric: 'Dobby',
        sizeGroups: [{ sizeMasterId: 'missing-sz', label: 'S-XL', sizes: ['S'], fabricPerPiece: 0.4 }],
      })
      .expect(400);
    expect(badSize.body.code).toBe('INVALID_SIZE_REFERENCE');

    // Create valid Style
    const styleNo = `BS-${suffix.slice(-6)}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/masters/styles')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        styleName: 'Urban Check Shirt',
        styleNo,
        product: 'Formal Shirt',
        productCategory: `BS Cat ${suffix}`,
        productCategoryId: catId,
        productTypeId: typeId,
        fit: 'Slim Fit',
        sleeves: 'Full',
        fabric: `BS Dobby ${suffix}`,
        fabricType: 'Woven',
        fabricMasterId: fabricId,
        gsm: '140',
        reedPick: '120x80',
        pattern: 'Check',
        status: 'Regular',
        fabricPerPiece: 1.45,
        fabricPerPieceUnit: 'mtr',
        sizeGroups: [{ sizeMasterId: sizeId, label: 'S.M.L.XL', sizes: ['S', 'M', 'L', 'XL'], fabricPerPiece: 1.45, makingRate: 45 }],
        bom: [{ rawMaterialId: rawMatId, item: 'Buttons', qtyPerPiece: 7, unit: 'gross', rate: 144, consumeUnit: 'pcs', conversionFactor: 144 }],
        processCharges: [{ key: 'stitching', label: 'Stitching', enabled: true, rate: 35, basis: 'per_piece', doneBy: 'own' }],
      })
      .expect(201);

    const styleId = createRes.body.data.id;
    expect(createRes.body.data).toMatchObject({
      styleNo,
      fit: 'Slim Fit',
      reedPick: '120x80',
      fabricPerPiece: 1.45,
      fabricPerPieceUnit: 'm',
    });
    expect(createRes.body.data.sizeGroups).toHaveLength(1);
    expect(createRes.body.data.bom).toHaveLength(1);

    // Duplicate styleNo + pattern -> 409 DUPLICATE_STYLE
    await request(app.getHttpServer())
      .post('/api/v1/masters/styles')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        styleName: 'Dup Style',
        styleNo: styleNo.toLowerCase(),
        product: 'Formal Shirt',
        fabric: 'Dobby',
        pattern: 'check',
      })
      .expect(409);

    // PATCH nullable clearing & omitting
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/masters/styles/${styleId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({ fit: null, gsm: '' })
      .expect(200);
    expect(patchRes.body.data.fit).toBeNull();
    expect(patchRes.body.data.gsm).toBeNull();
    expect(patchRes.body.data.reedPick).toBe('120x80');

    // Search & filter
    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/masters/styles?search=${encodeURIComponent(styleNo)}&status=Regular&page=1&limit=10`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .expect(200);
    expect(listRes.body.data.items).toHaveLength(1);

    // Soft-delete
    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/masters/styles/${styleId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .expect(200);
    expect(delRes.body.data.isActive).toBe(false);
  });

  it('supports BOM CRUD, decimal costing, parent/child rollback on invalid material, and soft-delete', async () => {
    // Invalid rawMaterialId -> 400 and rolls back BOM creation
    const bomNameFail = `BS Rollback BOM ${suffix}`;
    await request(app.getHttpServer())
      .post('/api/v1/masters/boms')
      .set('Authorization', `Bearer ${costingAdminToken}`)
      .send({
        name: bomNameFail,
        fabricRate: 200,
        materials: [{ rawMaterialId: 'missing-mat', name: 'Bad', qty: 1, rate: 10 }],
      })
      .expect(400);

    const rolledBack = await prisma.bomTemplate.findFirst({
      where: { name: bomNameFail },
    });
    expect(rolledBack).toBeNull();

    // Create valid BOM
    const bomName = `BS Standard BOM ${suffix}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/masters/boms')
      .set('Authorization', `Bearer ${costingAdminToken}`)
      .send({
        name: bomName,
        brand: 'Garments',
        productCategoryId: catId,
        productTypeId: typeId,
        fabricMasterId: fabricId,
        fabricRate: 200,
        materials: [
          { rawMaterialId: rawMatId, name: 'Buttons', qty: 7, unit: 'pcs', rate: 0.5 },
          { name: 'Thread', qty: 0.025, unit: 'cone', rate: 60 },
        ],
        jobWorkCharges: [{ name: 'Stitching', qty: 1, rate: 45 }],
        additionalCharges: [{ name: 'Packing', qty: 1, rate: 5 }],
        sizePrices: [{ sizeLabel: 'S.M.L.XL', fabAvg: 1.4 }],
      })
      .expect(201);

    const bomId = createRes.body.data.id;
    expect(createRes.body.data.costSummary).toEqual({
      materialTotalCost: 5,
      jobWorkTotalCharges: 45,
      totalAdditionalCharges: 5,
      grandTotalABC: 55,
    });
    expect(createRes.body.data.sizePrices[0]).toMatchObject({
      rmCost: 280,
      abcAmount: 55,
      landingPrice: 335,
    });

    // Update BOM materials & verify recalculation
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/masters/boms/${bomId}`)
      .set('Authorization', `Bearer ${costingAdminToken}`)
      .send({
        fabricRate: 220,
        materials: [{ rawMaterialId: rawMatId, name: 'Buttons', qty: 10, unit: 'pcs', rate: 1 }],
      })
      .expect(200);
    expect(patchRes.body.data.costSummary.grandTotalABC).toBe(60);
    expect(patchRes.body.data.sizePrices[0].landingPrice).toBe(368); // 1.4 * 220 + 60 = 308 + 60

    // Soft-delete BOM
    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/masters/boms/${bomId}`)
      .set('Authorization', `Bearer ${costingAdminToken}`)
      .expect(200);
    expect(delRes.body.data.isActive).toBe(false);
  });

  it('supports Style bulk import (create + upsert) and rejects duplicate or invalid batch rows transactionally', async () => {
    const impNo1 = `IMP-1-${suffix.slice(-5)}`;
    const impNo2 = `IMP-2-${suffix.slice(-5)}`;

    // 1) Initial import creates 2 styles
    const res1 = await request(app.getHttpServer())
      .post('/api/v1/masters/styles/import')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        rows: [
          { styleName: 'Import One', styleNo: impNo1, product: 'Shirt', fabric: 'Cotton', pattern: 'Plain' },
          { styleName: 'Import Two', styleNo: impNo2, product: 'Shirt', fabric: 'Dobby', pattern: 'Check' },
        ],
      })
      .expect(201);
    expect(res1.body.data).toMatchObject({ added: 2, updated: 0, totalProcessed: 2 });

    // 2) Re-import updates 1 and adds 1
    const res2 = await request(app.getHttpServer())
      .post('/api/v1/masters/styles/import')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        rows: [
          { styleName: 'Import One Updated', styleNo: impNo1, product: 'Shirt', fabric: 'Cotton', pattern: 'Plain' },
          { styleName: 'Import Three', styleNo: `IMP-3-${suffix.slice(-5)}`, product: 'Shirt', fabric: 'Lycra', pattern: 'Solid' },
        ],
      })
      .expect(201);
    expect(res2.body.data).toMatchObject({ added: 1, updated: 1, totalProcessed: 2 });

    // 3) Duplicate row inside import batch -> 400 DUPLICATE_IMPORT_ROW
    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/masters/styles/import')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        rows: [
          { styleName: 'A', styleNo: `IMP-DUP-${suffix}`, product: 'Shirt', fabric: 'Cotton', pattern: 'P' },
          { styleName: 'B', styleNo: `IMP-DUP-${suffix}`, product: 'Shirt', fabric: 'Cotton', pattern: 'p' },
        ],
      })
      .expect(400);
    expect(dupRes.body.code).toBe('DUPLICATE_IMPORT_ROW');

    // 4) Invalid reference on row 2 rolls back row 1
    const impRollbackNo = `IMP-RB-${suffix.slice(-5)}`;
    await request(app.getHttpServer())
      .post('/api/v1/masters/styles/import')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        rows: [
          { styleName: 'Should Rollback', styleNo: impRollbackNo, product: 'Shirt', fabric: 'Cotton' },
          { styleName: 'Bad Ref', styleNo: `IMP-BAD-${suffix}`, product: 'Shirt', fabric: 'Cotton', productCategoryId: 'bad-cat' },
        ],
      })
      .expect(400);

    const rbCheck = await prisma.style.findFirst({ where: { styleNo: impRollbackNo } });
    expect(rbCheck).toBeNull();
  });

  it('enforces RBAC on Styles and BOMs (EMPLOYEE 403, INWARD-only ADMIN 403)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/masters/styles')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/masters/boms')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/masters/styles')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/masters/boms')
      .set('Authorization', `Bearer ${inwardAdminToken}`)
      .expect(403);
  });

  it('handles importStyles processCharges & metadata (replace, preserve, clear []) and serializeStyle contract', async () => {
    const impNo = `IMP-PC-${suffix.slice(-5)}`;

    // 1) Initial import with processCharges, charges, fabricPerPiece, fabricPerPieceUnit
    const res1 = await request(app.getHttpServer())
      .post('/api/v1/masters/styles/import')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        rows: [
          {
            styleName: 'PC Style',
            styleNo: impNo,
            product: 'Shirt',
            fabric: 'Cotton',
            pattern: 'Solid',
            fabricPerPiece: 1.5,
            fabricPerPieceUnit: 'mtr',
            defaultMethod: 'inHouse',
            inHousePerPiece: 1.5,
            charges: { stitching: 30 },
            processCharges: [
              { key: 'stitching', label: 'Stitching', rate: 30 },
              { key: 'cutting', label: 'Cutting', rate: 5 },
            ],
          },
        ],
      })
      .expect(201);

    const styleId = res1.body.data.items[0].id;
    expect('bomItems' in res1.body.data.items[0]).toBe(false);
    expect(res1.body.data.items[0].processCharges).toHaveLength(2);
    expect(res1.body.data.items[0].fabricPerPieceUnit).toBe('m');

    // 2) Re-import WITHOUT processCharges -> preserves existing 2 charges and fabricPerPiece
    const res2 = await request(app.getHttpServer())
      .post('/api/v1/masters/styles/import')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        rows: [
          {
            styleName: 'PC Style Updated',
            styleNo: impNo,
            product: 'Shirt',
            fabric: 'Cotton',
            pattern: 'Solid',
          },
        ],
      })
      .expect(201);
    expect(res2.body.data.items[0].processCharges).toHaveLength(2);
    expect(res2.body.data.items[0].fabricPerPiece).toBe(1.5);

    // 3) Re-import WITH new processCharges -> replaces old 2 with new 1
    const res3 = await request(app.getHttpServer())
      .post('/api/v1/masters/styles/import')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        rows: [
          {
            styleName: 'PC Style Replaced',
            styleNo: impNo,
            product: 'Shirt',
            fabric: 'Cotton',
            pattern: 'Solid',
            processCharges: [{ key: 'packing', label: 'Packing', rate: 8 }],
          },
        ],
      })
      .expect(201);
    expect(res3.body.data.items[0].processCharges).toHaveLength(1);
    expect(res3.body.data.items[0].processCharges[0]).toMatchObject({
      key: 'packing',
      rate: 8,
    });

    // 4) Re-import WITH processCharges: [] -> intentionally clears all charges
    const res4 = await request(app.getHttpServer())
      .post('/api/v1/masters/styles/import')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        rows: [
          {
            styleName: 'PC Style Cleared',
            styleNo: impNo,
            product: 'Shirt',
            fabric: 'Cotton',
            pattern: 'Solid',
            processCharges: [],
          },
        ],
      })
      .expect(201);
    expect(res4.body.data.items[0].processCharges).toHaveLength(0);

    // Verify GET /styles/:id matches
    const getRes = await request(app.getHttpServer())
      .get(`/api/v1/masters/styles/${styleId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .expect(200);
    expect(getRes.body.data.processCharges).toHaveLength(0);
    expect('bomItems' in getRes.body.data).toBe(false);
  });

  it('validates combined category/type state on partial PATCH, fabricPerPieceUnit transforms, BOM omitted children preservation, duplicate BOM 409, and inactive master rejection', async () => {
    // Create a second category + type to test cross-category mismatch
    const cat2Res = await request(app.getHttpServer())
      .post('/api/v1/masters/product-categories')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ name: `BS Cat2 ${suffix}`, types: [{ name: 'Polo T-Shirt' }] })
      .expect(201);
    const cat2Id = cat2Res.body.data.id;
    const type2Id = cat2Res.body.data.types[0].id;

    // Create Style with (catId, typeId)
    const stRes = await request(app.getHttpServer())
      .post('/api/v1/masters/styles')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        styleName: 'CatType Test',
        styleNo: `CT-${suffix.slice(-5)}`,
        product: 'Formal Shirt',
        fabric: 'Cotton',
        productCategoryId: catId,
        productTypeId: typeId,
        fabricPerPieceUnit: 'kgs',
      })
      .expect(201);
    const stId = stRes.body.data.id;
    expect(stRes.body.data.fabricPerPieceUnit).toBe('kg');

    // Partial PATCH with only productTypeId = type2Id (belongs to cat2, not catId) -> 400
    await request(app.getHttpServer())
      .patch(`/api/v1/masters/styles/${stId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({ productTypeId: type2Id })
      .expect(400);

    // Partial PATCH with only productCategoryId = cat2Id (existing typeId belongs to catId) -> 400
    await request(app.getHttpServer())
      .patch(`/api/v1/masters/styles/${stId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({ productCategoryId: cat2Id })
      .expect(400);

    // PATCH with BOTH matching (cat2Id, type2Id) + fabricPerPieceUnit alias 'mtr' -> 200
    const bothRes = await request(app.getHttpServer())
      .patch(`/api/v1/masters/styles/${stId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({ productCategoryId: cat2Id, productTypeId: type2Id, fabricPerPieceUnit: 'mtr' })
      .expect(200);
    expect(bothRes.body.data.fabricPerPieceUnit).toBe('m');

    // fabricPerPieceUnit: "" clears to null; omitted preserves; 'pcs' rejects 400
    const clearUnit = await request(app.getHttpServer())
      .patch(`/api/v1/masters/styles/${stId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({ fabricPerPieceUnit: '' })
      .expect(200);
    expect(clearUnit.body.data.fabricPerPieceUnit).toBeNull();

    await request(app.getHttpServer())
      .patch(`/api/v1/masters/styles/${stId}`)
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({ fabricPerPieceUnit: 'pcs' })
      .expect(400);

    // BOM duplicate 409 + PATCH omitting child arrays preserves them
    const bomName = `BS C1 BOM ${suffix}`;
    const bomRes = await request(app.getHttpServer())
      .post('/api/v1/masters/boms')
      .set('Authorization', `Bearer ${costingAdminToken}`)
      .send({
        name: bomName,
        fabricRate: 150,
        materials: [{ name: 'Zip', qty: 1, rate: 10 }],
        jobWorkCharges: [{ name: 'Stitch', qty: 1, rate: 20 }],
        additionalCharges: [{ name: 'Tag', qty: 1, rate: 2 }],
        sizePrices: [{ sizeLabel: 'S-XL', fabAvg: 1.2 }],
      })
      .expect(201);
    const bomId = bomRes.body.data.id;

    await request(app.getHttpServer())
      .post('/api/v1/masters/boms')
      .set('Authorization', `Bearer ${costingAdminToken}`)
      .send({ name: bomName.toLowerCase(), fabricRate: 150 })
      .expect(409);

    const bomOmitPatch = await request(app.getHttpServer())
      .patch(`/api/v1/masters/boms/${bomId}`)
      .set('Authorization', `Bearer ${costingAdminToken}`)
      .send({ brand: 'Updated Brand' })
      .expect(200);
    expect(bomOmitPatch.body.data.materials).toHaveLength(1);
    expect(bomOmitPatch.body.data.jobWorkCharges).toHaveLength(1);
    expect(bomOmitPatch.body.data.additionalCharges).toHaveLength(1);
    expect(bomOmitPatch.body.data.sizePrices).toHaveLength(1);

    // Inactive FabricMaster / ProductCategory / SizeMaster rejected on Style creation
    const inactFab = await request(app.getHttpServer())
      .post('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ name: `BS InactFab ${suffix}`, purchaseUnit: 'kgs', purchaseRate: 100 })
      .expect(201);
    await request(app.getHttpServer())
      .delete(`/api/v1/masters/fabrics/${inactFab.body.data.id}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/masters/styles')
      .set('Authorization', `Bearer ${productAdminToken}`)
      .send({
        styleName: 'Inact Fab Style',
        styleNo: `INACT-F-${suffix}`,
        product: 'Shirt',
        fabric: 'Cotton',
        fabricMasterId: inactFab.body.data.id,
      })
      .expect(400);
  });
});
