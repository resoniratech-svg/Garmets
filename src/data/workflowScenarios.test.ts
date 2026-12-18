import { describe, expect, it } from 'vitest'
import { addInward, confirmStep, createProduction, receive, recordReceipt, returnBalance, saveStyle, sendToUnit, submitWork } from './api'
import { EMPTY_FORM, emptyCharges, emptyProcessCharges } from './constants'
import {
  bomPerPiece,
  bomRowAmount,
  costBreakdown,
  estimatePieces,
  fabricSummaries,
  finishedGoods,
  finishedQty,
  jobWorkPending,
  rawMaterial,
  styleConsumptionForMethod,
} from './derived'
import type { DB, WorkForm } from './types'

const emptyDb = (): DB => ({
  inwards: [],
  productions: [],
  styles: [],
  nextInward: 1,
  nextProduction: 1,
  nextIssue: 100,
  version: 6,
})

const wform = (patch: Partial<WorkForm>): WorkForm => ({ ...EMPTY_FORM, ...patch })

describe('Garment Manufacturing ERP – All 9 Validation Scenarios', () => {
  it('Scenario 1: Multiple inward fabric selection calculates weighted average of allocated quantities only', () => {
    const db = emptyDb()
    const in1 = addInward(db, {
      grd: '2026-12-01',
      no: 'INW-1',
      supplier: 'Supplier A',
      supplierLocation: 'Tiruppur',
      transport: '',
      lrNo: '',
      lot: 4,
      billNo: 'B1',
      billDate: '2026-12-01',
      billAmount: 49000,
      billUnit: 'kg',
      billQty: 500,
      fabrics: [{ id: 'f1', name: 'Dot Net', price: 98, colour: 'Navy', gsm: '180', width: '58"' }],
      pieces: [{ fabricId: 'f1', type: 'Lump', qty: 500, parcelNo: 'P1' }],
    })
    const in2 = addInward(db, {
      grd: '2026-12-02',
      no: 'INW-2',
      supplier: 'Supplier B',
      supplierLocation: 'Surat',
      transport: '',
      lrNo: '',
      lot: 5,
      billNo: 'B2',
      billDate: '2026-12-02',
      billAmount: 53400,
      billUnit: 'kg',
      billQty: 600,
      fabrics: [{ id: 'f2', name: 'Dot Net', price: 89, colour: 'Navy', gsm: '180', width: '58"' }],
      pieces: [{ fabricId: 'f2', type: 'Roll', qty: 600, parcelNo: 'P2' }],
    })

    const p = createProduction(db, {
      productionType: 'knitted',
      measure: 'kg',
      takes: [
        { inwardId: in1.id, pieceId: in1.pieces[0].id, qty: 250 },
        { inwardId: in2.id, pieceId: in2.pieces[0].id, qty: 250 },
      ],
      style: {
        styleName: 'TRN 1000',
        styleId: 'TRN 1000',
        product: 'T-shirt',
        gender: 'Men',
        model: 'Regular',
        boxMode: '20',
        status: 'Regular',
        sleeves: 'Half',
        fabric: 'Dot Net',
      },
      bom: [],
      charges: emptyCharges(),
      units: ['cutting', 'stitching', 'packing', 'dispatch'],
    })

    const c = costBreakdown(db, p)
    // (250*98 + 250*89) / 500 = 93.50/kg; 500 * 93.50 = 46,750
    expect(c.issued).toBe(500)
    expect(c.avgRate).toBe(93.5)
    expect(c.fabric).toBe(46750)
    expect(p.takes).toHaveLength(2)
    expect(p.takes[0].inwardId).toBe(in1.id)
    expect(p.takes[1].inwardId).toBe(in2.id)

    const stock = fabricSummaries(db).find((s) => s.fabric === 'Dot Net')!
    expect(stock.received).toBe(1100)
    expect(stock.used).toBe(500)
    expect(stock.left).toBe(600)
  })

  it('Scenario 2: KG-based production completes cutting and calculates per-piece cost', () => {
    const db = emptyDb()
    const inw = addInward(db, {
      grd: '2026-12-01',
      no: 'INW-KG',
      supplier: 'Mill 1',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      billNo: 'K1',
      billDate: '2026-12-01',
      billAmount: 40000,
      billUnit: 'kg',
      billQty: 200,
      fabrics: [{ id: 'f1', name: 'Imported Lycra', price: 200 }],
      pieces: [{ fabricId: 'f1', type: 'Roll', qty: 200 }],
    })
    const p = createProduction(db, {
      productionType: 'knitted',
      measure: 'kg',
      takes: [{ inwardId: inw.id, pieceId: inw.pieces[0].id, qty: 100 }],
      style: {
        styleName: 'Sprit',
        styleId: 'T 553',
        product: 'Cargo Lower',
        gender: 'Men',
        model: 'Regular',
        boxMode: '20',
        status: 'Regular',
        sleeves: 'N/A',
        fabric: 'Imported Lycra',
      },
      bom: [{ item: 'Elastic', qtyPerPiece: 1, unit: 'm', rate: 5 }],
      charges: { ...emptyCharges(), cutting: 3, stitching: 12 },
      units: ['cutting', 'stitching', 'packing', 'dispatch'],
    })

    sendToUnit(db, p.id, 'cutting', { doneBy: 'own' })
    receive(db, p.id, 'cutting')
    submitWork(
      db,
      p.id,
      'cutting',
      wform({ prodQty: '200', consumed: '95', scrapWastage: '5', wastage: '5', reusableLeftover: '0' }),
    )
    confirmStep(db, p.id)

    const rm = rawMaterial(db, p)
    expect(rm.avgConsumptionPerPiece).toBe(0.475)
    expect(rm.wastagePct).toBe(5)

    const c = costBreakdown(db, p)
    // Fabric: 100*200 = 20,000 / 200 = 100/pc; BOM = 5/pc; Charges = 15/pc -> 120/pc
    expect(c.fabricPerPiece).toBe(100)
    expect(c.bomPerPiece).toBe(5)
    expect(c.chargesPerPiece).toBe(15)
    expect(c.perPiece).toBe(120)
  })

  it('Scenario 3: Meter-based production keeps KG and Meter calculations strictly separate', () => {
    const db = emptyDb()
    const inwM = addInward(db, {
      grd: '2026-12-01',
      no: 'INW-M',
      supplier: 'Woven Mill',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      billNo: 'M1',
      billDate: '2026-12-01',
      billAmount: 45000,
      billUnit: 'm',
      billQty: 450,
      fabrics: [{ id: 'fm', name: 'DOL-Dobby', price: 100 }],
      pieces: [{ fabricId: 'fm', type: 'Lump', qty: 450, altQty: 90, altMeasure: 'kg' }],
    })
    const inwKg = addInward(db, {
      grd: '2026-12-01',
      no: 'INW-K',
      supplier: 'Knit Mill',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      billNo: 'K1',
      billDate: '2026-12-01',
      billAmount: 18000,
      billUnit: 'kg',
      billQty: 100,
      fabrics: [{ id: 'fk', name: 'DOL-Dobby', price: 180 }],
      pieces: [{ fabricId: 'fk', type: 'Roll', qty: 100 }],
    })

    // Cannot take a kg piece into a meter production
    expect(() =>
      createProduction(db, {
        productionType: 'woven',
        measure: 'm',
        takes: [{ inwardId: inwKg.id, pieceId: inwKg.pieces[0].id, qty: 50 }],
        style: {
          styleName: 'Urban',
          styleId: 'S 100',
          product: 'Shirt',
          gender: 'Men',
          model: 'Slim Fit',
          boxMode: '20',
          status: 'Regular',
          sleeves: 'Full',
          fabric: 'DOL-Dobby',
        },
        bom: [],
        charges: emptyCharges(),
        units: ['cutting', 'dispatch'],
      }),
    ).toThrow(/Kgs pieces only or Meters pieces only/i)

    // Cannot attach a per_kg process charge on a meter production
    const badProc = emptyProcessCharges().map((pc) => (pc.key === 'washing' ? { ...pc, rate: 10, basis: 'per_kg' as const } : pc))
    expect(() =>
      createProduction(db, {
        productionType: 'woven',
        measure: 'm',
        takes: [{ inwardId: inwM.id, pieceId: inwM.pieces[0].id, qty: 450 }],
        style: {
          styleName: 'Urban',
          styleId: 'S 100',
          product: 'Shirt',
          gender: 'Men',
          model: 'Slim Fit',
          boxMode: '20',
          status: 'Regular',
          sleeves: 'Full',
          fabric: 'DOL-Dobby',
        },
        bom: [],
        charges: emptyCharges(),
        processCharges: badProc,
        units: ['cutting', 'dispatch'],
      }),
    ).toThrow(/Cannot use Per KG charge on a Meter production/i)

    // Valid meter production with per_m washing charge
    const okProc = emptyProcessCharges().map((pc) => (pc.key === 'washing' ? { ...pc, rate: 2, basis: 'per_m' as const } : pc))
    const p = createProduction(db, {
      productionType: 'woven',
      measure: 'm',
      takes: [{ inwardId: inwM.id, pieceId: inwM.pieces[0].id, qty: 450 }],
      style: {
        styleName: 'Urban',
        styleId: 'S 100',
        product: 'Shirt',
        gender: 'Men',
        model: 'Slim Fit',
        boxMode: '20',
        status: 'Regular',
        sleeves: 'Full',
        fabric: 'DOL-Dobby',
      },
      bom: [],
      charges: emptyCharges(),
      processCharges: okProc,
      units: ['cutting', 'washing', 'dispatch'],
    })
    sendToUnit(db, p.id, 'cutting', { doneBy: 'own' })
    receive(db, p.id, 'cutting')
    submitWork(db, p.id, 'cutting', wform({ prodQty: '300', consumed: '440', scrapWastage: '10', wastage: '10', reusableLeftover: '0' }))
    confirmStep(db, p.id)

    const c = costBreakdown(db, p)
    // Fabric: 450*100 = 45,000; Washing: 450*2 = 900 -> Total 45,900 / 300 = 153/pc
    expect(c.fabric).toBe(45000)
    expect(c.chargesTotal).toBe(900)
    expect(c.perPiece).toBe(153)
  })

  it('Scenario 4: Configurable size groups and size-wise cutting batches under one production', () => {
    const db = emptyDb()
    const st = saveStyle(db, {
      styleName: 'Formal Shirt',
      styleNo: 'FS-101',
      styleNoRevised: '',
      product: 'Shirt',
      sleeves: 'Full',
      fabric: 'Poplin',
      pattern: 'Solid',
      status: 'Regular',
      sizeGroups: [
        { id: 'g1', label: '20/22/24', sizes: ['20', '22', '24'], fabricPerPiece: 1.0 },
        { id: 'g2', label: '26/28/30', sizes: ['26', '28', '30'], fabricPerPiece: 1.2 },
        { id: 'g3', label: '2XL-5XL', sizes: ['2XL', '3XL', '4XL', '5XL'], fabricPerPiece: 1.5 },
      ],
      bom: [],
      charges: emptyCharges(),
    })
    expect(st.sizeGroups).toHaveLength(3)

    const inw = addInward(db, {
      grd: '2026-12-01',
      no: 'INW-S',
      supplier: 'S1',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      billNo: 'S1',
      billDate: '2026-12-01',
      billAmount: 37000,
      billUnit: 'm',
      billQty: 370,
      fabrics: [{ id: 'f', name: 'Poplin', price: 100 }],
      pieces: [{ fabricId: 'f', type: 'Roll', qty: 370 }],
    })
    const p = createProduction(db, {
      productionType: 'woven',
      measure: 'm',
      sizeGroups: st.sizeGroups,
      takes: [{ inwardId: inw.id, pieceId: inw.pieces[0].id, qty: 370 }],
      style: {
        masterId: st.id,
        styleName: st.styleName,
        styleId: st.styleNo,
        product: st.product,
        gender: 'Men',
        model: 'Regular',
        boxMode: '10',
        status: 'Regular',
        sleeves: 'Full',
        fabric: 'Poplin',
      },
      bom: [],
      charges: emptyCharges(),
      units: ['cutting', 'dispatch'],
    })

    sendToUnit(db, p.id, 'cutting', { doneBy: 'own' })
    receive(db, p.id, 'cutting')
    submitWork(
      db,
      p.id,
      'cutting',
      wform({
        laySize: '20, 22, 24, 26, 28, 30, 2XL, 3XL',
        prodQty: '300',
        consumed: '360',
        scrapWastage: '10',
        wastage: '10',
        reusableLeftover: '0',
        cuttingBatches: [
          { id: 'b1', batchNo: 'B-1', sizeGroup: '20/22/24', sizes: '20, 22, 24', pieces: 100, consumed: 100, scrapWastage: 2, reusableLeftover: 0 },
          { id: 'b2', batchNo: 'B-2', sizeGroup: '26/28/30', sizes: '26, 28, 30', pieces: 100, consumed: 120, scrapWastage: 3, reusableLeftover: 0 },
          { id: 'b3', batchNo: 'B-3', sizeGroup: '2XL-5XL', sizes: '2XL, 3XL', pieces: 100, consumed: 140, scrapWastage: 5, reusableLeftover: 0 },
        ],
      }),
    )
    confirmStep(db, p.id)

    expect(p.sizeGroups).toHaveLength(3)
    expect(rawMaterial(db, p).avgConsumptionPerPiece).toBe(1.2)
    expect(costBreakdown(db, p).pieces).toBe(300)
  })

  it('Scenario 5: BOM raw materials with Gross (144) and Dozen (12) unit conversions', () => {
    // 7 buttons/shirt priced at ₹144/gross (144 pcs) -> ₹7.00/pc
    const buttons = { item: 'Buttons', qtyPerPiece: 7, consumeUnit: 'pcs', unit: 'gross', rate: 144 }
    expect(bomRowAmount(buttons)).toBe(7)

    // 6 pcs label priced at ₹24/dozen (12 pcs) -> ₹12.00/pc
    const labels = { item: 'Labels', qtyPerPiece: 6, consumeUnit: 'pcs', unit: 'dozen', rate: 24 }
    expect(bomRowAmount(labels)).toBe(12)

    // Collar fusing 0.25m @ ₹40/m -> ₹10/pc; Thread 0.02 cone @ ₹60/cone -> ₹1.20/pc
    const fusing = { item: 'Collar Fusing', qtyPerPiece: 0.25, unit: 'm', rate: 40 }
    const thread = { item: 'Thread', qtyPerPiece: 0.02, unit: 'cone', rate: 60 }

    expect(bomPerPiece([buttons, labels, fusing, thread])).toBe(30.2)
  })

  it('Scenario 6: Process charges with mixed bases (per_piece, per_design, per_batch, per_kg) and optional skip', () => {
    const db = emptyDb()
    const inw = addInward(db, {
      grd: '2026-12-01',
      no: 'INW-P',
      supplier: 'Sup',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      billNo: 'P1',
      billDate: '2026-12-01',
      billAmount: 10000,
      billUnit: 'kg',
      billQty: 100,
      fabrics: [{ id: 'f', name: 'Dot Net', price: 100 }],
      pieces: [{ fabricId: 'f', type: 'Roll', qty: 100 }],
    })
    const procs = emptyProcessCharges().map((pc) => {
      if (pc.key === 'cutting') return { ...pc, rate: 2, basis: 'per_piece' as const }
      if (pc.key === 'stitching') return { ...pc, rate: 10, basis: 'per_piece' as const }
      if (pc.key === 'printing') return { ...pc, rate: 500, basis: 'per_design' as const }
      if (pc.key === 'embroidery') return { ...pc, rate: 1000, basis: 'per_batch' as const }
      if (pc.key === 'washing') return { ...pc, enabled: false, rate: 99, basis: 'per_piece' as const } // disabled!
      return pc
    })
    const p = createProduction(db, {
      productionType: 'knitted',
      measure: 'kg',
      takes: [{ inwardId: inw.id, pieceId: inw.pieces[0].id, qty: 100 }],
      style: {
        styleName: 'Sport Tee',
        styleId: 'ST-1',
        product: 'T-shirt',
        gender: 'Men',
        model: 'Regular',
        boxMode: '20',
        status: 'Regular',
        sleeves: 'Half',
        fabric: 'Dot Net',
      },
      bom: [],
      charges: emptyCharges(),
      processCharges: procs,
      units: ['cutting', 'printing', 'embroidery', 'stitching', 'dispatch'],
    })

    sendToUnit(db, p.id, 'cutting', { doneBy: 'own' })
    receive(db, p.id, 'cutting')
    submitWork(db, p.id, 'cutting', wform({ prodQty: '500', consumed: '98', scrapWastage: '2', wastage: '2', reusableLeftover: '0' }))
    confirmStep(db, p.id)

    const c = costBreakdown(db, p)
    // Cutting: 500*2=1000, Stitching: 500*10=5000, Printing: 500, Embroidery: 1000, Washing disabled: 0 => 7500 total / 500 = 15/pc
    expect(c.chargesTotal).toBe(7500)
    expect(c.chargesPerPiece).toBe(15)
    expect(c.byCharge.washing.total).toBe(0)
    expect(c.byCharge.printing.perPiece).toBe(1)
    expect(c.byCharge.embroidery.perPiece).toBe(2)
  })

  it('Scenario 7: Scrap wastage vs reusable leftover separation, wastage %, cost credit, and stock return', () => {
    const db = emptyDb()
    const inw = addInward(db, {
      grd: '2026-12-01',
      no: 'INW-W',
      supplier: 'Sup',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      billNo: 'W1',
      billDate: '2026-12-01',
      billAmount: 50000,
      billUnit: 'kg',
      billQty: 500,
      fabrics: [{ id: 'f', name: 'Lycra', price: 100 }],
      pieces: [{ fabricId: 'f', type: 'Lump', qty: 500 }],
    })
    const p = createProduction(db, {
      productionType: 'knitted',
      measure: 'kg',
      takes: [{ inwardId: inw.id, pieceId: inw.pieces[0].id, qty: 500 }],
      style: {
        styleName: 'Track',
        styleId: 'TR-1',
        product: 'Lower',
        gender: 'Men',
        model: 'Regular',
        boxMode: '20',
        status: 'Regular',
        sleeves: 'N/A',
        fabric: 'Lycra',
      },
      bom: [],
      charges: emptyCharges(),
      units: ['cutting', 'dispatch'],
    })

    sendToUnit(db, p.id, 'cutting', { doneBy: 'own' })
    receive(db, p.id, 'cutting')
    submitWork(
      db,
      p.id,
      'cutting',
      wform({ prodQty: '920', consumed: '450', scrapWastage: '10', wastage: '10', reusableLeftover: '40' }),
    )
    confirmStep(db, p.id)

    const rm = rawMaterial(db, p)
    // Issued 500 = Consumed 450 + Scrap 10 + Reusable 40 + Other 0
    expect(rm.issued).toBe(500)
    expect(rm.consumed).toBe(450)
    expect(rm.wastage).toBe(10)
    expect(rm.reusableLeftover).toBe(40)
    expect(rm.otherBalance).toBe(0)
    // Wastage % = 10 / 500 * 100 = 2% (reusable leftover 40 is NOT counted as scrap wastage!)
    expect(rm.wastagePct).toBe(2)
    expect(rm.balance).toBe(40)

    // Fabric cost excludes reusable leftover: (500 - 40) * 100 = 46,000 => 46,000 / 920 = 50/pc
    expect(costBreakdown(db, p).fabric).toBe(46000)
    expect(costBreakdown(db, p).perPiece).toBe(50)

    // Returning 40 kg puts it back in stock and brings production balance to 0
    returnBalance(db, p.id, 40, 'Lump')
    expect(rawMaterial(db, p).balance).toBe(0)
    expect(fabricSummaries(db).find((s) => s.fabric === 'Lycra')?.left).toBe(40)
  })

  it('Scenario 8: Outside vs In-house manufacturing methods use distinct consumption rates and job-work tracking', () => {
    const db = emptyDb()
    const st = saveStyle(db, {
      styleName: 'Classic Shirt',
      styleNo: 'CS-1',
      styleNoRevised: '',
      product: 'Shirt',
      sleeves: 'Full',
      fabric: 'Dobby',
      pattern: 'Check',
      status: 'Regular',
      defaultMethod: 'inHouse',
      inHousePerPiece: 1.25,
      outsidePerPiece: 1.6,
      bom: [],
      charges: emptyCharges(),
    })

    expect(styleConsumptionForMethod(st, 'inHouse')).toBe(1.25)
    expect(styleConsumptionForMethod(st, 'outside')).toBe(1.6)
    expect(estimatePieces(160, styleConsumptionForMethod(st, 'inHouse'))).toBe(128)
    expect(estimatePieces(160, styleConsumptionForMethod(st, 'outside'))).toBe(100)

    const inw = addInward(db, {
      grd: '2026-12-01',
      no: 'INW-O',
      supplier: 'Sup',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      billNo: 'O1',
      billDate: '2026-12-01',
      billAmount: 16000,
      billUnit: 'm',
      billQty: 160,
      fabrics: [{ id: 'f', name: 'Dobby', price: 100 }],
      pieces: [{ fabricId: 'f', type: 'Roll', qty: 160 }],
    })
    const p = createProduction(db, {
      productionType: 'woven',
      manufacturingMethod: 'outside',
      measure: 'm',
      takes: [{ inwardId: inw.id, pieceId: inw.pieces[0].id, qty: 160 }],
      style: {
        masterId: st.id,
        styleName: st.styleName,
        styleId: st.styleNo,
        product: st.product,
        gender: 'Men',
        model: 'Regular',
        boxMode: '20',
        status: 'Regular',
        sleeves: 'Full',
        fabric: 'Dobby',
      },
      bom: [],
      charges: { ...emptyCharges(), stitching: 35 },
      units: ['cutting', 'stitching', 'dispatch'],
    })

    expect(p.manufacturingMethod).toBe('outside')
    sendToUnit(db, p.id, 'stitching', { issuedQty: 100, doneBy: 'jobWorker', jobWorker: 'Apex Tailors' })
    receive(db, p.id, 'stitching')
    recordReceipt(db, p.id, 'stitching', { date: '2026-12-05', received: 95, rejected: 5 })
    expect(jobWorkPending(p.steps.find((s) => s.unit === 'stitching')!).pending).toBe(0)
  })

  it('Scenario 9: End-to-end completion from Cutting to Dispatch with department reconciliation & finished goods', () => {
    const db = emptyDb()
    const inw = addInward(db, {
      grd: '2026-12-01',
      no: 'INW-E2E',
      supplier: 'Sup',
      supplierLocation: '',
      transport: '',
      lrNo: '',
      billNo: 'E1',
      billDate: '2026-12-01',
      billAmount: 20000,
      billUnit: 'kg',
      billQty: 100,
      fabrics: [{ id: 'f', name: 'Dot Net', price: 200 }],
      pieces: [{ fabricId: 'f', type: 'Lump', qty: 100 }],
    })
    const p = createProduction(db, {
      productionType: 'knitted',
      measure: 'kg',
      takes: [{ inwardId: inw.id, pieceId: inw.pieces[0].id, qty: 100 }],
      style: {
        styleName: 'Pro Tee',
        styleId: 'PT-1',
        product: 'T-shirt',
        gender: 'Men',
        model: 'Regular',
        boxMode: '20',
        status: 'Regular',
        sleeves: 'Half',
        fabric: 'Dot Net',
      },
      bom: [{ item: 'Labels', qtyPerPiece: 1, unit: 'pcs', rate: 2 }],
      charges: { ...emptyCharges(), cutting: 2, stitching: 10, checking: 1, packing: 2 },
      units: ['cutting', 'stitching', 'checking', 'packing', 'dispatch'],
    })

    // 1. Cutting: 400 good pcs
    sendToUnit(db, p.id, 'cutting', { doneBy: 'own' })
    receive(db, p.id, 'cutting')
    submitWork(db, p.id, 'cutting', wform({ laySize: 'M, L', prodQty: '400', consumed: '96', scrapWastage: '4', wastage: '4', reusableLeftover: '0' }))
    confirmStep(db, p.id)

    // 2. Stitching: receives 400, rejects if good + rejected > received
    sendToUnit(db, p.id, 'stitching', { issuedQty: 400, doneBy: 'own' })
    receive(db, p.id, 'stitching')
    expect(() =>
      submitWork(db, p.id, 'stitching', wform({ receivedQty: '400', prodQty: '395', rejectedQty: '10' })),
    ).toThrow(/exceeds Received/i)
    submitWork(db, p.id, 'stitching', wform({ receivedQty: '400', prodQty: '395', rejectedQty: '5' }))
    confirmStep(db, p.id)

    // 3. Checking: receives 395, 390 good, 5 rejected
    sendToUnit(db, p.id, 'checking', { issuedQty: 395, doneBy: 'own' })
    receive(db, p.id, 'checking')
    submitWork(db, p.id, 'checking', wform({ receivedQty: '395', prodQty: '390', rejectedQty: '5' }))
    confirmStep(db, p.id)

    // 4. Packing: 390 good pcs split across colours & sizes
    sendToUnit(db, p.id, 'packing', { issuedQty: 390, doneBy: 'own' })
    receive(db, p.id, 'packing')
    submitWork(db, p.id, 'packing', wform({ receivedQty: '390', prodQty: '390', rejectedQty: '0' }), [
      { colour: 'Black', size: 'M', pcs: 200 },
      { colour: 'Black', size: 'L', pcs: 190 },
    ])
    confirmStep(db, p.id)

    expect(finishedQty(db, 'Pro Tee / PT-1', 'Black', 'M')).toBe(200)
    expect(finishedQty(db, 'Pro Tee / PT-1', 'Black', 'L')).toBe(190)

    // 5. Dispatch closes production and clears finished goods in-hand
    sendToUnit(db, p.id, 'dispatch', { issuedQty: 390, doneBy: 'own' })
    receive(db, p.id, 'dispatch')
    submitWork(db, p.id, 'dispatch', wform({ receivedQty: '390', prodQty: '390', rejectedQty: '0' }))
    confirmStep(db, p.id)

    expect(p.closedAt).toBeTruthy()
    expect(finishedGoods(db)[0].inHand).toEqual({ M: 0, L: 0 })

    // Cost divides by good finished qty (390), NOT initial cutting qty (400)
    const c = costBreakdown(db, p)
    expect(c.pieces).toBe(390)
    // Fabric: 20,000; BOM: 390*2 = 780; Charges: 390*(2+10+1+2) = 5,850 => Total 26,630 / 390 = 68.28
    expect(c.total).toBe(26630)
    expect(c.perPiece).toBe(68.28)
  })
})
