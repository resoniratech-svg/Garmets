import { describe, expect, it } from 'vitest'
import { emptyCharges, EMPTY_FORM, productionTypeInfo } from './constants'
import {
  autoTake,
  bomPerPiece,
  canReturnBalance,
  chargesPerPiece,
  costBreakdown,
  costPerPiece,
  cuttingSizes,
  defaultIssuedQty,
  fabricBalance,
  fabricConsumed,
  finalPieces,
  finishedGoods,
  finishedQty,
  gridTotal,
  inwardFabricTotals,
  jobWorkerTotals,
  jobWorkPending,
  NOT_SPLIT,
  pieceAvailable,
  productionTypeOf,
  rawMaterial,
  sortSizes,
  styleCategory,
  styleCategoryGroups,
} from './derived'
import { seedStyles } from './styles'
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
      { fabricId: 'fa', name: 'Dot Net', price: 180, lumps: 1, rolls: 1, pieces: 2, qty: 100, value: 18000 },
      { fabricId: 'fb', name: 'Mario Rib', price: 210, lumps: 1, rolls: 0, pieces: 1, qty: 100, value: 21000 },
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
    expect(upgraded.version).toBe(6)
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
  it('classifies products into SHIRTS, T-SHIRTS, LOWERS, SHORTS, and BOXERS', () => {
    expect(styleCategory('Shirt')).toBe('SHIRTS')
    expect(styleCategory('Round Neck Tshirt')).toBe('T-SHIRTS')
    expect(styleCategory('T-shirt')).toBe('T-SHIRTS')
    expect(styleCategory('Basic Plain R/N')).toBe('T-SHIRTS')
    expect(styleCategory('Cargo Lower')).toBe('LOWERS')
    expect(styleCategory('Long Short')).toBe('SHORTS')
    expect(styleCategory('Cargo Shorts')).toBe('SHORTS')
    expect(styleCategory('Boxers')).toBe('BOXERS')
    expect(styleCategory('Boxer Shorts')).toBe('BOXERS')
  })

  it('groups seeded styles into the 5 categories in order', () => {
    const groups = styleCategoryGroups(seedStyles('2026-01-01T00:00:00.000Z'))
    expect(groups.map((g) => g.category)).toEqual(['SHIRTS', 'T-SHIRTS', 'LOWERS', 'SHORTS', 'BOXERS'])
    expect(groups.find((g) => g.category === 'SHIRTS')?.total).toBe(1)
    expect(groups.find((g) => g.category === 'T-SHIRTS')?.total).toBe(21)
    expect(groups.find((g) => g.category === 'LOWERS')?.total).toBe(1)
    expect(groups.find((g) => g.category === 'SHORTS')?.total).toBe(1)
    expect(groups.find((g) => g.category === 'BOXERS')?.total).toBe(0)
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
