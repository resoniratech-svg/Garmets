import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  Measure,
  PieceType,
  ProductionType,
  PurchaseOrderStatus,
  UserRole,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { TransformResponseInterceptor } from '../src/common/interceptors/transform-response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Phase 2.5 Frontend Sync Delta (PostgreSQL E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString();
  const password = 'SyncDeltaPassword123!';
  const saUsername = `sync_e2e_sa_${suffix}`;
  let token = '';

  const createdInwardIds: string[] = [];
  const createdPoIds: string[] = [];
  const createdProductionIds: string[] = [];
  let supplierId = '';
  let transportId = '';
  let fabricId = '';
  let personId = '';
  let styleId = '';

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
        fullName: 'Sync Delta SA',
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

  it('supports Supplier gstStateCode + transports[] and Transport gstStateCode with PATCH clearing', async () => {
    const trRes = await request(app.getHttpServer())
      .post('/api/v1/masters/transports')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: `Sync Transport ${suffix}`,
        gstNo: '33ABCDE1234F1Z5',
        gstStateCode: '33',
      })
      .expect(201);
    transportId = trRes.body.data.id;
    expect(trRes.body.data.gstStateCode).toBe('33');

    const supRes = await request(app.getHttpServer())
      .post('/api/v1/masters/suppliers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: `Sync Supplier ${suffix}`,
        gstStateCode: '33',
        transportId,
        transportName: `Sync Transport ${suffix}`,
        transports: ['KPN Travels', 'kpn travels', 'ABT Parcel'],
      })
      .expect(201);
    supplierId = supRes.body.data.id;
    expect(supRes.body.data.gstStateCode).toBe('33');
    expect(supRes.body.data.transports).toEqual(['KPN Travels', 'ABT Parcel']);

    const patched = await request(app.getHttpServer())
      .patch(`/api/v1/masters/suppliers/${supplierId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ gstStateCode: null, transports: [] })
      .expect(200);
    expect(patched.body.data.gstStateCode).toBeNull();
    expect(patched.body.data.transports).toEqual([]);
  });

  it('supports PurchaseOrders CRUD, concurrent PO-XXXX generation, and master delete guards', async () => {
    const fabRes = await request(app.getHttpServer())
      .post('/api/v1/masters/fabrics')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: `Sync Fabric ${suffix}`,
        purchaseUnit: Measure.kg,
        purchaseRate: 210,
      })
      .expect(201);
    fabricId = fabRes.body.data.id;

    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/masters/purchase-orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          poDate: '2026-12-30',
          supplierId,
          supplierName: `Sync Supplier ${suffix}`,
          transportId,
          transportName: `Sync Transport ${suffix}`,
          gstStateCode: '33',
          items: [
            {
              fabricMasterId: fabricId,
              fabricName: `Sync Fabric ${suffix}`,
              colour: 'Navy',
              qty: 100,
              unit: Measure.kg,
              rate: 210,
            },
          ],
        }),
      request(app.getHttpServer())
        .post('/api/v1/masters/purchase-orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          poDate: '2026-12-30',
          supplierId,
          supplierName: `Sync Supplier ${suffix}`,
          items: [
            {
              fabricMasterId: fabricId,
              fabricName: `Sync Fabric ${suffix}`,
              colour: 'Navy',
              qty: 50,
              unit: Measure.kg,
              rate: 210,
            },
          ],
        }),
    ]);

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r1.body.data.poNo).not.toBe(r2.body.data.poNo);
    createdPoIds.push(r1.body.data.id, r2.body.data.id);

    // Master delete guards
    await request(app.getHttpServer())
      .delete(`/api/v1/masters/suppliers/${supplierId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(409);

    await request(app.getHttpServer())
      .delete(`/api/v1/masters/transports/${transportId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(409);

    await request(app.getHttpServer())
      .delete(`/api/v1/masters/fabrics/${fabricId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(409);
  });

  it('supports Inward freight fields, multi-receipt PO partial/full receiving, over-receive rejection, and cancel recalculation', async () => {
    const poId = createdPoIds[0];

    // Over-receive (> 100 kg) rejected
    await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-OVER-${suffix}`,
        grd: '2026-12-30',
        supplier: `Sync Supplier ${suffix}`,
        billUnit: Measure.kg,
        billQty: 120,
        purchaseOrderId: poId,
        fabrics: [{ id: 'f1', name: `Sync Fabric ${suffix}`, price: 210, colour: 'Navy' }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 120, unit: Measure.kg, colour: 'Navy' }],
      })
      .expect(400);

    // Receipt 1: 40 kg -> PARTIALLY_RECEIVED + freight fields
    const inw1Res = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-PO1-${suffix}`,
        grd: '2026-12-30',
        supplier: `Sync Supplier ${suffix}`,
        billUnit: Measure.kg,
        billQty: 40,
        transportFreight: 350.5,
        transportFreightPaid: true,
        purchaseOrderId: poId,
        fabrics: [{ id: 'f1', name: `Sync Fabric ${suffix}`, price: 210, colour: 'Navy' }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 40, unit: Measure.kg, colour: 'Navy' }],
      })
      .expect(201);
    createdInwardIds.push(inw1Res.body.data.id);
    expect(inw1Res.body.data.transportFreight).toBe(350.5);
    expect(inw1Res.body.data.transportFreightPaid).toBe(true);

    let poGet = await request(app.getHttpServer())
      .get(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(poGet.body.data.status).toBe(PurchaseOrderStatus.PARTIALLY_RECEIVED);
    expect(poGet.body.data.items[0].receivedQty).toBe(40);
    expect(poGet.body.data.items[0].remainingQty).toBe(60);

    // Concurrent receipts: two 40 kg receipts against 60 kg remaining -> one succeeds, one fails PO_OVER_RECEIVE
    const [c1, c2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/inwards')
        .set('Authorization', `Bearer ${token}`)
        .send({
          no: `INW-POC1-${suffix}`,
          grd: '2026-12-30',
          supplier: `Sync Supplier ${suffix}`,
          billUnit: Measure.kg,
          billQty: 40,
          purchaseOrderId: poId,
          fabrics: [{ id: 'f1', name: `Sync Fabric ${suffix}`, price: 210, colour: 'Navy' }],
          pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 40, unit: Measure.kg, colour: 'Navy' }],
        }),
      request(app.getHttpServer())
        .post('/api/v1/inwards')
        .set('Authorization', `Bearer ${token}`)
        .send({
          no: `INW-POC2-${suffix}`,
          grd: '2026-12-30',
          supplier: `Sync Supplier ${suffix}`,
          billUnit: Measure.kg,
          billQty: 40,
          purchaseOrderId: poId,
          fabrics: [{ id: 'f1', name: `Sync Fabric ${suffix}`, price: 210, colour: 'Navy' }],
          pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 40, unit: Measure.kg, colour: 'Navy' }],
        }),
    ]);

    const statuses = [c1.status, c2.status].sort();
    expect(statuses).toEqual([201, 400]);
    const winner = c1.status === 201 ? c1 : c2;
    createdInwardIds.push(winner.body.data.id);

    // Final 20 kg -> RECEIVED
    const inw3Res = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-PO3-${suffix}`,
        grd: '2026-12-30',
        supplier: `Sync Supplier ${suffix}`,
        billUnit: Measure.kg,
        billQty: 20,
        purchaseOrderId: poId,
        fabrics: [{ id: 'f1', name: `Sync Fabric ${suffix}`, price: 210, colour: 'Navy' }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 20, unit: Measure.kg, colour: 'Navy' }],
      })
      .expect(201);
    createdInwardIds.push(inw3Res.body.data.id);

    poGet = await request(app.getHttpServer())
      .get(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(poGet.body.data.status).toBe(PurchaseOrderStatus.RECEIVED);
    expect(poGet.body.data.items[0].receivedQty).toBe(100);

    // Cancel inw3 -> PARTIALLY_RECEIVED
    await request(app.getHttpServer())
      .post(`/api/v1/inwards/${inw3Res.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Short delivery' })
      .expect(201);

    poGet = await request(app.getHttpServer())
      .get(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(poGet.body.data.status).toBe(PurchaseOrderStatus.PARTIALLY_RECEIVED);
    expect(poGet.body.data.items[0].receivedQty).toBe(80);
    expect(poGet.body.data.inwards.length).toBe(3);

    // Cancel remaining two -> ORDERED
    await request(app.getHttpServer())
      .post(`/api/v1/inwards/${winner.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Cancel second' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/inwards/${inw1Res.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Cancel first' })
      .expect(201);

    poGet = await request(app.getHttpServer())
      .get(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(poGet.body.data.status).toBe(PurchaseOrderStatus.ORDERED);
    expect(poGet.body.data.items[0].receivedQty).toBe(0);
    expect(poGet.body.data.linkedInwardId).toBeNull();
  });

  it('supports AppSettings custom sections without altering ManufacturingStage', async () => {
    const addRes = await request(app.getHttpServer())
      .post('/api/v1/settings/sections/custom')
      .set('Authorization', `Bearer ${token}`)
      .send({ label: 'Button Hole' })
      .expect(201);
    expect(addRes.body.data.id).toBe('custom:button-hole');
    expect(addRes.body.data.settings.customSections).toContain('custom:button-hole');

    const renRes = await request(app.getHttpServer())
      .patch('/api/v1/settings/sections/custom:button-hole/rename')
      .set('Authorization', `Bearer ${token}`)
      .send({ label: 'Kaja Button' })
      .expect(200);
    expect(renRes.body.data.id).toBe('custom:kaja-button');

    const delRes = await request(app.getHttpServer())
      .delete('/api/v1/settings/sections/custom:kaja-button')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(delRes.body.data.customSections).not.toContain('custom:kaja-button');
  });

  it('auto-derives cutting colour from allocated ProductionTake pieces and rejects missing/conflicting colours', async () => {
    const person = await prisma.productionPerson.create({
      data: {
        name: `Sync Cutter ${suffix}`,
        nameNormalized: `sync cutter ${suffix}`,
        type: 'inhouse',
        active: true,
      },
    });
    personId = person.id;

    const style = await prisma.style.create({
      data: {
        styleNo: `SYN-${suffix}`,
        styleNoNormalized: `syn-${suffix}`,
        styleName: 'Sync Polo',
        product: 'Polo',
        fabric: 'Cotton',
      },
    });
    styleId = style.id;

    const inwRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-CUT-${suffix}`,
        grd: '2026-12-30',
        supplier: `Sync Supplier ${suffix}`,
        billUnit: Measure.kg,
        billQty: 40,
        fabrics: [
          { id: 'f-red', name: `Cut Fabric ${suffix}`, price: 200, colour: 'Red' },
          { id: 'f-blue', name: `Cut Fabric ${suffix}`, price: 200, colour: 'Blue' },
          { id: 'f-none', name: `Cut Fabric ${suffix}`, price: 200 },
        ],
        pieces: [
          { fabricId: 'f-red', type: PieceType.Roll, qty: 15, unit: Measure.kg, colour: 'Red' },
          { fabricId: 'f-blue', type: PieceType.Roll, qty: 15, unit: Measure.kg, colour: 'Blue' },
          { fabricId: 'f-none', type: PieceType.Roll, qty: 10, unit: Measure.kg },
        ],
      })
      .expect(201);
    createdInwardIds.push(inwRes.body.data.id);
    const pieces = inwRes.body.data.pieces;

    // 1. Single colour allocated -> derives 'Red'
    const prodSingle = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `P-SYN1-${suffix}`,
        measure: Measure.kg,
        styleId,
        takes: [{ inwardId: inwRes.body.data.id, pieceId: pieces[0].id, qty: 10 }],
        cuttings: [
          {
            personId,
            colour: '',
            styleId,
            layMarkingAvg: 0.25,
            sizeGrid: [{ size: 'M', value: 10 }],
          },
        ],
      })
      .expect(201);
    createdProductionIds.push(prodSingle.body.data.id);

    const sendSingle = await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodSingle.body.data.id}/cuttings/${prodSingle.body.data.cuttings[0].id}/send`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    expect(sendSingle.body.data.colour).toBe('Red');
    expect(sendSingle.body.data.status).toBe('sent');

    // 2. Conflicting colours allocated -> 400 CONFLICTING_ALLOCATED_COLOURS
    const prodConflict = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `P-SYN2-${suffix}`,
        measure: Measure.kg,
        styleId,
        takes: [
          { inwardId: inwRes.body.data.id, pieceId: pieces[0].id, qty: 5 },
          { inwardId: inwRes.body.data.id, pieceId: pieces[1].id, qty: 5 },
        ],
        cuttings: [
          {
            personId,
            colour: '',
            styleId,
            layMarkingAvg: 0.25,
            sizeGrid: [{ size: 'M', value: 10 }],
          },
        ],
      })
      .expect(201);
    createdProductionIds.push(prodConflict.body.data.id);

    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodConflict.body.data.id}/cuttings/${prodConflict.body.data.cuttings[0].id}/send`)
      .set('Authorization', `Bearer ${token}`)
      .expect(400);

    // 3. Missing colour metadata -> 400 CUTTING_COLOUR_REQUIRED
    const prodNone = await request(app.getHttpServer())
      .post('/api/v1/productions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `P-SYN3-${suffix}`,
        measure: Measure.kg,
        styleId,
        takes: [{ inwardId: inwRes.body.data.id, pieceId: pieces[2].id, qty: 5 }],
        cuttings: [
          {
            personId,
            colour: '',
            styleId,
            layMarkingAvg: 0.25,
            sizeGrid: [{ size: 'M', value: 10 }],
          },
        ],
      })
      .expect(201);
    createdProductionIds.push(prodNone.body.data.id);

    await request(app.getHttpServer())
      .post(`/api/v1/productions/${prodNone.body.data.id}/cuttings/${prodNone.body.data.cuttings[0].id}/send`)
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
  });

  it('recalculates PO atomically on PATCH /inwards/:id (including partial-update and failed-PATCH rollback)', async () => {
    const poRes = await request(app.getHttpServer())
      .post('/api/v1/masters/purchase-orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        poDate: '2026-12-30',
        supplierId,
        supplierName: `Sync Supplier ${suffix}`,
        items: [
          {
            fabricMasterId: fabricId,
            fabricName: `Sync Fabric ${suffix}`,
            colour: 'Green',
            qty: 100,
            unit: Measure.kg,
            rate: 210,
          },
        ],
      })
      .expect(201);
    const poId = poRes.body.data.id;
    createdPoIds.push(poId);

    const inwRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-PATCH-${suffix}`,
        grd: '2026-12-30',
        supplier: `Sync Supplier ${suffix}`,
        billUnit: Measure.kg,
        billQty: 40,
        purchaseOrderId: poId,
        fabrics: [{ id: 'f1', name: `Sync Fabric ${suffix}`, price: 210, colour: 'Green' }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 40, unit: Measure.kg, colour: 'Green' }],
      })
      .expect(201);
    const inwId = inwRes.body.data.id;
    const existingFabId = inwRes.body.data.fabrics[0].id;
    const existingPieceId = inwRes.body.data.pieces[0].id;
    createdInwardIds.push(inwId);

    // Partial PATCH with only pieces (40 -> 60 kg)
    await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        billQty: 60,
        pieces: [{ id: existingPieceId, fabricId: existingFabId, type: PieceType.Roll, qty: 60, colour: 'Green' }],
      })
      .expect(200);

    let poGet = await request(app.getHttpServer())
      .get(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(poGet.body.data.status).toBe(PurchaseOrderStatus.PARTIALLY_RECEIVED);
    expect(poGet.body.data.items[0].receivedQty).toBe(60);
    expect(poGet.body.data.items[0].remainingQty).toBe(40);

    // Failed PATCH (> 100 kg) must leave both Inward and PO completely unchanged at 60 kg
    await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        billQty: 110,
        pieces: [{ id: existingPieceId, fabricId: existingFabId, type: PieceType.Roll, qty: 110, colour: 'Green' }],
      })
      .expect(400);

    const inwAfterFail = await request(app.getHttpServer())
      .get(`/api/v1/inwards/${inwId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(inwAfterFail.body.data.billQty).toBe(60);
    expect(inwAfterFail.body.data.pieces[0].qty).toBe(60);

    poGet = await request(app.getHttpServer())
      .get(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(poGet.body.data.items[0].receivedQty).toBe(60);
    expect(poGet.body.data.status).toBe(PurchaseOrderStatus.PARTIALLY_RECEIVED);

    // PATCH to full 100 kg -> PO becomes RECEIVED
    await request(app.getHttpServer())
      .patch(`/api/v1/inwards/${inwId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        billQty: 100,
        pieces: [{ id: existingPieceId, fabricId: existingFabId, type: PieceType.Roll, qty: 100, colour: 'Green' }],
      })
      .expect(200);

    poGet = await request(app.getHttpServer())
      .get(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(poGet.body.data.status).toBe(PurchaseOrderStatus.RECEIVED);
    expect(poGet.body.data.items[0].receivedQty).toBe(100);
  });

  it('keeps kg and m PO items strictly separated across mixed-unit receipts', async () => {
    const poRes = await request(app.getHttpServer())
      .post('/api/v1/masters/purchase-orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        poDate: '2026-12-30',
        supplierId,
        supplierName: `Sync Supplier ${suffix}`,
        items: [
          {
            fabricMasterId: fabricId,
            fabricName: `Sync Fabric ${suffix}`,
            colour: 'White',
            qty: 100,
            unit: Measure.kg,
            rate: 200,
          },
          {
            fabricMasterId: fabricId,
            fabricName: `Sync Fabric ${suffix}`,
            colour: 'White',
            qty: 200,
            unit: Measure.m,
            rate: 95,
          },
        ],
      })
      .expect(201);
    const poId = poRes.body.data.id;
    createdPoIds.push(poId);

    // Mixed-unit receipt: 30 kg + 50 m in one inward
    const inwMix = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-MIX-${suffix}`,
        grd: '2026-12-30',
        supplier: `Sync Supplier ${suffix}`,
        billUnit: Measure.kg,
        billQty: 30,
        purchaseOrderId: poId,
        fabrics: [{ id: 'f1', name: `Sync Fabric ${suffix}`, price: 200, colour: 'White' }],
        pieces: [
          { fabricId: 'f1', type: PieceType.Roll, qty: 30, unit: Measure.kg, colour: 'White' },
          { fabricId: 'f1', type: PieceType.Roll, qty: 50, unit: Measure.m, colour: 'White' },
        ],
      })
      .expect(201);
    createdInwardIds.push(inwMix.body.data.id);

    const poGet = await request(app.getHttpServer())
      .get(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const kgItem = poGet.body.data.items.find((x: any) => x.unit === Measure.kg);
    const mItem = poGet.body.data.items.find((x: any) => x.unit === Measure.m);
    expect(poGet.body.data.status).toBe(PurchaseOrderStatus.PARTIALLY_RECEIVED);
    expect(kgItem.receivedQty).toBe(30);
    expect(kgItem.remainingQty).toBe(70);
    expect(mItem.receivedQty).toBe(50);
    expect(mItem.remainingQty).toBe(150);
  });

  it('retains CANCELLED status when cancelling an Inward whose PO was cancelled via API', async () => {
    const poRes = await request(app.getHttpServer())
      .post('/api/v1/masters/purchase-orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        poDate: '2026-12-30',
        supplierId,
        supplierName: `Sync Supplier ${suffix}`,
        items: [
          {
            fabricMasterId: fabricId,
            fabricName: `Sync Fabric ${suffix}`,
            colour: 'Grey',
            qty: 50,
            unit: Measure.kg,
            rate: 190,
          },
        ],
      })
      .expect(201);
    const poId = poRes.body.data.id;
    createdPoIds.push(poId);

    const inwRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-CANC-${suffix}`,
        grd: '2026-12-30',
        supplier: `Sync Supplier ${suffix}`,
        billUnit: Measure.kg,
        billQty: 25,
        purchaseOrderId: poId,
        fabrics: [{ id: 'f1', name: `Sync Fabric ${suffix}`, price: 190, colour: 'Grey' }],
        pieces: [{ fabricId: 'f1', type: PieceType.Roll, qty: 25, unit: Measure.kg, colour: 'Grey' }],
      })
      .expect(201);
    const inwId = inwRes.body.data.id;
    createdInwardIds.push(inwId);

    // Cancel PO through real API endpoint
    await request(app.getHttpServer())
      .patch(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: PurchaseOrderStatus.CANCELLED })
      .expect(200);

    // Cancel linked Inward -> PO must stay CANCELLED while receivedQty recalculates to 0
    await request(app.getHttpServer())
      .post(`/api/v1/inwards/${inwId}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Supplier closed PO' })
      .expect(201);

    const poGet = await request(app.getHttpServer())
      .get(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(poGet.body.data.status).toBe(PurchaseOrderStatus.CANCELLED);
    expect(poGet.body.data.items[0].receivedQty).toBe(0);
    expect(poGet.body.data.inwards.length).toBe(1);
    expect(poGet.body.data.inwards[0].status).toBe('CANCELLED');
  });

  it('persists InwardPiece.pcsCount and aggregates multi-lump/roll counts in Stock summary', async () => {
    const fabName = `Multi Lump Fab ${suffix}`;
    const inwRes = await request(app.getHttpServer())
      .post('/api/v1/inwards')
      .set('Authorization', `Bearer ${token}`)
      .send({
        no: `INW-PCS-${suffix}`,
        grd: '2026-12-30',
        supplier: `Sync Supplier ${suffix}`,
        billUnit: Measure.kg,
        billQty: 100,
        fabrics: [{ id: 'f1', name: fabName, price: 200, colour: 'Navy' }],
        pieces: [
          { fabricId: 'f1', type: PieceType.Lump, qty: 100, pcsCount: 5, unit: Measure.kg, colour: 'Navy' },
        ],
      })
      .expect(201);

    const inwId = inwRes.body.data.id;
    createdInwardIds.push(inwId);
    expect(inwRes.body.data.pieces[0].pcsCount).toBe(5);
    expect(inwRes.body.data.summary.piecesCount).toBe(5);

    const stockRes = await request(app.getHttpServer())
      .get('/api/v1/stock/fabrics')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const row = stockRes.body.data.find(
      (r: { stockKey: string }) => r.stockKey === `kg:${fabName.toLowerCase()}`,
    );
    expect(row).toBeDefined();
    expect(row.piecesCount).toBe(5);
    expect(row.availablePiecesCount).toBe(5);
    expect(row.lumpsCount).toBe(5);
    expect(row.rollsCount).toBe(0);
    expect(row.availableQty).toBe(100);
  });

  it('persists PurchaseOrder.crossingTransport and PurchaseOrderItem mediaAssetId with MEDIA_IN_USE guard', async () => {
    const png1x1 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', png1x1, 'po-item.png')
      .expect(201);
    const mediaId = uploadRes.body.data.id;

    // Invalid mediaAssetId rejected with 400
    await request(app.getHttpServer())
      .post('/api/v1/masters/purchase-orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        poDate: '2026-12-30',
        supplierId,
        supplierName: `Sync Supplier ${suffix}`,
        crossingTransport: 'SRS Crossing',
        items: [
          {
            fabricMasterId: fabricId,
            fabricName: `Sync Fabric ${suffix}`,
            mediaAssetId: 'missing-media-id',
            qty: 20,
            unit: Measure.kg,
            rate: 190,
          },
        ],
      })
      .expect(400);

    const poRes = await request(app.getHttpServer())
      .post('/api/v1/masters/purchase-orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        poDate: '2026-12-30',
        supplierId,
        supplierName: `Sync Supplier ${suffix}`,
        crossingTransport: 'SRS Crossing',
        items: [
          {
            fabricMasterId: fabricId,
            fabricName: `Sync Fabric ${suffix}`,
            mediaAssetId: mediaId,
            qty: 20,
            unit: Measure.kg,
            rate: 190,
          },
        ],
      })
      .expect(201);

    const poId = poRes.body.data.id;
    createdPoIds.push(poId);
    expect(poRes.body.data.crossingTransport).toBe('SRS Crossing');
    expect(poRes.body.data.items[0].mediaAssetId).toBe(mediaId);
    expect(poRes.body.data.items[0].imageUrl).toContain(mediaId);

    // MediaAsset referenced by PO item cannot be deleted
    const delInUse = await request(app.getHttpServer())
      .delete(`/api/v1/uploads/${mediaId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(409);
    expect(delInUse.body.code).toBe('MEDIA_IN_USE');

    // Clear item media reference via PATCH and verify asset can now be deleted
    await request(app.getHttpServer())
      .patch(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        crossingTransport: null,
        items: [
          {
            fabricMasterId: fabricId,
            fabricName: `Sync Fabric ${suffix}`,
            qty: 20,
            unit: Measure.kg,
            rate: 190,
          },
        ],
      })
      .expect(200);

    const poUpdated = await request(app.getHttpServer())
      .get(`/api/v1/masters/purchase-orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(poUpdated.body.data.crossingTransport).toBeNull();
    expect(poUpdated.body.data.items[0].mediaAssetId).toBeNull();

    await request(app.getHttpServer())
      .delete(`/api/v1/uploads/${mediaId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });
});
