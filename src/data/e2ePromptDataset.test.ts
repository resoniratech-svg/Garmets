import { describe, expect, it } from 'vitest'
import { addInward, confirmStep, createProduction, receive, recordReceipt, returnBalance, saveMaterial, saveStyle, sendToUnit, submitWork } from './api'
import { EMPTY_FORM, emptyCharges } from './constants'
import { bomPerPiece, costBreakdown, fabricSummaries, finishedGoods, finishedQty, rawMaterial } from './derived'
import type { DB, WorkForm } from './types'

const freshDb = (): DB => ({
  inwards: [],
  productions: [],
  styles: [],
  materials: [],
  nextInward: 1,
  nextProduction: 1,
  nextIssue: 100,
  version: 6,
})

const wf = (p: Partial<WorkForm>): WorkForm => ({ ...EMPTY_FORM, ...p })

describe('End-to-End Prompt Dataset Execution (Parts 1–10)', () => {
  it('executes all 4 inwards, 8 materials, 3 styles, and all 3 productions through dispatch & stock reconciliation', () => {
    const db = freshDb()

    // PART 1: 4 Fabric Inwards
    const inKg1 = addInward(db, {
      grd: '2026-12-01',
      no: 'INW-KG-001',
      supplier: 'Sri Lakshmi Textiles',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      lot: 6,
      billNo: 'B-KG-001',
      billDate: '2026-12-01',
      billAmount: 49000,
      billUnit: 'kg',
      billQty: 500,
      fabrics: [{ id: 'f1', name: 'Cotton', price: 98, gsm: '150', width: '58 Inches' }],
      pieces: [
        { fabricId: 'f1', type: 'Lump', qty: 100, parcelNo: 'P001' },
        { fabricId: 'f1', type: 'Lump', qty: 25, parcelNo: 'P002' },
        { fabricId: 'f1', type: 'Lump', qty: 25, parcelNo: 'P003' },
        { fabricId: 'f1', type: 'Lump', qty: 50, parcelNo: 'P004' },
        { fabricId: 'f1', type: 'Roll', qty: 200, parcelNo: 'P005' },
        { fabricId: 'f1', type: 'Roll', qty: 100, parcelNo: 'P006' },
      ],
    })
    const inKg2 = addInward(db, {
      grd: '2026-12-03',
      no: 'INW-KG-002',
      supplier: 'Balaji Fabrics',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      lot: 6,
      billNo: 'B-KG-002',
      billDate: '2026-12-03',
      billAmount: 53400,
      billUnit: 'kg',
      billQty: 600,
      fabrics: [{ id: 'f2', name: 'Cotton', price: 89, gsm: '150', width: '58 Inches' }],
      pieces: [
        { fabricId: 'f2', type: 'Lump', qty: 100, parcelNo: 'P001' },
        { fabricId: 'f2', type: 'Lump', qty: 100, parcelNo: 'P002' },
        { fabricId: 'f2', type: 'Lump', qty: 100, parcelNo: 'P003' },
        { fabricId: 'f2', type: 'Lump', qty: 100, parcelNo: 'P004' },
        { fabricId: 'f2', type: 'Lump', qty: 100, parcelNo: 'P005' },
        { fabricId: 'f2', type: 'Roll', qty: 100, parcelNo: 'P006' },
      ],
    })
    const inMtr1 = addInward(db, {
      grd: '2026-12-05',
      no: 'INW-MTR-001',
      supplier: 'Royal Cotton Traders',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      lot: 3,
      billNo: 'B-MTR-001',
      billDate: '2026-12-05',
      billAmount: 50400,
      billUnit: 'm',
      billQty: 1200,
      fabrics: [{ id: 'f3', name: 'Cotton', price: 42, gsm: '150', width: '58 Inches' }],
      pieces: [
        { fabricId: 'f3', type: 'Roll', qty: 500, parcelNo: 'R001' },
        { fabricId: 'f3', type: 'Roll', qty: 400, parcelNo: 'R002' },
        { fabricId: 'f3', type: 'Roll', qty: 300, parcelNo: 'R003' },
      ],
    })
    const inMtr2 = addInward(db, {
      grd: '2026-12-07',
      no: 'INW-MTR-002',
      supplier: 'Venkateswara Textiles',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      lot: 3,
      billNo: 'B-MTR-002',
      billDate: '2026-12-07',
      billAmount: 38000,
      billUnit: 'm',
      billQty: 1000,
      fabrics: [{ id: 'f4', name: 'Cotton', price: 38, gsm: '150', width: '58 Inches' }],
      pieces: [
        { fabricId: 'f4', type: 'Roll', qty: 400, parcelNo: 'R001' },
        { fabricId: 'f4', type: 'Roll', qty: 300, parcelNo: 'R002' },
        { fabricId: 'f4', type: 'Roll', qty: 300, parcelNo: 'R003' },
      ],
    })

    // PART 2: Raw Material Inventory
    saveMaterial(db, { name: 'Shirt Buttons', unit: 'gross', rate: 120 })
    saveMaterial(db, { name: 'Sewing Thread', unit: 'kg', rate: 300 })
    saveMaterial(db, { name: 'Collar Fusing', unit: 'm', rate: 15 })
    saveMaterial(db, { name: 'Main Label', unit: 'pcs', rate: 2 })
    saveMaterial(db, { name: 'Size Label', unit: 'pcs', rate: 1 })
    saveMaterial(db, { name: 'Wash Care Label', unit: 'pcs', rate: 1 })
    saveMaterial(db, { name: 'Packing Cover', unit: 'pcs', rate: 2 })
    saveMaterial(db, { name: 'Carton Box', unit: 'pcs', rate: 40 })

    // PART 3, 4, 5: Style Master, BOM, Process Charges
    const formalBom = [
      { item: 'Shirt Buttons', qtyPerPiece: 6, consumeUnit: 'pcs', unit: 'gross', conversionFactor: 144, rate: 120 },
      { item: 'Sewing Thread', qtyPerPiece: 20, consumeUnit: 'g', unit: 'kg', conversionFactor: 1000, rate: 300 },
      { item: 'Collar Fusing', qtyPerPiece: 0.2, unit: 'm', rate: 15 },
      { item: 'Main Label', qtyPerPiece: 1, unit: 'pcs', rate: 2 },
      { item: 'Size Label', qtyPerPiece: 1, unit: 'pcs', rate: 1 },
      { item: 'Wash Care Label', qtyPerPiece: 1, unit: 'pcs', rate: 1 },
      { item: 'Packing Cover', qtyPerPiece: 1, unit: 'pcs', rate: 2 },
    ]
    expect(bomPerPiece(formalBom)).toBe(20)

    const tshirtBom = [
      { item: 'Sewing Thread', qtyPerPiece: 15, consumeUnit: 'g', unit: 'kg', conversionFactor: 1000, rate: 300 },
      { item: 'Main Label', qtyPerPiece: 1, unit: 'pcs', rate: 2 },
      { item: 'Size Label', qtyPerPiece: 1, unit: 'pcs', rate: 1 },
      { item: 'Wash Care Label', qtyPerPiece: 1, unit: 'pcs', rate: 1 },
      { item: 'Packing Cover', qtyPerPiece: 1, unit: 'pcs', rate: 2 },
    ]
    expect(bomPerPiece(tshirtBom)).toBe(10.5)

    const baseCharges = { ...emptyCharges(), cutting: 5, stitching: 35, printing: 8, embroidery: 5, washing: 10, checking: 3, steamIron: 3, packing: 2 }

    const ms001 = saveStyle(db, {
      styleName: "Men's Formal Shirt",
      styleNo: 'MS-001',
      styleNoRevised: '',
      product: 'Shirt',
      sleeves: 'Full',
      fabric: 'Cotton',
      gsm: '150',
      width: '58 Inches',
      pattern: 'Formal Collar · Single Pocket · Regular Fit',
      status: 'Regular',
      defaultMethod: 'inHouse',
      inHousePerPiece: 1.3,
      outsidePerPiece: 1.6,
      sizeGroups: [
        { id: 'sg1', label: 'S / M', sizes: ['S', 'M'], fabricPerPiece: 1.25 },
        { id: 'sg2', label: 'L / XL / 2XL', sizes: ['L', 'XL', '2XL'], fabricPerPiece: 1.3 },
        { id: 'sg3', label: '3XL / 4XL / 5XL', sizes: ['3XL', '4XL', '5XL'], fabricPerPiece: 1.4 },
      ],
      bom: formalBom.map((b, i) => ({ ...b, id: `fb${i}` })),
      charges: baseCharges,
    })
    saveStyle(db, {
      styleName: "Men's Casual Shirt",
      styleNo: 'MS-002',
      styleNoRevised: '',
      product: 'Shirt',
      sleeves: 'Half',
      fabric: 'Cotton',
      gsm: '150',
      width: '58 Inches',
      pattern: 'Regular Fit',
      status: 'Regular',
      sizeGroups: [{ id: 'sgc', label: 'S–2XL', sizes: ['S', 'M', 'L', 'XL', '2XL'], fabricPerPiece: 1.25 }],
      bom: formalBom.map((b, i) => ({ ...b, id: `cb${i}` })),
      charges: baseCharges,
    })
    saveStyle(db, {
      styleName: "Men's T-Shirt",
      styleNo: 'MT-001',
      styleNoRevised: '',
      product: 'T-shirt',
      sleeves: 'Half',
      fabric: 'Cotton',
      gsm: '180',
      width: '60 Inches',
      pattern: 'Regular Fit',
      status: 'Regular',
      sizeGroups: [{ id: 'sgt', label: 'S–2XL', sizes: ['S', 'M', 'L', 'XL', '2XL'], fabricPerPiece: 0.25 }],
      bom: tshirtBom.map((b, i) => ({ ...b, id: `tb${i}` })),
      charges: baseCharges,
    })

    const allStages = ['cutting', 'stitching', 'printing', 'embroidery', 'washing', 'checking', 'steam', 'packing', 'dispatch'] as const
    const runStages = (
      pId: string,
      stages: { unit: (typeof allStages)[number]; rec: number; good: number; rej: number; jobWorker?: string }[],
      packedSizes: { size: string; pcs: number }[],
      dispatch: { dispatchNo: string; customer: string; cartons: number; dispatchDate: string },
    ) => {
      for (const st of stages) {
        sendToUnit(db, pId, st.unit, {
          issuedQty: st.rec,
          doneBy: st.jobWorker ? 'jobWorker' : 'own',
          jobWorker: st.jobWorker,
        })
        receive(db, pId, st.unit)
        if (st.jobWorker) {
          recordReceipt(db, pId, st.unit, { date: '2026-12-15', received: st.good, rejected: st.rej })
        }
        const grid = st.unit === 'packing' ? packedSizes.map((s) => ({ colour: 'White', size: s.size, pcs: s.pcs })) : undefined
        submitWork(
          db,
          pId,
          st.unit,
          wf({
            receivedQty: String(st.rec),
            prodQty: String(st.good),
            rejectedQty: String(st.rej),
            processDate: dispatch.dispatchDate,
            ...(st.unit === 'dispatch' ? { dispatchInfo: dispatch } : {}),
          }),
          grid,
        )
        confirmStep(db, pId)
      }
    }

    // PART 6: Production 1 – PRD-KG-001
    const prd1 = createProduction(db, {
      no: 'PRD-KG-001',
      productionType: 'woven',
      manufacturingMethod: 'inHouse',
      measure: 'kg',
      sizeGroups: ms001.sizeGroups,
      takes: [
        { inwardId: inKg1.id, pieceId: inKg1.pieces[0].id, qty: 100 },
        { inwardId: inKg1.id, pieceId: inKg1.pieces[1].id, qty: 25 },
        { inwardId: inKg1.id, pieceId: inKg1.pieces[2].id, qty: 25 },
        { inwardId: inKg1.id, pieceId: inKg1.pieces[3].id, qty: 50 },
        { inwardId: inKg1.id, pieceId: inKg1.pieces[4].id, qty: 50 },
        { inwardId: inKg2.id, pieceId: inKg2.pieces[0].id, qty: 100 },
        { inwardId: inKg2.id, pieceId: inKg2.pieces[1].id, qty: 100 },
        { inwardId: inKg2.id, pieceId: inKg2.pieces[2].id, qty: 50 },
      ],
      style: {
        masterId: ms001.id,
        styleName: "Men's Formal Shirt",
        styleId: 'MS-001',
        product: 'Shirt',
        gender: 'Men',
        model: 'Regular',
        boxMode: '39',
        status: 'Regular',
        sleeves: 'Full',
        fabric: 'Cotton',
        gsm: '150',
        width: '58 Inches',
      },
      bom: formalBom,
      charges: baseCharges,
      units: [...allStages],
    })
    sendToUnit(db, prd1.id, 'cutting', { doneBy: 'own' })
    receive(db, prd1.id, 'cutting')
    submitWork(
      db,
      prd1.id,
      'cutting',
      wf({
        laySize: 'S, M, L, XL, 2XL, 3XL, 4XL, 5XL',
        prodQty: '400',
        consumed: '440',
        reusableLeftover: '40',
        scrapWastage: '20',
        wastage: '20',
        cuttingBatches: [
          { id: '1', batchNo: 'S', sizeGroup: 'S', sizes: 'S', pieces: 60, consumed: 66, scrapWastage: 3, reusableLeftover: 6 },
          { id: '2', batchNo: 'M', sizeGroup: 'M', sizes: 'M', pieces: 80, consumed: 88, scrapWastage: 4, reusableLeftover: 8 },
          { id: '3', batchNo: 'L', sizeGroup: 'L', sizes: 'L', pieces: 100, consumed: 110, scrapWastage: 5, reusableLeftover: 10 },
          { id: '4', batchNo: 'XL', sizeGroup: 'XL', sizes: 'XL', pieces: 80, consumed: 88, scrapWastage: 4, reusableLeftover: 8 },
          { id: '5', batchNo: '2XL', sizeGroup: '2XL', sizes: '2XL', pieces: 50, consumed: 55, scrapWastage: 2.5, reusableLeftover: 5 },
          { id: '6', batchNo: '3XL', sizeGroup: '3XL', sizes: '3XL', pieces: 20, consumed: 22, scrapWastage: 1, reusableLeftover: 2 },
          { id: '7', batchNo: '4XL', sizeGroup: '4XL', sizes: '4XL', pieces: 5, consumed: 5.5, scrapWastage: 0.25, reusableLeftover: 0.5 },
          { id: '8', batchNo: '5XL', sizeGroup: '5XL', sizes: '5XL', pieces: 5, consumed: 5.5, scrapWastage: 0.25, reusableLeftover: 0.5 },
        ],
      }),
    )
    confirmStep(db, prd1.id)
    expect(rawMaterial(db, prd1).avgConsumptionPerPiece).toBe(1.1)
    expect(rawMaterial(db, prd1).wastagePct).toBe(4)
    expect(costBreakdown(db, prd1).avgRate).toBe(93.5)
    expect(costBreakdown(db, prd1).fabric).toBe(43010)
    returnBalance(db, prd1.id, 40, 'Lump')

    runStages(
      prd1.id,
      [
        { unit: 'stitching', rec: 400, good: 398, rej: 2 },
        { unit: 'printing', rec: 398, good: 398, rej: 0 },
        { unit: 'embroidery', rec: 398, good: 398, rej: 0 },
        { unit: 'washing', rec: 398, good: 396, rej: 2 },
        { unit: 'checking', rec: 396, good: 390, rej: 6 },
        { unit: 'steam', rec: 390, good: 390, rej: 0 },
        { unit: 'packing', rec: 390, good: 390, rej: 0 },
        { unit: 'dispatch', rec: 390, good: 390, rej: 0 },
      ],
      [
        { size: 'S', pcs: 58 },
        { size: 'M', pcs: 78 },
        { size: 'L', pcs: 98 },
        { size: 'XL', pcs: 78 },
        { size: '2XL', pcs: 48 },
        { size: '3XL', pcs: 20 },
        { size: '4XL', pcs: 5 },
        { size: '5XL', pcs: 5 },
      ],
      { dispatchNo: 'DSP-001', customer: 'ABC Garments Wholesale', cartons: 10, dispatchDate: '2026-12-17' },
    )
    const c1 = costBreakdown(db, prd1)
    expect(c1.pieces).toBe(390)
    expect(c1.fabric).toBe(43010)
    expect(c1.bomTotal).toBe(7800)
    expect(c1.chargesTotal).toBe(27690)
    expect(c1.total).toBe(78500)
    expect(c1.perPiece).toBe(201.28)

    // PART 7: Production 2 – PRD-MTR-001
    const prd2 = createProduction(db, {
      no: 'PRD-MTR-001',
      productionType: 'woven',
      manufacturingMethod: 'inHouse',
      measure: 'm',
      sizeGroups: ms001.sizeGroups,
      takes: [
        { inwardId: inMtr1.id, pieceId: inMtr1.pieces[0].id, qty: 300 },
        { inwardId: inMtr2.id, pieceId: inMtr2.pieces[0].id, qty: 300 },
      ],
      style: {
        masterId: ms001.id,
        styleName: "Men's Formal Shirt",
        styleId: 'MS-001',
        product: 'Shirt',
        gender: 'Men',
        model: 'Regular',
        boxMode: '40',
        status: 'Regular',
        sleeves: 'Full',
        fabric: 'Cotton',
        gsm: '150',
        width: '58 Inches',
      },
      bom: formalBom,
      charges: baseCharges,
      units: [...allStages],
    })
    sendToUnit(db, prd2.id, 'cutting', { doneBy: 'own' })
    receive(db, prd2.id, 'cutting')
    submitWork(
      db,
      prd2.id,
      'cutting',
      wf({ laySize: 'S, M, L, XL, 2XL, 3XL, 4XL, 5XL', prodQty: '400', consumed: '520', reusableLeftover: '50', scrapWastage: '30', wastage: '30' }),
    )
    confirmStep(db, prd2.id)
    expect(rawMaterial(db, prd2).avgConsumptionPerPiece).toBe(1.3)
    expect(rawMaterial(db, prd2).wastagePct).toBe(5)
    expect(costBreakdown(db, prd2).avgRate).toBe(40)
    expect(costBreakdown(db, prd2).fabric).toBe(22000)
    returnBalance(db, prd2.id, 50, 'Roll')

    runStages(
      prd2.id,
      [
        { unit: 'stitching', rec: 400, good: 400, rej: 0 },
        { unit: 'printing', rec: 400, good: 400, rej: 0 },
        { unit: 'embroidery', rec: 400, good: 400, rej: 0 },
        { unit: 'washing', rec: 400, good: 398, rej: 2 },
        { unit: 'checking', rec: 398, good: 395, rej: 3 },
        { unit: 'steam', rec: 395, good: 395, rej: 0 },
        { unit: 'packing', rec: 395, good: 395, rej: 0 },
        { unit: 'dispatch', rec: 395, good: 395, rej: 0 },
      ],
      [
        { size: 'S', pcs: 50 },
        { size: 'M', pcs: 80 },
        { size: 'L', pcs: 98 },
        { size: 'XL', pcs: 78 },
        { size: '2XL', pcs: 59 },
        { size: '3XL', pcs: 20 },
        { size: '4XL', pcs: 5 },
        { size: '5XL', pcs: 5 },
      ],
      { dispatchNo: 'DSP-002', customer: 'XYZ Clothing Stores', cartons: 10, dispatchDate: '2026-12-17' },
    )
    const c2 = costBreakdown(db, prd2)
    expect(c2.pieces).toBe(395)
    expect(c2.fabric).toBe(22000)
    expect(c2.total).toBe(57945)
    expect(c2.perPiece).toBe(146.7)

    // PART 8: Production 3 – PRD-OUT-001 (Outside Job Work Stitching @ ₹45/pc)
    const outCharges = { ...baseCharges, stitching: 45 }
    const prd3 = createProduction(db, {
      no: 'PRD-OUT-001',
      productionType: 'woven',
      manufacturingMethod: 'outside',
      measure: 'm',
      sizeGroups: ms001.sizeGroups,
      takes: [
        { inwardId: inMtr1.id, pieceId: inMtr1.pieces[0].id, qty: 200 },
        { inwardId: inMtr1.id, pieceId: inMtr1.pieces[1].id, qty: 50 },
        { inwardId: inMtr2.id, pieceId: inMtr2.pieces[0].id, qty: 100 },
        { inwardId: inMtr2.id, pieceId: inMtr2.pieces[1].id, qty: 150 },
      ],
      style: {
        masterId: ms001.id,
        styleName: "Men's Formal Shirt",
        styleId: 'MS-001',
        product: 'Shirt',
        gender: 'Men',
        model: 'Regular',
        boxMode: '39',
        status: 'Regular',
        sleeves: 'Full',
        fabric: 'Cotton',
        gsm: '150',
        width: '58 Inches',
      },
      bom: formalBom,
      charges: outCharges,
      units: [...allStages],
    })
    sendToUnit(db, prd3.id, 'cutting', { doneBy: 'own' })
    receive(db, prd3.id, 'cutting')
    submitWork(
      db,
      prd3.id,
      'cutting',
      wf({ laySize: 'S, M, L, XL, 2XL', prodQty: '275', consumed: '440', reusableLeftover: '30', scrapWastage: '30', wastage: '30' }),
    )
    confirmStep(db, prd3.id)
    expect(rawMaterial(db, prd3).avgConsumptionPerPiece).toBe(1.6)
    expect(rawMaterial(db, prd3).wastagePct).toBe(6)
    expect(costBreakdown(db, prd3).fabric).toBe(18800)
    returnBalance(db, prd3.id, 30, 'Roll')

    runStages(
      prd3.id,
      [
        { unit: 'stitching', rec: 275, good: 273, rej: 2, jobWorker: 'Sri Venkateswara Job Works' },
        { unit: 'printing', rec: 273, good: 273, rej: 0 },
        { unit: 'embroidery', rec: 273, good: 273, rej: 0 },
        { unit: 'washing', rec: 273, good: 272, rej: 1 },
        { unit: 'checking', rec: 272, good: 270, rej: 2 },
        { unit: 'steam', rec: 270, good: 270, rej: 0 },
        { unit: 'packing', rec: 270, good: 270, rej: 0 },
        { unit: 'dispatch', rec: 270, good: 270, rej: 0 },
      ],
      [
        { size: 'S', pcs: 40 },
        { size: 'M', pcs: 60 },
        { size: 'L', pcs: 70 },
        { size: 'XL', pcs: 60 },
        { size: '2XL', pcs: 40 },
      ],
      { dispatchNo: 'DSP-003', customer: 'Sri Sai Clothing', cartons: 7, dispatchDate: '2026-12-17' },
    )
    const c3 = costBreakdown(db, prd3)
    expect(c3.pieces).toBe(270)
    expect(c3.fabric).toBe(18800)
    expect(c3.chargesPerPiece).toBe(81)
    expect(c3.total).toBe(46070)
    expect(c3.perPiece).toBe(170.63)

    // PART 10: Expected Inventory Balances (KG & Meter completely separate)
    const sum = fabricSummaries(db)
    const kgStock = sum.find((s) => s.key === 'kg:cotton')!
    const mStock = sum.find((s) => s.key === 'm:cotton')!
    expect(kgStock.left).toBe(640) // 1100 - 500 + 40
    expect(mStock.left).toBe(1180) // 2200 - 600 - 500 + 50 + 30

    // All 3 productions closed & dispatched; finished goods in hand = 0
    expect(prd1.closedAt).toBeTruthy()
    expect(prd2.closedAt).toBeTruthy()
    expect(prd3.closedAt).toBeTruthy()
    expect(finishedQty(db, "Men's Formal Shirt / MS-001", 'White', 'L')).toBe(0)
    expect(finishedGoods(db)[0].packed).toEqual({ S: 148, M: 218, L: 266, XL: 216, '2XL': 147, '3XL': 40, '4XL': 10, '5XL': 10 })
    expect(finishedGoods(db)[0].dispatched).toEqual({ S: 148, M: 218, L: 266, XL: 216, '2XL': 147, '3XL': 40, '4XL': 10, '5XL': 10 })
  })
})
