import { describe, expect, it } from 'vitest'
import { emptyCharges, EMPTY_FORM, productionTypeInfo, WORK_FIELDS } from './constants'
import {
  autoTake,
  bomPerPiece,
  bomRowAmount,
  calcCuttingColourSummary,
  calcCuttingFromRaw,
  calcOnePieceAvg,
  canReturnBalance,
  chargesPerPiece,
  costBreakdown,
  costPerPiece,
  cuttingSizes,
  defaultIssuedQty,
  fabricBalance,
  fabricConsumed,
  fabricSummaries,
  finalPieces,
  finishedGoods,
  finishedQty,
  gridTotal,
  inwardCheck,
  inwardFabricTotals,
  jobWorkerTotals,
  jobWorkPending,
  NOT_SPLIT,
  parseLaySizeRatios,
  parseLaySizes,
  pcsUnitCount,
  pieceAvailable,
  piecePcsCount,
  pieceUnit,
  productionTypeOf,
  rawMaterial,
  sortSizes,
  styleCategory,
  styleCategoryGroups,
  summarizeColourCuttings,
  summarizeCuttingBatches,
} from './derived'
import { seedStyles } from './styles'
import { buildFullAvailableDemo, buildPermanentFourColourInward, PERMANENT_4COL_INWARD_ID } from './demo'
import { reopenSubmittedWork, returnBalance, saveColourImage, submitWork } from './api'
import { migrate } from './store'
import type { DB, Inward, Piece, Production, Step, StepStatus, UnitId, WorkForm } from './types'

const form = (f: Partial<WorkForm>): WorkForm => ({ ...EMPTY_FORM, ...f })

function step(unit: UnitId, status: StepStatus, extra: Partial<Step> = {}): Step {
  return { unit, status, sendBacks: 0, doneBy: 'own', receipts: [], ...extra }
}

/** One inward with two rolls: 260 + 250 = 510 kg @ ₹100 */
function inward(): Inward {
  return {
    id: 'in1',
    no: 'KNR1/26-27',
    grd: '2026-12-01',
    date: '2026-12-01',
    supplier: 'Tirupathi',
    billNo: '',
    billDate: '2026-12-01',
    billUnit: 'kg',
    billQty: 510,
    billAmount: 51000,
    fabrics: [{ id: 'f1', name: 'Imported Lycra', price: 100 }],
    pieces: [
      { id: 'a', sno: 1, fabricId: 'f1', type: 'Roll', qty: 260, usedQty: 260, rate: 100, usedIn: 'p1' },
      { id: 'b', sno: 2, fabricId: 'f1', type: 'Roll', qty: 250, usedQty: 250, rate: 100, usedIn: 'p1' },
    ],
    createdAt: '2026-12-01T10:00',
  }
}

function production(steps: Step[], extra: Partial<Production> = {}): Production {
  return {
    id: 'p1',
    no: 'P-0012',
    miId: 'MI210',
    createdAt: '2026-12-01T09:00',
    measure: 'kg',
    takes: [
      { inwardId: 'in1', pieceId: 'a', qty: 260, rate: 100 },
      { inwardId: 'in1', pieceId: 'b', qty: 250, rate: 100 },
    ],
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
    bom: [
      { id: 'b1', item: 'Buttons', qtyPerPiece: 7, unit: 'pcs', rate: 0.5 },
      { id: 'b2', item: 'Thread', qtyPerPiece: 0.02, unit: 'cone', rate: 60 },
    ],
    steps,
    current: null,
    charges: emptyCharges(),
    balanceReturns: [],
    ...extra,
  }
}

const db = (p: Production, extraInwards: Inward[] = []): DB => ({
  inwards: [inward(), ...extraInwards],
  productions: [p],
  styles: [],
  nextInward: 2,
  nextProduction: 13,
  nextIssue: 211,
  version: 6,
})

const cutting = step('cutting', 'confirmed', {
  confirmedAt: '2026-12-02T18:00',
  form: form({ laySize: '28-30-32-34', prodQty: '1000', consumed: '495', wastage: '5' }),
})

describe('autoTake & pieceAvailable', () => {
  it('autoTake: 120/100/90 kg, take 250 → 120, 100, 30', () => {
    const pcs: Piece[] = [
      { id: 'p1', sno: 1, fabricId: 'f1', type: 'Lump', qty: 120, usedQty: 0, rate: 180 },
      { id: 'p2', sno: 2, fabricId: 'f1', type: 'Lump', qty: 100, usedQty: 0, rate: 180 },
      { id: 'p3', sno: 3, fabricId: 'f1', type: 'Roll', qty: 90, usedQty: 0, rate: 180 },
    ]
    expect(autoTake(pcs, 250)).toEqual([
      { pieceId: 'p1', qty: 120, rate: 180 },
      { pieceId: 'p2', qty: 100, rate: 180 },
      { pieceId: 'p3', qty: 30, rate: 180 },
    ])
  })

  it('respects already used qty on partly-used pieces', () => {
    const pc: Piece = { id: 'p1', sno: 1, fabricId: 'f1', type: 'Lump', qty: 120, usedQty: 80, rate: 180 }
    expect(pieceAvailable(pc)).toBe(40)
    const pcs: Piece[] = [pc, { id: 'p2', sno: 2, fabricId: 'f1', type: 'Lump', qty: 100, usedQty: 0, rate: 180 }]
    expect(autoTake(pcs, 100)).toEqual([
      { pieceId: 'p1', qty: 40, rate: 180 },
      { pieceId: 'p2', qty: 60, rate: 180 },
    ])
  })
})

describe('inwardFabricTotals', () => {
  it('groups lumps, rolls, qty and value per fabric', () => {
    const inw: Inward = {
      id: 'in_multi',
      no: 'KNR2/26-27',
      grd: '2026-12-10',
      date: '2026-12-10',
      supplier: 'Tirupathi',
      billNo: 'B1',
      billDate: '2026-12-10',
      billUnit: 'kg',
      billQty: 200,
      billAmount: 39000,
      fabrics: [
        { id: 'fa', name: 'Dot Net', price: 180 },
        { id: 'fb', name: 'Mario Rib', price: 210 },
      ],
      pieces: [
        { id: 'x1', sno: 1, fabricId: 'fa', type: 'Lump', qty: 60, usedQty: 0, rate: 180 },
        { id: 'x2', sno: 2, fabricId: 'fa', type: 'Roll', qty: 40, usedQty: 0, rate: 180 },
        { id: 'x3', sno: 3, fabricId: 'fb', type: 'Lump', qty: 100, usedQty: 0, rate: 210 },
      ],
      createdAt: '2026-12-10T10:00',
    }
    const res = inwardFabricTotals(inw)
    expect(res.totalQty).toBe(200)
    expect(res.totalValue).toBe(39000)
    expect(res.lumps).toBe(2)
    expect(res.rolls).toBe(1)
    expect(res.byFabric).toEqual([
      { fabricId: 'fa', name: 'Dot Net', price: 180, lumps: 1, rolls: 1, pieces: 2, qty: 100, qtyKg: 100, qtyM: 0, value: 18000 },
      { fabricId: 'fb', name: 'Mario Rib', price: 210, lumps: 1, rolls: 0, pieces: 1, qty: 100, qtyKg: 100, qtyM: 0, value: 21000 },
    ])
  })
})

describe('A. Raw material', () => {
  it('matches issued / consumed / wastage / balance', () => {
    const p = production([cutting, step('dispatch', 'not_started')])
    const r = rawMaterial(db(p), p)
    expect(r.issued).toBe(510)
    expect(r.consumed).toBe(495)
    expect(r.wastage).toBe(5)
    expect(r.wastagePct).toBe(0.98)
    expect(r.balance).toBe(15)
    expect(canReturnBalance(db(p), p)).toBe(true)
  })

  it('only confirmed stages count, and returned fabric lowers the balance', () => {
    const p = production([{ ...cutting, status: 'submitted' }])
    expect(fabricConsumed(p)).toBe(0)
    expect(canReturnBalance(db(p), p)).toBe(false)
    expect(fabricBalance(510, 495, 15)).toBe(0)
    const back = production([cutting], { balanceReturns: [{ date: '2026-12-03', qty: 15, pieceId: 'r1' }] })
    expect(rawMaterial(db(back), back).balance).toBe(0)
    expect(canReturnBalance(db(back), back)).toBe(false)
  })

  it('next issued qty is the last confirmed Production QTY, else 0 (or legacy orderQty)', () => {
    expect(defaultIssuedQty(production([step('cutting', 'not_started')]))).toBe(0)
    expect(defaultIssuedQty(production([step('cutting', 'not_started')], { orderQty: 1000 }))).toBe(1000)
    const p = production([cutting, step('stitching', 'confirmed', { confirmedAt: '2026-12-05T10:00', form: form({ prodQty: '990' }) })])
    expect(defaultIssuedQty(p)).toBe(990)
  })
})

describe('B. Job work', () => {
  const receipts = [
    { id: 'r1', date: '2026-12-04', received: 600, rejected: 10 },
    { id: 'r2', date: '2026-12-06', received: 250, rejected: 10 },
  ]

  it('pending = issued − received − rejected (1,000 − 850 − 20 = 130)', () => {
    expect(jobWorkPending({ issuedQty: 1000, receipts })).toEqual({ issued: 1000, received: 850, rejected: 20, pending: 130 })
  })

  it('totals per job worker with the oldest pending days', () => {
    const st = step('stitching', 'received', { doneBy: 'jobWorker', jobWorker: 'SS Garment', issuedQty: 1000, receipts, sentAt: '2026-12-01T09:00' })
    const p = production([cutting, st], { current: 'stitching' })
    const [g] = jobWorkerTotals(db(p), '2026-12-10')
    expect(g.name).toBe('SS Garment')
    expect(g.pending).toBe(130)
    expect(g.received).toBe(850)
    expect(g.rejected).toBe(20)
    expect(g.oldestPendingDays).toBe(9)
    expect(jobWorkerTotals(db({ ...p, closedAt: '2026-12-09T10:00' }), '2026-12-10')).toEqual([])
  })
})

describe('D. Finished goods', () => {
  const grid = [
    { colour: 'Black', size: '30', pcs: 300 },
    { colour: 'Black', size: '32', pcs: 200 },
    { colour: 'Navy', size: '30', pcs: 480 },
  ]
  const packing = step('packing', 'confirmed', { confirmedAt: '2026-12-08T10:00', form: form({ prodQty: '980' }), packedGrid: grid })

  it('packing confirmed adds stock, dispatching confirmed takes it out', () => {
    const packed = production([cutting, packing, step('dispatch', 'not_started')])
    expect(gridTotal(grid)).toBe(980)
    expect(finishedQty(db(packed), 'Sprit / T 553', 'Black', '30')).toBe(300)
    expect(finishedGoods(db(packed))).toHaveLength(2)

    const gone = production([cutting, packing, step('dispatch', 'confirmed', { confirmedAt: '2026-12-09T10:00', form: form({ prodQty: '980' }) })])
    const rows = finishedGoods(db(gone))
    expect(rows[0].packed['30']).toBe(300)
    expect(rows[0].dispatched['30']).toBe(300)
    expect(rows[0].inHand['30']).toBe(0)
  })

  it('counts packing confirmed before the grid existed as a "Not split" line', () => {
    const oldPacking = step('packing', 'confirmed', { confirmedAt: '2026-11-01T10:00', form: form({ prodQty: '450' }) })
    const rows = finishedGoods(db(production([cutting, oldPacking, step('dispatch', 'not_started')])))
    expect(rows).toHaveLength(1)
    expect(rows[0].colour).toBe(NOT_SPLIT)
    expect(rows[0].inHand[NOT_SPLIT]).toBe(450)
  })

  it('reads and sorts sizes', () => {
    expect(cuttingSizes(production([cutting]))).toEqual(['28', '30', '32', '34'])
    expect(sortSizes(['XL', 'M', '40', '38', 'S'])).toEqual(['38', '40', 'S', 'M', 'XL'])
  })
})

describe('E. BOM, Charges & Costing', () => {
  it('BOM: buttons 7 × 0.50 + thread 0.02 × 60 = ₹4.70/pc', () => {
    expect(
      bomPerPiece([
        { qtyPerPiece: 7, rate: 0.5 },
        { qtyPerPiece: 0.02, rate: 60 },
      ]),
    ).toBe(4.7)
  })

  it('Cost per piece: fabric ₹49,000 ÷ 980 pcs + BOM ₹4.70 + charges ₹22 = ₹76.70/pc', () => {
    expect(costPerPiece(49000, 980, 4.7, 22)).toBe(76.7)
    expect(costPerPiece(49000, 0, 4.7, 22)).toBe(0)
  })

  it('computes full costBreakdown from takes, returned balance, BOM and 10 charges', () => {
    const p = production(
      [cutting, step('packing', 'confirmed', { confirmedAt: '2026-12-08T10:00', form: form({ prodQty: '980' }) }), step('dispatch', 'not_started')],
      {
        balanceReturns: [{ date: '2026-12-03', qty: 20, pieceId: 'r1' }],
        charges: {
          ...emptyCharges(),
          cutting: 2,
          stitching: 15,
          finishing: 3,
          packing: 2,
        },
      },
    )
    // (510 - 20) * 100 = 49,000 fabric cost; BOM = 4.70/pc; charges = 22/pc; 980 pcs -> 76.70/pc
    const c = costBreakdown(db(p), p)
    expect(c.fabric).toBe(49000)
    expect(c.wastageCost).toBe(500)
    expect(c.bomPerPiece).toBe(4.7)
    expect(c.chargesPerPiece).toBe(22)
    expect(chargesPerPiece(p.charges)).toBe(22)
    expect(c.pieces).toBe(980)
    expect(c.perPiece).toBe(76.7)
    expect(c.total).toBe(75166)
  })

  it('before Cutting is confirmed, pieces = 0 and perPiece = 0', () => {
    const p = production([step('cutting', 'sent')])
    const c = costBreakdown(db(p), p)
    expect(c.pieces).toBe(0)
    expect(c.perPiece).toBe(0)
    expect(finalPieces(p)).toEqual({ qty: 0, estimate: true })
  })
})

describe('v5 → v6 data migration', () => {
  it('upgrades old inwards, styles, and productions safely', () => {
    const oldDb = {
      version: 5,
      nextInward: 10,
      nextProduction: 5,
      nextIssue: 200,
      inwards: [
        {
          id: 'in_old',
          no: 'KNR1/25-26',
          date: '2026-01-10',
          supplier: 'Tirupathi',
          billNo: 'B1',
          billDate: '2026-01-10',
          fabric: 'Dot Net',
          measure: 'kg',
          billQty: 100,
          rate: 150,
          billAmount: 15000,
          location: 'Tiruppur',
          bags: '4',
          pieces: [
            { id: 'pc1', sno: 1, type: 'Lump', qty: 60, rate: 150, usedIn: 'p_old' },
            { id: 'pc2', sno: 2, type: 'Roll', qty: 40, rate: 150 },
          ],
          createdAt: '2026-01-10T10:00',
        },
      ],
      styles: [
        {
          id: 'st_old',
          styleName: 'TRN 1000',
          styleNo: 'TRN 1000',
          styleNoRevised: '',
          product: 'T-shirt',
          sleeves: 'Half',
          fabric: 'Dot Net',
          pattern: 'Plain',
          status: 'Regular',
          createdAt: '2026-01-01T10:00',
        },
      ],
      productions: [
        {
          id: 'p_old',
          no: 'P-0001',
          miId: 'MI199',
          createdAt: '2026-01-11T09:00',
          measure: 'kg',
          pieceRefs: [{ inwardId: 'in_old', pieceId: 'pc1' }],
          style: { styleName: 'TRN 1000', styleId: 'TRN 1000', product: 'T-shirt', gender: 'Men', model: 'Regular', boxMode: '', status: 'Regular', sleeves: 'Half', fabric: 'Dot Net' },
          bom: [{ id: 'ob1', item: 'Labels', qty: 100, unit: 'pcs', amount: 150 }],
          steps: [step('cutting', 'confirmed', { confirmedAt: '2026-01-12T10:00', form: form({ prodQty: '100' }) })],
          current: null,
          orderQty: 100,
          fabricPerPiece: 0.5,
          charges: {
            cutting: { mode: 'perPiece', amount: 2 },
            stitching: { mode: 'total', amount: 1500 },
            finishing: { mode: 'perPiece', amount: 3 },
            packing: { mode: 'perPiece', amount: 1 },
          },
          balanceReturns: [],
        },
      ],
    } as unknown as DB

    const upgraded = migrate(structuredClone(oldDb))
    expect(upgraded.version).toBe(7)
    const inw = upgraded.inwards[0]
    expect(inw.grd).toBe('2026-01-10')
    expect(inw.supplierLocation).toBe('Tiruppur')
    expect(inw.lot).toBe(4)
    expect(inw.billUnit).toBe('kg')
    expect(inw.fabrics).toHaveLength(1)
    expect(inw.fabrics[0].name).toBe('Dot Net')
    expect(inw.pieces[0].usedQty).toBe(60)
    expect(inw.pieces[1].usedQty).toBe(0)

    const st = upgraded.styles[0]
    expect(st.bom).toEqual([])
    expect(st.charges.cutting).toBe(0)

    const p = upgraded.productions[0]
    expect(p.takes).toEqual([{ pieceId: 'pc1', inwardId: 'in_old', qty: 60, rate: 150 }])
    expect(p.bom[0]).toEqual({ id: 'ob1', item: 'Labels', qtyPerPiece: 100, unit: 'pcs', rate: 1.5 })
    expect(p.charges.cutting).toBe(2)
    expect(p.charges.stitching).toBe(15)
    expect(p.charges.khajaButton).toBe(0)
    expect(p.orderQty).toBe(100)
  })
})

describe('Product Master categories', () => {
  it('classifies products into SHIRTS, T-SHIRTS, LOWERS, and SHORTS without BOXERS', () => {
    expect(styleCategory('Shirt')).toBe('SHIRTS')
    expect(styleCategory('Round Neck Tshirt')).toBe('T-SHIRTS')
    expect(styleCategory('T-shirt')).toBe('T-SHIRTS')
    expect(styleCategory('Basic Plain R/N')).toBe('T-SHIRTS')
    expect(styleCategory('Cargo Lower')).toBe('LOWERS')
    expect(styleCategory('Long Short')).toBe('SHORTS')
    expect(styleCategory('Cargo Shorts')).toBe('SHORTS')
  })

  it('groups styles into the 4 categories in order and starts empty when no styles exist', () => {
    const emptyGroups = styleCategoryGroups([])
    expect(emptyGroups.map((g) => g.category)).toEqual(['SHIRTS', 'T-SHIRTS', 'LOWERS', 'SHORTS'])
    expect(emptyGroups.every((g) => g.total === 0)).toBe(true)

    const groups = styleCategoryGroups(seedStyles('2026-01-01T00:00:00.000Z'))
    expect(groups.map((g) => g.category)).toEqual(['SHIRTS', 'T-SHIRTS', 'LOWERS', 'SHORTS'])
    expect(groups.find((g) => g.category === 'SHIRTS')?.total).toBe(1)
    expect(groups.find((g) => g.category === 'T-SHIRTS')?.total).toBe(21)
    expect(groups.find((g) => g.category === 'LOWERS')?.total).toBe(1)
    expect(groups.find((g) => g.category === 'SHORTS')?.total).toBe(1)
  })
})

describe('Woven and Knitted (Sports) production types', () => {
  it('resolves explicit productionType or infers from measure for legacy records', () => {
    expect(productionTypeOf({ productionType: 'woven', measure: 'kg' })).toBe('woven')
    expect(productionTypeOf({ productionType: 'knitted', measure: 'm' })).toBe('knitted')
    expect(productionTypeOf({ measure: 'm' })).toBe('woven')
    expect(productionTypeOf({ measure: 'kg', style: { product: 'Shirt' } })).toBe('woven')
    expect(productionTypeOf({ measure: 'kg' })).toBe('knitted')
  })

  it('provides distinct default unit stages for Woven and Knitted (Sports)', () => {
    const woven = productionTypeInfo('woven')
    const knitted = productionTypeInfo('knitted')
    expect(woven.defaultMeasure).toBe('m')
    expect(knitted.defaultMeasure).toBe('kg')
    expect(woven.defaultUnits).toEqual(['cutting', 'stitching', 'washing', 'checking', 'steam', 'packing', 'dispatch'])
    expect(knitted.defaultUnits).toEqual(['cutting', 'printing', 'stitching', 'checking', 'packing', 'dispatch'])
  })
})

describe('Cutting lay-size, 1-piece avg, and non-wastage balance calculation', () => {
  it('counts sizes automatically for M, L, XL (3) and L,M,XL,2Xl,3Xl (5) and computes one-piece avg', () => {
    expect(parseLaySizes('M, L, XL')).toEqual(['M', 'L', 'XL'])
    expect(parseLaySizes('L,M,XL,2Xl,3Xl')).toEqual(['L', 'M', 'XL', '2Xl', '3Xl'])
    expect(calcOnePieceAvg(1.05, 3)).toBe(0.35)
    expect(calcOnePieceAvg(1.75, 5)).toBe(0.35)
  })

  it('computes 72 pieces and 0.3 kg (300 g) balance instead of wastage from 25.500 kg at 0.350 kg/pc', () => {
    const res = calcCuttingFromRaw(25.5, 0.35, 0)
    expect(res.pieces).toBe(72)
    expect(res.garmentConsumed).toBe(25.2)
    expect(res.remainderBalance).toBe(0.3)

    // With multi-lump production (25.5, 22, 25, 21.4, 20.5 = 114.4 kg)
    const lumpsInw: Inward = {
      ...inward(),
      id: 'in_lumps',
      pieces: [
        { id: 'l1', sno: 1, fabricId: 'f1', type: 'Lump', qty: 25.5, usedQty: 25.5, rate: 180 },
        { id: 'l2', sno: 2, fabricId: 'f1', type: 'Lump', qty: 22, usedQty: 22, rate: 180 },
        { id: 'l3', sno: 3, fabricId: 'f1', type: 'Lump', qty: 25, usedQty: 25, rate: 180 },
        { id: 'l4', sno: 4, fabricId: 'f1', type: 'Lump', qty: 21.4, usedQty: 21.4, rate: 180 },
        { id: 'l5', sno: 5, fabricId: 'f1', type: 'Lump', qty: 20.5, usedQty: 20.5, rate: 180 },
      ],
    }
    const p = production(
      [
        step('cutting', 'confirmed', {
          confirmedAt: '2026-12-22T12:00',
          form: form({
            laySize: 'M, L, XL',
            layAvg: '1.05',
            layQty: '3',
            onePiece: '0.35',
            prodQty: '72',
            consumed: '25.2',
            reusableLeftover: '0.3',
            wastage: '0',
            scrapWastage: '0',
          }),
        }),
      ],
      {
        takes: [
          { pieceId: 'l1', inwardId: 'in_lumps', qty: 25.5, rate: 180 },
          { pieceId: 'l2', inwardId: 'in_lumps', qty: 22, rate: 180 },
          { pieceId: 'l3', inwardId: 'in_lumps', qty: 25, rate: 180 },
          { pieceId: 'l4', inwardId: 'in_lumps', qty: 21.4, rate: 180 },
          { pieceId: 'l5', inwardId: 'in_lumps', qty: 20.5, rate: 180 },
        ],
      },
    )
    const rm = rawMaterial(db(p, [lumpsInw]), p)
    expect(rm.issued).toBe(114.4)
    expect(rm.consumed).toBe(25.2)
    expect(rm.wastage).toBe(0)
    expect(rm.reusableLeftover).toBe(0.3)
    expect(rm.balance).toBe(89.2)
    expect(rm.avgConsumptionPerPiece).toBe(0.35)
  })

  it('aggregates multiple cutting sections (25.5 -> 0.30 leftover, 21 -> 0, 20 -> 0.05 leftover)', () => {
    const c1 = calcCuttingFromRaw(25.5, 0.35, 0)
    const c2 = calcCuttingFromRaw(21, 0.35, 0)
    const c3 = calcCuttingFromRaw(20, 0.35, 0)
    const sum = summarizeCuttingBatches([
      { id: 'b1', batchNo: 'Cut #1', sizes: 'M, L, XL', rawQty: 25.5, onePiece: 0.35, pieces: c1.pieces, consumed: c1.garmentConsumed, scrapWastage: 0, reusableLeftover: c1.remainderBalance },
      { id: 'b2', batchNo: 'Cut #2', sizes: 'M, L, XL', rawQty: 21, onePiece: 0.35, pieces: c2.pieces, consumed: c2.garmentConsumed, scrapWastage: 0, reusableLeftover: c2.remainderBalance },
      { id: 'b3', batchNo: 'Cut #3', sizes: 'M, L, XL', rawQty: 20, onePiece: 0.35, pieces: c3.pieces, consumed: c3.garmentConsumed, scrapWastage: 0, reusableLeftover: c3.remainderBalance },
    ])
    expect(sum.pieces).toBe(189)
    expect(sum.rawQty).toBe(66.5)
    expect(sum.consumed).toBe(66.15)
    expect(sum.reusableLeftover).toBe(0.35)
    expect(sum.scrapWastage).toBe(0)
    expect(sum.avgPerPiece).toBe(0.35)
  })

  it('returns multiple individual leftover pieces (320g, 301g, 303g, 223g) with batch traceability for owner action', () => {
    const p = production([
      step('cutting', 'confirmed', {
        confirmedAt: '2026-12-22T12:00',
        form: form({
          laySize: 'M, L, XL',
          prodQty: '1000',
          consumed: '508.853',
          reusableLeftover: '1.147',
          wastage: '0',
          scrapWastage: '0',
        }),
      }),
    ])
    const store = db(p)
    const retTotal = returnBalance(store, p.id, [
      { qty: 0.32, label: 'Cut #1 leftover', batchId: 'b1' },
      { qty: 0.301, label: 'Cut #2 leftover', batchId: 'b2' },
      { qty: 0.303, label: 'Cut #3 leftover', batchId: 'b3' },
      { qty: 0.223, label: 'Cut #4 leftover', batchId: 'b4' },
    ])
    expect(retTotal).toBe(1.147)
    const retInw = store.inwards[0]
    expect(retInw.kind).toBe('balanceReturn')
    expect(retInw.pieces.map((pc) => pc.qty)).toEqual([0.32, 0.301, 0.303, 0.223])
    expect(retInw.pieces.map((pc) => pc.remarks)).toEqual(['Cut #1 leftover', 'Cut #2 leftover', 'Cut #3 leftover', 'Cut #4 leftover'])
    expect(p.balanceReturns.map((br) => br.batchId)).toEqual(['b1', 'b2', 'b3', 'b4'])
  })
})

describe('Colour-wise roll grouping, mixed KG/MTR separation & Lay Qty removal', () => {
  it('removes layQty field from WORK_FIELDS', () => {
    expect(WORK_FIELDS.some((f) => f.key === 'layQty')).toBe(false)
  })

  it('keeps KG and Meters strictly separate within one inward and one colour', () => {
    const mixedInw: Inward = {
      id: 'inw_mix',
      no: 'KNR99/26-27',
      date: '2026-12-22',
      grd: '2026-12-22',
      supplier: 'Test Mill',
      billNo: 'B99',
      billDate: '2026-12-22',
      billAmount: 30000,
      billUnit: 'kg',
      billQty: 128,
      fabrics: [{ id: 'fab_1', name: 'ZURIC 4 way lycra', price: 245, colour: 'Black', gsm: '220', width: '58' }],
      pieces: [
        { id: 'r1', fabricId: 'fab_1', sno: 1, type: 'Roll', qty: 26, usedQty: 0, rate: 245, unit: 'kg', colour: 'Black' },
        { id: 'r2', fabricId: 'fab_1', sno: 2, type: 'Roll', qty: 25.2, usedQty: 0, rate: 245, unit: 'kg', colour: 'Black' },
        { id: 'r3', fabricId: 'fab_1', sno: 3, type: 'Roll', qty: 45.5, usedQty: 0, rate: 245, unit: 'm', colour: 'Black' },
        { id: 'r4', fabricId: 'fab_1', sno: 4, type: 'Roll', qty: 25.02, usedQty: 0, rate: 245, unit: 'kg', colour: 'Biscuit' },
      ],
      createdAt: '2026-12-22T10:00',
    }

    expect(pieceUnit(mixedInw, mixedInw.pieces[0])).toBe('kg')
    expect(pieceUnit(mixedInw, mixedInw.pieces[2])).toBe('m')

    const summary = inwardFabricTotals(mixedInw)
    expect(summary.totalKg).toBe(76.22)
    expect(summary.totalM).toBe(45.5)
    expect(summary.byFabric[0].qtyKg).toBe(76.22)
    expect(summary.byFabric[0].qtyM).toBe(45.5)
    expect(inwardCheck(mixedInw)).toEqual({ kind: 'short', diff: 51.78, total: 76.22 })

    const stock = fabricSummaries({
      version: 6,
      inwards: [mixedInw],
      styles: [],
      materials: [],
      productions: [],
      colourImages: {},
      nextInward: 2,
      nextProduction: 1,
      nextIssue: 1,
    })
    expect(stock).toHaveLength(2)
    expect(stock.find((s) => s.measure === 'kg')?.left).toBe(76.22)
    expect(stock.find((s) => s.measure === 'm')?.left).toBe(45.5)
  })

  it('persists reusable colour images in db.colourImages keyed case-insensitively', () => {
    const store: DB = {
      version: 6,
      inwards: [],
      styles: [],
      materials: [],
      productions: [],
      colourImages: {},
      nextInward: 1,
      nextProduction: 1,
      nextIssue: 1,
    }
    saveColourImage(store, 'Navy Blue', 'data:image/png;base64,abc')
    expect(store.colourImages?.['navy blue']).toBe('data:image/png;base64,abc')
    saveColourImage(store, 'Navy Blue', '')
    expect(store.colourImages?.['navy blue']).toBeUndefined()
  })
})

describe('Colour-wise Cutting Master calculations', () => {
  it('parses marker size ratios cleanly and keeps cuttingSizes free of ratio counts', () => {
    expect(parseLaySizeRatios('M/3, L/3, XL/3, 2XL/3')).toEqual([
      { size: 'M', perLay: 3 },
      { size: 'L', perLay: 3 },
      { size: 'XL', perLay: 3 },
      { size: '2XL', perLay: 3 },
    ])
    expect(parseLaySizes('M/3, L/3, XL/3, 2XL/3')).toEqual(['M', 'L', 'XL', '2XL'])

    const p: Production = {
      id: 'p_ratio',
      no: 'P-99',
      miId: 'MI99',
      createdAt: '2026-12-20T10:00',
      measure: 'kg',
      takes: [],
      style: {
        styleName: 'Test',
        styleId: 'T-1',
        product: 'T-Shirt',
        gender: 'Men',
        model: 'Regular',
        boxMode: '',
        status: 'Regular',
        sleeves: 'Half',
        fabric: 'Lycra',
      },
      bom: [],
      steps: [
        step('cutting', 'submitted', {
          form: form({
            colourCuttings: [
              {
                id: 'c1',
                colour: 'Biscuit',
                rolls: [{ id: 'r1', weightKg: 127.62, layQty: 39 }],
                laySize: 'M/3, L/3, XL/3, 2XL/3',
                layAvgKg: '3.20',
              },
            ],
          }),
        }),
      ],
      current: 'cutting',
      orderQty: 0,
      fabricPerPiece: 0,
      charges: emptyCharges(),
      balanceReturns: [],
    }
    expect(cuttingSizes(p)).toEqual(['M', 'L', 'XL', '2XL'])
  })

  it('matches the exact Biscuit validation example', () => {
    const biscuit = calcCuttingColourSummary({
      id: 'biscuit',
      colour: 'Biscuit',
      rolls: [
        { id: 'r1', weightKg: 25.02, layQty: 6 },
        { id: 'r2', weightKg: 25.6, layQty: 8 },
        { id: 'r3', weightKg: 25.4, layQty: 8 },
        { id: 'r4', weightKg: 25.4, layQty: 8 },
        { id: 'r5', weightKg: 26.2, layQty: 9 },
      ],
      laySize: 'M/3, L/3, XL/3, 2XL/3',
      layAvgKg: '3.20',
      balanceDisposition: 'balance',
    })

    expect(biscuit.totalFabricWeight).toBe(127.62)
    expect(biscuit.layQty).toBe(39)
    expect(biscuit.piecesPerLay).toBe(12)
    expect(biscuit.sizeBreakdown).toEqual([
      { size: 'M', perLay: 3, totalLays: 39, prodQty: 117 },
      { size: 'L', perLay: 3, totalLays: 39, prodQty: 117 },
      { size: 'XL', perLay: 3, totalLays: 39, prodQty: 117 },
      { size: '2XL', perLay: 3, totalLays: 39, prodQty: 117 },
    ])
    expect(biscuit.prodQty).toBe(468)
    expect(biscuit.consumedQty).toBe(124.8)
    expect(biscuit.onePieceAvgGrams).toBe(266.67)
    expect(biscuit.balanceOrWastage).toBe(2.82)
    expect(biscuit.reusableBalance).toBe(2.82)
    expect(biscuit.scrapWastage).toBe(0)
    expect(biscuit.exceedsFabric).toBe(false)
  })

  it('keeps unconfigured colours separate, computes combined overall avg from totals, and flags overdrawn consumed qty', () => {
    const partial = summarizeColourCuttings([
      {
        id: 'biscuit',
        colour: 'Biscuit',
        rolls: [
          { id: 'r1', weightKg: 25.02, layQty: 6 },
          { id: 'r2', weightKg: 25.6, layQty: 8 },
          { id: 'r3', weightKg: 25.4, layQty: 8 },
          { id: 'r4', weightKg: 25.4, layQty: 8 },
          { id: 'r5', weightKg: 26.2, layQty: 9 },
        ],
        laySize: 'M/3, L/3, XL/3, 2XL/3',
        layAvgKg: '3.20',
      },
      {
        id: 'black',
        colour: 'Black',
        rolls: [
          { id: 'b1', weightKg: 26.0, layQty: 8 },
          { id: 'b2', weightKg: 25.2, layQty: 8 },
          { id: 'b3', weightKg: 26.2, layQty: 8 },
          { id: 'b4', weightKg: 25.5, layQty: 9 },
          { id: 'b5', weightKg: 25.4, layQty: 9 },
        ],
        laySize: 'M/3, L/3, XL/3, 2XL/3',
        layAvgKg: '',
      },
    ])

    expect(partial.perColour[1].totalFabricWeight).toBe(128.3)
    expect(partial.perColour[1].layQty).toBe(42)
    expect(partial.perColour[1].prodQty).toBe(504)
    expect(partial.perColour[1].hasLayAvg).toBe(false)
    expect(partial.perColour[1].consumedQty).toBe(0)

    const four = summarizeColourCuttings([
      {
        id: 'biscuit',
        colour: 'Biscuit',
        rolls: [{ id: 'b', weightKg: 127.62, layQty: 39 }],
        laySize: 'M/3, L/3, XL/3, 2XL/3',
        layAvgKg: '3.20',
      },
      {
        id: 'black',
        colour: 'Black',
        rolls: [{ id: 'k', weightKg: 128.3, layQty: 42 }],
        laySize: 'M/3, L/3, XL/3, 2XL/3',
        layAvgKg: '3.00',
      },
      {
        id: 'airforce',
        colour: 'Airforce',
        rolls: [{ id: 'a', weightKg: 128.0, layQty: 41 }],
        laySize: 'M/3, L/3, XL/3, 2XL/3',
        layAvgKg: '3.10',
      },
      {
        id: 'mehendi',
        colour: 'Mehendi',
        rolls: [{ id: 'm', weightKg: 213.5, layQty: 64 }],
        laySize: 'M/3, L/3, XL/3, 2XL/3',
        layAvgKg: '3.30',
      },
    ])

    // Total Fabric = 597.42, Total Lays = 186, Total Pieces = 2232, Total Consumed = 124.8 + 126 + 127.1 + 211.2 = 589.1
    expect(four.totalFabricWeight).toBe(597.42)
    expect(four.totalLayQty).toBe(186)
    expect(four.totalProdQty).toBe(2232)
    expect(four.totalConsumedQty).toBe(589.1)
    expect(four.totalBalanceWastage).toBe(8.32)
    // Overall avg = 589.1 / 2232 * 1000 = 263.93 g (weighted by prodQty, not arithmetic mean of colour avgs)
    expect(four.overallOnePieceGrams).toBe(263.93)
    expect(four.anyExceedsFabric).toBe(false)

    const overdrawn = calcCuttingColourSummary({
      id: 'over',
      colour: 'Black',
      rolls: [{ id: 'o1', weightKg: 50, layQty: 20 }],
      laySize: 'M/3, L/3, XL/3, 2XL/3',
      layAvgKg: '3.00',
    })
    expect(overdrawn.consumedQty).toBe(60)
    expect(overdrawn.exceedsFabric).toBe(true)
    expect(overdrawn.rawBalanceDiff).toBe(-10)
    expect(overdrawn.balanceOrWastage).toBe(0)
  })

  it('persists and reopens colourCuttings on submitWork -> reopenSubmittedWork without data loss', () => {
    const store: DB = {
      version: 6,
      inwards: [],
      styles: [],
      materials: [],
      productions: [
        {
          id: 'p_cut',
          no: 'P-100',
          miId: 'MI100',
          createdAt: '2026-12-20T10:00',
          measure: 'kg',
          takes: [],
          style: {
            styleName: 'Test',
            styleId: 'T-1',
            product: 'T-Shirt',
            gender: 'Men',
            model: 'Regular',
            boxMode: '',
            status: 'Regular',
            sleeves: 'Half',
            fabric: 'Lycra',
          },
          bom: [],
          steps: [step('cutting', 'received')],
          current: 'cutting',
          orderQty: 0,
          fabricPerPiece: 0,
          charges: emptyCharges(),
          balanceReturns: [],
        },
      ],
      colourImages: {},
      nextInward: 1,
      nextProduction: 2,
      nextIssue: 2,
    }
    const entries = [
      {
        id: 'b1',
        colour: 'Biscuit',
        rolls: [{ id: 'r1', weightKg: 127.62, layQty: 39 }],
        laySize: 'M/3, L/3, XL/3, 2XL/3',
        layAvgKg: '3.20',
      },
    ]
    submitWork(store, 'p_cut', 'cutting', form({ prodQty: '468', consumed: '124.8', colourCuttings: entries }))
    expect(store.productions[0].steps[0].status).toBe('submitted')
    reopenSubmittedWork(store, 'p_cut', 'cutting')
    expect(store.productions[0].steps[0].status).toBe('received')
    expect(store.productions[0].steps[0].form?.colourCuttings).toEqual(entries)
  })

  it('supports 7-field row-based entries (Biscuit exact values, blank other colours, and multi-row per colour)', () => {
    const biscuitRow = calcCuttingColourSummary({
      id: 'biscuit_7',
      colour: 'Biscuit',
      totalFabricWeightKg: 127.62,
      rows: [{ id: 'r1', laySize: 'M/3, L/3, XL/3, 2XL/3', layAvgKg: '3.20', layQty: '39' }],
      rolls: [],
      laySize: 'M/3, L/3, XL/3, 2XL/3',
      layAvgKg: '3.20',
      layQtyOverride: '39',
    })
    expect(biscuitRow.rows).toHaveLength(1)
    expect(biscuitRow.rows[0].onePieceAvgGrams).toBe(266.67)
    expect(biscuitRow.rows[0].prodQty).toBe(468)
    expect(biscuitRow.rows[0].consumedQty).toBe(124.8)
    expect(biscuitRow.rows[0].wastageKg).toBe(2.82)

    const blackBlank = calcCuttingColourSummary({
      id: 'black_blank',
      colour: 'Black',
      totalFabricWeightKg: 128.3,
      rows: [{ id: 'r1', laySize: '', layAvgKg: '', layQty: '' }],
      rolls: [],
      laySize: '',
      layAvgKg: '',
    })
    expect(blackBlank.prodQty).toBe(0)
    expect(blackBlank.consumedQty).toBe(0)
    expect(blackBlank.balanceOrWastage).toBe(0)

    const multiRow = calcCuttingColourSummary({
      id: 'multi',
      colour: 'Biscuit',
      totalFabricWeightKg: 127.62,
      rows: [
        { id: 'r1', laySize: 'M/3, L/3, XL/3, 2XL/3', layAvgKg: '3.20', layQty: '20' },
        { id: 'r2', laySize: 'M/3, L/3, XL/3, 2XL/3', layAvgKg: '3.20', layQty: '19' },
      ],
      rolls: [],
      laySize: 'M/3, L/3, XL/3, 2XL/3',
      layAvgKg: '3.20',
    })
    expect(multiRow.layQty).toBe(39)
    expect(multiRow.prodQty).toBe(468)
    expect(multiRow.consumedQty).toBe(124.8)
    expect(multiRow.onePieceAvgGrams).toBe(266.67)
    expect(multiRow.balanceOrWastage).toBe(2.82)

    const perRollBiscuit = calcCuttingColourSummary({
      id: 'biscuit_rolls',
      colour: 'Biscuit',
      rows: [
        { id: 'r1', weightKg: 25.02, pieceType: 'Roll', laySize: 'M/3, L/3, XL/3, 2XL/3', layAvgKg: '3.20', layQty: '6' },
        { id: 'r2', weightKg: 25.6, pieceType: 'Roll', laySize: 'M/3, L/3, XL/3, 2XL/3', layAvgKg: '3.20', layQty: '8' },
        { id: 'r3', weightKg: 25.4, pieceType: 'Roll', laySize: 'M/3, L/3, XL/3, 2XL/3', layAvgKg: '3.20', layQty: '8' },
        { id: 'r4', weightKg: 25.4, pieceType: 'Roll', laySize: 'M/3, L/3, XL/3, 2XL/3', layAvgKg: '3.20', layQty: '8' },
        { id: 'r5', weightKg: 26.2, pieceType: 'Roll', laySize: 'M/3, L/3, XL/3, 2XL/3', layAvgKg: '3.20', layQty: '9' },
      ],
      rolls: [],
      laySize: 'M/3, L/3, XL/3, 2XL/3',
      layAvgKg: '3.20',
    })
    expect(perRollBiscuit.totalFabricWeight).toBe(127.62)
    expect(perRollBiscuit.layQty).toBe(39)
    expect(perRollBiscuit.prodQty).toBe(468)
    expect(perRollBiscuit.consumedQty).toBe(124.8)
    expect(perRollBiscuit.onePieceAvgGrams).toBe(266.67)
    expect(perRollBiscuit.balanceOrWastage).toBe(2.82)
    expect(perRollBiscuit.exceedsFabric).toBe(false)
    expect(perRollBiscuit.rows[0].wastageKg).toBe(5.82)
    expect(perRollBiscuit.rows[1].wastageKg).toBe(0)
    expect(perRollBiscuit.rows[2].wastageKg).toBe(-0.2)
  })

  it('builds permanent 23-roll 4-colour inward seed and resets all inwards to 100% available stock', () => {
    const perm = buildPermanentFourColourInward()
    expect(perm.id).toBe(PERMANENT_4COL_INWARD_ID)
    expect(perm.pieces).toHaveLength(23)
    expect(perm.billQty).toBe(596.92)
    expect(perm.pieces.filter((p) => p.colour === 'Biscuit').map((p) => [p.qty, p.layQty])).toEqual([
      [25.02, 6],
      [25.6, 8],
      [25.4, 8],
      [25.4, 8],
      [26.2, 9],
    ])
    expect(perm.pieces.filter((p) => p.colour === 'Airforce')[0]).toMatchObject({ qty: 26.4, layQty: 8 })
    expect(perm.pieces.every((p) => p.usedQty === 0)).toBe(true)

    const full = buildFullAvailableDemo()
    // Only the new-format demo production P-0020 (Dot Net) remains; every other inward is 100% available
    expect(full.productions.map((p) => p.no)).toEqual(['P-0020'])
    expect(full.inwards.some((i) => i.id === PERMANENT_4COL_INWARD_ID)).toBe(true)
    expect(full.inwards.filter((i) => i.fabrics[0]?.name !== 'Dot Net').every((i) => i.pieces.every((p) => p.usedQty === 0))).toBe(true)
  })

  it('produces distinct with-wastage vs without-wastage costs when colour cutting remainder is recorded as wastage', () => {
    const inw: Inward = {
      id: 'in_cost',
      no: 'KNR-C/26-27',
      grd: '2026-12-20',
      date: '2026-12-20',
      supplier: 'Sri Balaji Fabrics',
      billNo: 'B1',
      billDate: '2026-12-20',
      billUnit: 'kg',
      billQty: 127.62,
      billAmount: 31266.9,
      fabrics: [{ id: 'f1', name: 'ZURIC 4 way lycra', price: 245 }],
      pieces: [{ id: 'p1', sno: 1, fabricId: 'f1', type: 'Roll', qty: 127.62, usedQty: 127.62, rate: 245, colour: 'Biscuit' }],
      createdAt: '2026-12-20T10:00',
      fabric: 'ZURIC 4 way lycra',
      measure: 'kg',
      rate: 245,
    }
    const colourSummary = calcCuttingColourSummary({
      id: 'c_bis',
      colour: 'Biscuit',
      rows: [{ id: 'r1', weightKg: 127.62, laySize: 'M/3, L/3, XL/3, 2XL/3', layAvgKg: '3.20', layQty: '39' }],
      rolls: [],
      laySize: 'M/3, L/3, XL/3, 2XL/3',
      layAvgKg: '3.20',
      balanceDisposition: 'wastage',
    })
    const prod: Production = {
      id: 'p_bis',
      no: 'P-14',
      miId: 'MI212',
      createdAt: '2026-12-20T10:00',
      measure: 'kg',
      takes: [{ pieceId: 'p1', inwardId: 'in_cost', qty: 127.62, rate: 245 }],
      style: {
        styleName: 'Test',
        styleId: 'T-1',
        product: 'T-Shirt',
        gender: 'Men',
        model: 'Regular',
        boxMode: '',
        status: 'Regular',
        sleeves: 'Half',
        fabric: 'ZURIC 4 way lycra',
      },
      bom: [{ id: 'b1', item: 'Thread', qtyPerPiece: 1, unit: 'pcs', rate: 8 }],
      steps: [
        step('cutting', 'submitted', {
          submittedAt: '2026-12-20T11:00',
          form: form({
            laySize: 'M/3, L/3, XL/3, 2XL/3',
            prodQty: String(colourSummary.prodQty),
            consumed: String(colourSummary.consumedQty),
            reusableLeftover: String(colourSummary.reusableBalance),
            scrapWastage: String(colourSummary.scrapWastage),
            wastage: String(colourSummary.scrapWastage),
          }),
        }),
      ],
      current: 'cutting',
      orderQty: 0,
      fabricPerPiece: 0,
      charges: { ...emptyCharges(), cutting: 10, stitching: 20 },
      balanceReturns: [],
    }
    const dbMock: DB = {
      version: 6,
      inwards: [inw],
      styles: [],
      materials: [],
      productions: [prod],
      colourImages: {},
      nextInward: 2,
      nextProduction: 2,
      nextIssue: 2,
    }

    const cb = costBreakdown(dbMock, prod)
    expect(cb.pieces).toBe(468)
    expect(cb.wastage).toBe(2.82)
    expect(cb.reusableLeftover).toBe(0)
    expect(cb.fabric).toBe(31266.9)
    expect(cb.fabricWithoutWastage).toBe(30576)
    expect(cb.perPiece).toBeGreaterThan(cb.perPieceWithoutWastage)
    expect(cb.perPiece).toBe(104.81)
    expect(cb.perPieceWithoutWastage).toBe(103.33)
  })
})

describe('BOM pcs / N pcs unit multipliers', () => {
  it('parses piece multipliers safely from both new ("2 pcs") and legacy ("pcs2") strings', () => {
    expect(pcsUnitCount('pcs')).toBe(1)
    expect(pcsUnitCount('1 pcs')).toBe(1)
    expect(pcsUnitCount('2 pcs')).toBe(2)
    expect(pcsUnitCount('3PCS')).toBe(3)
    expect(pcsUnitCount('4 pc')).toBe(4)
    expect(pcsUnitCount('pcs1')).toBe(1)
    expect(pcsUnitCount('pcs2')).toBe(2)
    expect(pcsUnitCount('PCS 3')).toBe(3)
    expect(pcsUnitCount('pc4')).toBe(4)
    expect(pcsUnitCount('pcs0')).toBe(1)
    expect(pcsUnitCount('0 pcs')).toBe(1)
    expect(pcsUnitCount('gross')).toBe(1)
    expect(pcsUnitCount('kg')).toBe(1)
  })

  it('computes rate per piece as multiplier × base rate without double-multiplying and formats paise', async () => {
    const { fromBomDraft, toBomDraft } = await import('../components/Controls')
    const draft = [
      { id: '1', item: 'MAIN LABLE', unit: '1 pcs', rate: '1.5' },
      { id: '2', item: 'BUTTER PAPER', unit: '1 pcs', rate: '0.5' },
      { id: '3', item: 'MRPSTIKKAR & TAG', unit: '1 pcs', rate: '2' },
      { id: '4', item: 'PAKING COVER', unit: '1 pcs', rate: '5' },
      { id: '5', item: 'MASTER BOX', unit: '2 pcs', rate: '4' },
      { id: '6', item: 'LOGO STIKKAR', unit: '1 pcs', rate: '1' },
      { id: '7', item: 'MASTER CORTOON', unit: '1 pcs', rate: '2' },
    ]
    const saved = fromBomDraft(draft)
    expect(saved.find((b) => b.id === '5')).toEqual({
      id: '5',
      item: 'MASTER BOX',
      qtyPerPiece: 2,
      unit: '2 pcs',
      rate: 4,
    })
    expect(bomRowAmount(saved.find((b) => b.id === '5')!)).toBe(8)
    expect(bomPerPiece(saved)).toBe(20)

    // Reloading into editor keeps base rate formatted with paise (does NOT become 8 -> 16)
    const reloaded = toBomDraft(saved)
    expect(reloaded.find((b) => b.id === '5')?.rate).toBe('4.00')
    expect(reloaded.find((b) => b.id === '1')?.rate).toBe('1.50')
    expect(bomPerPiece(fromBomDraft(reloaded))).toBe(20)
  })
})

describe('Multi-lump / roll pcsCount on Inward pieces (FS/11103)', () => {
  it('defaults missing/invalid pcsCount to 1 and sums physical counts without multiplying qty or value', () => {
    expect(piecePcsCount({})).toBe(1)
    expect(piecePcsCount({ pcsCount: 0 })).toBe(1)
    expect(piecePcsCount({ pcsCount: 2 })).toBe(2)

    const qtys = [195.2, 192.8, 188.8, 206.2, 197.8, 188.0, 203.6, 197.8, 193.6]
    const inw: Inward = {
      id: 'inw_fs11103',
      no: 'FS/11103',
      grd: '2026-12-14',
      date: '2026-12-14',
      supplier: 'AMARJYOTI TEX FAB',
      billNo: 'FS/11103',
      billDate: '2026-12-14',
      billAmount: 179907.6,
      billUnit: 'm',
      billQty: 1763.8,
      fabrics: [{ id: 'f1', name: 'MINI LACHKA', price: 102 }],
      pieces: qtys.map((q, i) => ({
        id: `p${i + 1}`,
        sno: i + 1,
        fabricId: 'f1',
        type: 'Lump' as const,
        qty: q,
        pcsCount: 2,
        unit: 'm' as const,
        usedQty: 0,
        rate: 102,
      })),
      createdAt: '2026-12-14T18:03',
    }
    const totals = inwardFabricTotals(inw)
    expect(totals.lumps).toBe(18)
    expect(totals.rolls).toBe(0)
    expect(totals.pieces).toBe(18)
    expect(totals.totalM).toBe(1763.8)
    expect(totals.totalValue).toBe(179907.6)
  })
})
