import { describe, expect, it } from 'vitest'
import { emptyCharges, EMPTY_FORM } from './constants'
import {
  canReturnBalance,
  chargeTotal,
  costBreakdown,
  costPerPiece,
  cuttingSizes,
  defaultIssuedQty,
  fabricBalance,
  fabricConsumed,
  fabricRequired,
  finalPieces,
  finishedGoods,
  finishedQty,
  NOT_SPLIT,
  gridTotal,
  jobWorkerTotals,
  jobWorkPending,
  rawMaterial,
  sortSizes,
} from './derived'
import type { DB, Inward, Production, Step, StepStatus, UnitId, WorkForm } from './types'

const form = (f: Partial<WorkForm>): WorkForm => ({ ...EMPTY_FORM, ...f })

function step(unit: UnitId, status: StepStatus, extra: Partial<Step> = {}): Step {
  return { unit, status, sendBacks: 0, doneBy: 'own', receipts: [], ...extra }
}

/** One inward with two rolls: 260 + 250 = 510 kg @ ₹100 */
function inward(): Inward {
  return {
    id: 'in1',
    no: 'KNR1/26-27',
    date: '2026-12-01',
    supplier: 'Tirupathi',
    billNo: '',
    billDate: '2026-12-01',
    fabric: 'Imported Lycra',
    measure: 'kg',
    billQty: 510,
    rate: 100,
    billAmount: 51000,
    pieces: [
      { id: 'a', sno: 1, type: 'Roll', qty: 260, rate: 100, usedIn: 'p1' },
      { id: 'b', sno: 2, type: 'Roll', qty: 250, rate: 100, usedIn: 'p1' },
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
    pieceRefs: [
      { inwardId: 'in1', pieceId: 'a' },
      { inwardId: 'in1', pieceId: 'b' },
    ],
    style: { styleName: 'Sprit', styleId: 'T 553', product: 'Cargo Lower', gender: 'Men', model: 'Regular', boxMode: '20', status: 'Regular', sleeves: 'N/A', fabric: 'Imported Lycra' },
    bom: [{ id: 'b1', item: 'Labels', qty: 1000, unit: 'pcs', amount: 8000 }],
    steps,
    current: null,
    orderQty: 1000,
    fabricPerPiece: 0.5,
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
})

const cutting = step('cutting', 'confirmed', {
  confirmedAt: '2026-12-02T18:00',
  form: form({ laySize: '28-30-32-34', prodQty: '1000', consumed: '495', wastage: '5' }),
})

describe('A. Raw material', () => {
  it('fabric required = order qty × fabric per piece', () => {
    expect(fabricRequired({ orderQty: 1000, fabricPerPiece: 0.5 })).toBe(500)
    expect(fabricRequired({ orderQty: 1000, fabricPerPiece: 0 })).toBe(0)
  })

  it('matches the example: 500 / 510 / 495 / 5 / balance 15', () => {
    const p = production([cutting, step('dispatch', 'not_started')])
    const r = rawMaterial(db(p), p)
    expect(r.required).toBe(500)
    expect(r.issued).toBe(510)
    expect(r.consumed).toBe(495)
    expect(r.wastage).toBe(5)
    expect(r.wastagePct).toBe(0.98)
    expect(r.balance).toBe(15)
    expect(r.extra).toBe(10)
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

  it('next issued qty is the last confirmed Production QTY, else order qty', () => {
    expect(defaultIssuedQty(production([step('cutting', 'not_started')]))).toBe(1000)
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

describe('E. Costing', () => {
  it('matches the example: ₹49,000 · ₹500 · total ₹79,500 · ₹81.12 per piece', () => {
    const p = production(
      [cutting, step('packing', 'confirmed', { confirmedAt: '2026-12-08T10:00', form: form({ prodQty: '980' }) }), step('dispatch', 'not_started')],
      {
        balanceReturns: [{ date: '2026-12-03', qty: 15, pieceId: 'r1' }],
        charges: {
          cutting: { mode: 'perPiece', amount: 2 },
          stitching: { mode: 'perPiece', amount: 15 },
          finishing: { mode: 'perPiece', amount: 3 },
          packing: { mode: 'perPiece', amount: 2 },
        },
      },
    )
    const c = costBreakdown(db(p), p)
    expect(c.fabric).toBe(49000)
    expect(c.wastageCost).toBe(500)
    expect(c.accessories).toBe(8000)
    expect(c.charges).toEqual({ cutting: 2000, stitching: 15000, finishing: 3000, packing: 2000 })
    expect(c.total).toBe(79500)
    expect(c.finalPieces).toBe(980)
    expect(c.piecesEstimate).toBe(false)
    expect(c.perPiece).toBe(81.12)
  })

  it('per-piece vs total charges', () => {
    expect(chargeTotal({ mode: 'perPiece', amount: 15 }, 1000)).toBe(15000)
    expect(chargeTotal({ mode: 'total', amount: 15000 }, 1000)).toBe(15000)
    expect(costPerPiece(79500, 0)).toBe(0)
  })

  it('final pieces fall back to order qty as an estimate', () => {
    expect(finalPieces(production([step('cutting', 'sent')]))).toEqual({ qty: 1000, estimate: true })
    expect(finalPieces(production([cutting]))).toEqual({ qty: 1000, estimate: false })
  })
})
