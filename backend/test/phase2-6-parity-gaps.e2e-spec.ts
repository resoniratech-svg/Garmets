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

const PNG_1X1 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

describe('Phase 2.6 Parity Gaps (PostgreSQL E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString();
  const password = 'ParityPassword123!';
  const saUsername = `p26_sa_${suffix}`;
  let token = '';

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

    await prisma.user.create({
      data: {
        username: saUsername,
        fullName: 'Phase 2.6 SA',
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        mustChangePassword: false,
      },
    });

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: saUsername, password })
      .expect(200);
    token = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('A. persists ProductMasterConfig.styleFields in order without losing AppSettings, and supports steam section key', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/settings/sections/custom')
      .set('Authorization', `Bearer ${token}`)
      .send({ label: `Custom ${suffix}` })
      .expect(201);

    await request(app.getHttpServer())
      .patch('/api/v1/settings/sections/steam/rename')
      .set('Authorization', `Bearer ${token}`)
      .send({ label: 'Steam Press' })
      .expect(200);

    const putRes = await request(app.getHttpServer())
      .put('/api/v1/masters/product-config')
      .set('Authorization', `Bearer ${token}`)
      .send({ styleFields: ['Collar', 'Cuff', 'Pocket'] })
      .expect(200);
    expect(putRes.body.data.styleFields).toEqual(['Collar', 'Cuff', 'Pocket']);

    const getRes = await request(app.getHttpServer())
      .get('/api/v1/masters/product-config')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(getRes.body.data.styleFields).toEqual(['Collar', 'Cuff', 'Pocket']);

    const secRes = await request(app.getHttpServer())
      .get('/api/v1/settings/sections')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(secRes.body.data.sectionLabels.steam).toBe('Steam Press');
    expect(secRes.body.data.customSections).toContain(`custom:custom-${suffix}`);
  });

  it('B & C. supports Production defaults copied to initial cuttings, independent cutting edits, and preserves RawMaterial.stockQty', async () => {
    const rmRes = await request(app.getHttpServer())
      .post('/api/v1/masters/materials')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: `Button ${suffix}`,
        unit: 'pcs',
        rate: 2.5,
        stockQty: 500,
      })
      .expect(201);
    const rmId = rmRes.body.data.id;

    const person = await prisma.productionPerson.create({
      data: {
        name: `P26 Cutter ${suffix}`,
        nameNormalized: `p26 cutter ${suffix}`,
        type: 'inhouse',
        active: true,
      },
    });

    const style = await prisma.style.create({
      data: {
        styleNo: `P26-${suffix}`,
        styleNoNormalized: `p26-${suffix}`,
        styleName: 'P26 Tee',
        product: 'T-Shirts',
        fabric: 'Cotton',
      },
    });

    const inwRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-P26-${suffix}`,
        grd: '2026-12-30',
        supplier: `P26 Sup ${suffix}`,
        billUnit: Measure.kg,
        billQty: 50,
        fabrics: [{ id: 'f1', name: `P26 Fab ${suffix}`, price: 220, colour: 'Black' }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 50, unit: Measure.kg, colour: 'Black' }],
      })
      .expect(201);

    const prodRes = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `P-P26-${suffix}`,
        measure: Measure.kg,
        styleId: style.id,
        colour: 'Black',
        sizeGroups: [{ name: 'Men', sizes: ['M', 'L'] }],
        bom: [{ item: `Button ${suffix}`, qtyPerPiece: 3, unit: 'pcs', rate: 2.5 }],
        takes: [{ inwardId: inwRes.body.data.id, pieceId: inwRes.body.data.pieces[0].id, qty: 20 }],
        cuttings: [
          {
            personId: person.id,
            styleId: style.id,
            layMarkingAvg: 0.25,
            sizeGrid: [
              { size: 'M', value: 5 },
              { size: 'L', value: 5 },
            ],
          },
        ],
      })
      .expect(201);

    const prodId = prodRes.body.data.id;
    const cuttingId = prodRes.body.data.cuttings[0].id;
    expect(prodRes.body.data.colour).toBe('Black');
    expect(prodRes.body.data.sizeGroups).toEqual([{ name: 'Men', sizes: ['M', 'L'] }]);
    expect(prodRes.body.data.cuttings[0].colour).toBe('Black');
    expect(prodRes.body.data.cuttings[0].sizeGroups).toEqual([{ name: 'Men', sizes: ['M', 'L'] }]);
    expect(prodRes.body.data.cuttings[0].bom.length).toBe(1);

    // Edit cutting independently -> Production defaults remain unchanged
    await request(app.getHttpServer())
      .patch(`/api/v1/productions/${prodId}/cuttings/${cuttingId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ colour: 'Charcoal' })
      .expect(200);

    let prodGet = await request(app.getHttpServer())
      .get(`/api/v1/productions/${prodId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(prodGet.body.data.colour).toBe('Black');
    expect(prodGet.body.data.cuttings[0].colour).toBe('Charcoal');

    // Update Production defaults -> existing cutting is NOT overwritten
    await request(app.getHttpServer())
      .patch(`/api/v1/productions/${prodId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ colour: 'Navy' })
      .expect(200);

    prodGet = await request(app.getHttpServer())
      .get(`/api/v1/productions/${prodId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(prodGet.body.data.colour).toBe('Navy');
    expect(prodGet.body.data.cuttings[0].colour).toBe('Charcoal');

    // Send, receive, submit, confirm cutting -> RawMaterial.stockQty remains 500
    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/cuttings/${cuttingId}/send`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/cuttings/${cuttingId}/receive`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/cuttings/${cuttingId}/submit`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        rollWeight: 20,
        layMarkingQty: 10,
        onePcAvg: 0.25,
        layQty: 2,
        cuttingQty: 20,
        consumedFabric: 5,
        balance: 15,
        cutBySize: [
          { size: 'M', pcs: 10 },
          { size: 'L', pcs: 10 },
        ],
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodId}/cuttings/${cuttingId}/confirm`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    const rmCheck = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rmId } });
    expect(Number(rmCheck.stockQty)).toBe(500);
  });

  it('D. supports ColourImages upload, upsert, duplicate normalized colour update, and MEDIA_IN_USE protection', async () => {
    const up1 = await request(app.getHttpServer())
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', PNG_1X1, 'swatch1.png')
      .expect(201);
    const med1 = up1.body.data.id;

    const up2 = await request(app.getHttpServer())
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', PNG_1X1, 'swatch2.png')
      .expect(201);
    const med2 = up2.body.data.id;

    const colourName = `Royal Blue ${suffix}`;
    await request(app.getHttpServer())
      .put('/api/v1/colour-images')
      .set('Authorization', `Bearer ${token}`)
      .send({ colour: colourName, mediaAssetId: med1 })
      .expect(200);

    // Update same colour (different case) -> updates existing row, no duplicate
    await request(app.getHttpServer())
      .put('/api/v1/colour-images')
      .set('Authorization', `Bearer ${token}`)
      .send({ colour: colourName.toLowerCase(), mediaAssetId: med2 })
      .expect(200);

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/colour-images')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const normKey = colourName.toLowerCase();
    expect(listRes.body.data.map[normKey].mediaAssetId).toBe(med2);
    expect(
      listRes.body.data.items.filter((x: any) => x.colourNormalized === normKey).length,
    ).toBe(1);

    // Referenced media cannot be deleted
    await request(app.getHttpServer())
      .delete(`/api/v1/uploads/${med2}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(409);

    // Invalid mediaAssetId rejected with 400
    await request(app.getHttpServer())
      .put('/api/v1/colour-images')
      .set('Authorization', `Bearer ${token}`)
      .send({ colour: 'Other', mediaAssetId: 'nonexistent-id' })
      .expect(400);
  });

  it('E. links transport to Supplier.transports[] on Inward creation without duplicates and rolls back on failed Inward', async () => {
    const supRes = await request(app.getHttpServer())
      .post('/api/v1/masters/suppliers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: `Link Sup ${suffix}`,
        transports: ['Existing Express'],
      })
      .expect(201);
    const supId = supRes.body.data.id;

    // 1. Valid inward adds new transport once
    await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-TR1-${suffix}`,
        grd: '2026-12-30',
        supplier: `Link Sup ${suffix}`,
        transport: 'KPN Travels',
        billUnit: Measure.kg,
        billQty: 10,
        fabrics: [{ id: 'f1', name: `TR Fab ${suffix}`, price: 100 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 10, unit: Measure.kg }],
      })
      .expect(201);

    // 2. Second inward with same transport (different case) -> no duplicate
    await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-TR2-${suffix}`,
        grd: '2026-12-30',
        supplier: `Link Sup ${suffix}`,
        transport: 'kpn travels',
        billUnit: Measure.kg,
        billQty: 10,
        fabrics: [{ id: 'f1', name: `TR Fab ${suffix}`, price: 100 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 10, unit: Measure.kg }],
      })
      .expect(201);

    // 3. Failed inward (duplicate inward no -> 409) with 'Should Not Link' -> must roll back
    await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-TR2-${suffix}`,
        grd: '2026-12-30',
        supplier: `Link Sup ${suffix}`,
        transport: 'Should Not Link',
        billUnit: Measure.kg,
        billQty: 10,
        fabrics: [{ id: 'f1', name: `TR Fab ${suffix}`, price: 100 }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 10, unit: Measure.kg }],
      })
      .expect(409);

    const supAfter = await prisma.supplier.findUniqueOrThrow({ where: { id: supId } });
    expect(supAfter.transports).toEqual(['Existing Express', 'KPN Travels']);
  });
});
