import { describe, expect, it } from 'vitest'
import {
  canSend,
  chargesByPerson,
  costPerCutting,
  cutBySizeHint,
  cuttingFormError,
  cuttingFormHints,
  cuttingSummary,
  endBits,
  issuePending,
  partsReadyForNext,
  piecesPerLay,
  productionCost,
  avgRateOf,
} from './derived'
import { buildFlowDemo } from './flowDemo'
import * as flow from './flowApi'
import { migrate } from './store'
import type { DB, Production } from './types'

const demoDb = (): DB => {
  const d = buildFlowDemo()
  return { inwards: d.inwards, productions: [d.production], styles: d.styles, people: d.people, nextInward: 1528, nextProduction: 21, nextIssue: 121, version: 7 }
}
const p20 = (db: DB): Production => db.productions.find((p) => p.no === 'P-0020')!
const people = (db: DB) => db.people ?? []

describe('size grid & cutting form', () => {
  it('piecesPerLay sums the bottom row', () => {
    expect(piecesPerLay([{ size: 'M', value: 3 }, { size: 'L', value: 3 }, { size: 'XL', value: 3 }, { size: '2XL', value: 3 }])).toBe(12)
    expect(piecesPerLay([{ size: '', value: 5 }, { size: '28', value: 2 }])).toBe(2)
    expect(piecesPerLay(undefined)).toBe(0)
  })

  it('cutBySizeHint = value × Lay QTY', () => {
    expect(cutBySizeHint([{ size: 'M', value: 3 }, { size: 'L', value: 3 }], 40)).toEqual([
      { size: 'M', pcs: 120 },
      { size: 'L', pcs: 120 },
    ])
  })

  it('hints are offered, never applied', () => {
    expect(cuttingFormHints({ layMarkingQty: 12, layQty: 40, layMarkingAvg: 2.9, rollWeight: 120, consumedFabric: 116 })).toEqual({
      cuttingQty: 480,
      onePcAvg: 0.242,
      balance: 4,
    })
    expect(cuttingFormHints({ layMarkingQty: 0, layQty: 0, layMarkingAvg: 0, rollWeight: 0, consumedFabric: 0 })).toEqual({ cuttingQty: null, onePcAvg: null, balance: null })
  })

  it('cut pieces by size must total Cutting Quantity', () => {
    const f = { rollWeight: 1, layMarkingQty: 12, onePcAvg: 0, layQty: 40, cuttingQty: 480, consumedFabric: 0, balance: 0, cutBySize: [{ size: 'M', pcs: 470 }] }
    expect(cuttingFormError(f)).toMatch(/total 470/)
    expect(cuttingFormError({ ...f, cutBySize: [{ size: 'M', pcs: 480 }] })).toBeNull()
    expect(cuttingFormError({ ...f, cuttingQty: 0 })).toMatch(/Cutting Quantity/)
  })
})

describe('cutting summary & end bits (demo P-0020)', () => {
  it('matches the demo totals', () => {
    const s = cuttingSummary(p20(demoDb()))
    expect(s.fabricIssued).toBe(300)
    expect(s.sumRollWeight).toBe(290)
    expect(s.notGiven).toBe(10)
    expect(s.sumConsumed).toBe(272.9)
    expect(s.sumBalance).toBe(17.1)
    expect(s.endBits).toBe(27.1)
    expect(endBits(p20(demoDb()))).toBe(27.1)
  })

  it('end bits go to one new cutting C4 · End bits with 27.1 kg', () => {
    const db = demoDb()
    const c4 = flow.createEndBitsCutting(db, 'prod_p0020')
    expect(c4.no).toBe(4)
    expect(c4.isEndBits).toBe(true)
    expect(c4.fabricToUse).toBe(27.1)
    expect(cuttingSummary(p20(db)).endBitsAvailable).toBe(0)
    expect(() => flow.createEndBitsCutting(db, 'prod_p0020')).toThrow(/No end bits/)
  })

  it('an end-bits cutting does not count as new fabric given out', () => {
    const db = demoDb()
    const c4 = flow.createEndBitsCutting(db, 'prod_p0020')
    const c = p20(db).cuttings!.find((x) => x.id === c4.id)!
    const done = p20(db).cuttings!.find((x) => x.no === 1)!
    c.status = 'confirmed'
    c.form = { ...done.form!, rollWeight: 27, consumedFabric: 20, balance: 7 }
    const s = cuttingSummary(p20(db))
    expect(s.notGiven).toBe(10)
    expect(s.endBits).toBe(7.1)
  })

  it('end bits wait until every cutting is submitted', () => {
    const db = demoDb()
    flow.addCutting(db, 'prod_p0020', {
      colour: 'Red',
      styleId: 'sty_t404',
      styleSnapshot: { ...flow.blankStyle(), styleName: 'Shorts', styleId: 'T 404' },
      sizeGrid: [{ size: 'M', value: 2 }],
      layMarkingAvg: 1.5,
      bom: [],
      charges: db.styles[0].charges,
      personId: 'per_mahesh',
    })
    const s = cuttingSummary(p20(db))
    expect(s.openCuttings).toBe(1)
    expect(s.endBitsAvailable).toBe(0)
    expect(() => flow.createEndBitsCutting(db, 'prod_p0020')).toThrow(/Finish every cutting/)
  })
})

describe('moving cuttings through sections', () => {
  it('issuePending: 690 issued, 680 received → 10 pending', () => {
    const iss = p20(demoDb()).issues![0]
    const pend = issuePending(iss)
    expect(pend.issued).toBe(690)
    expect(pend.received).toBe(680)
    expect(pend.pending).toBe(10)
    expect(pend.rows.find((r) => r.size === '36')).toMatchObject({ issued: 42, received: 32, pending: 10 })
  })

  it('partsReadyForNext: nothing is ready while every part is with someone', () => {
    expect(partsReadyForNext(p20(demoDb()))).toEqual([])
  })

  it('canSend blocks a second person in the same section, and a part still in another section', () => {
    const db = demoDb()
    const p = p20(db)
    const c1 = { cuttingId: 'cut_p0020_c1', sizes: ['M', 'L', 'XL', '2XL'] }
    const same = canSend(p, [c1], 'printing', 'per_sana', people(db))
    expect(same.ok).toBe(false)
    expect(same.reasons).toContain('C1 is already with Ravi Prints in Printing')
    const other = canSend(p, [c1], 'stitching', 'per_ss', people(db))
    expect(other.reasons).toContain('C1 is still with Ravi Prints in Printing')
    expect(canSend(p, [c1], 'printing', 'per_ss', people(db)).reasons).toContain('SS Garment does not work in Printing')
  })

  it('C1 + C2 go to one person in one issue; a Boys/Men split moves on its own', () => {
    const db = demoDb()
    const p = p20(db)
    // Finish printing for C1 + C2 and confirm it
    flow.addIssueReceipt(db, p.id, 'iss_p0020_1', [{ cuttingId: 'cut_p0020_c2', size: '36', pcs: 10 }])
    expect(() => flow.addIssueReceipt(db, p.id, 'iss_p0020_1', [{ cuttingId: 'cut_p0020_c2', size: '36', pcs: 1 }])).toThrow(/only 0 pending/)
    flow.submitIssue(db, p.id, 'iss_p0020_1')
    flow.confirmIssue(db, p.id, 'iss_p0020_1')
    const ready = partsReadyForNext(p20(db))
    expect(ready.map((r) => [r.cuttingId, r.total, r.from])).toEqual([
      ['cut_p0020_c1', 480, 'printing'],
      ['cut_p0020_c2', 210, 'printing'],
    ])
    const iss = flow.sendToNextSection(db, p.id, {
      parts: ready.map((r) => ({ cuttingId: r.cuttingId, sizes: r.sizes })),
      section: 'stitching',
      personId: 'per_ss',
      jobCard: { work: 'Stitch', how: '', photos: [], bomItems: [], chargePerPc: 12 },
    })
    expect(iss.issuedQty).toBe(690)
    expect(iss.miStage).toBe('MI120/4')
    // Second person in Stitching for C1 is blocked
    expect(canSend(p20(db), [{ cuttingId: 'cut_p0020_c1', sizes: ['M'] }], 'stitching', 'per_ss', people(db)).ok).toBe(false)

    // C3 Boys in printing, C3 Men in stitching: separate parts
    const p3 = p20(db)
    expect(p3.issues!.find((i) => i.id === 'iss_p0020_2')!.issuedQty).toBe(72)
    expect(p3.issues!.find((i) => i.id === 'iss_p0020_3')!.issuedQty).toBe(72)
    flow.acceptIssue(db, p.id, 'iss_p0020_2')
    flow.addIssueReceipt(db, p.id, 'iss_p0020_2', [
      { cuttingId: 'cut_p0020_c3', size: '28', pcs: 24 },
      { cuttingId: 'cut_p0020_c3', size: '30', pcs: 24 },
      { cuttingId: 'cut_p0020_c3', size: '32', pcs: 24 },
    ])
    flow.submitIssue(db, p.id, 'iss_p0020_2')
    flow.confirmIssue(db, p.id, 'iss_p0020_2')
    const boys = partsReadyForNext(p20(db)).find((r) => r.cuttingId === 'cut_p0020_c3')!
    expect(boys.sizes).toEqual(['28', '30', '32'])
    expect(boys.groupName).toBe('Boys')
    // Boys to SS Garment in Stitching while Men are there with the same person: allowed (one person per part per section)
    expect(canSend(p20(db), [{ cuttingId: 'cut_p0020_c3', sizes: boys.sizes }], 'stitching', 'per_ss', people(db)).ok).toBe(true)
  })

  it('submit needs Pending 0', () => {
    const db = demoDb()
    expect(() => flow.submitIssue(db, 'prod_p0020', 'iss_p0020_1')).toThrow(/Pending 10/)
  })

  it('the production closes only when every part of every cutting is dispatched and confirmed', () => {
    const db = demoDb()
    const id = 'prod_p0020'
    const finish = (issueId: string) => {
      const iss = p20(db).issues!.find((i) => i.id === issueId)!
      if (iss.status === 'sent') flow.acceptIssue(db, id, issueId)
      const pend = issuePending(iss).rows.filter((r) => r.pending > 0)
      if (pend.length) flow.addIssueReceipt(db, id, issueId, pend.map((r) => ({ cuttingId: r.cuttingId, size: r.size, pcs: r.pending })))
      flow.submitIssue(db, id, issueId)
      flow.confirmIssue(db, id, issueId)
    }
    ;['iss_p0020_1', 'iss_p0020_2', 'iss_p0020_3'].forEach(finish)
    const sendAll = () =>
      partsReadyForNext(p20(db)).map((r) =>
        flow.sendToNextSection(db, id, { parts: [{ cuttingId: r.cuttingId, sizes: r.sizes }], section: 'dispatch', personId: 'per_dispatch', jobCard: { work: '', how: '', photos: [], bomItems: [], chargePerPc: 0 } }),
      )
    const dispatches = sendAll()
    expect(dispatches).toHaveLength(4)
    dispatches.slice(0, 3).forEach((d) => finish(d.id))
    expect(p20(db).closedAt).toBeUndefined()
    finish(dispatches[3].id)
    expect(p20(db).closedAt).toBeTruthy()
  })
})

describe('costing', () => {
  it('per cutting and per production', () => {
    const p = p20(demoDb())
    const rate = avgRateOf(p)
    // (70+60)×180 + 110×190 + 60×175 = 23400 + 20900 + 10500 = 54800 / 300
    expect(rate).toBeCloseTo(182.667, 2)
    const c1 = costPerCutting(p.cuttings![0], rate)
    expect(c1.fabricCost).toBe(21189.33)
    expect(c1.balanceCost).toBe(730.67)
    expect(c1.bomPc).toBe(6.1)
    expect(c1.chargesPc).toBe(19.5)
    expect(c1.costPerPc).toBe(69.74)
    const all = productionCost(p)
    expect(all.pieces).toBe(834)
    expect(all.endBitsValue).toBe(4950.27)
  })

  it('job charges by person: Ravi Prints 690 × ₹3 = ₹2,070 on the C1 + C2 issue', () => {
    const db = demoDb()
    const ravi = chargesByPerson(db.productions, people(db)).find((r) => r.name === 'Ravi Prints')!
    expect(ravi.lines[0]).toMatchObject({ pieces: 690, rate: 3, amount: 2070 })
    expect(ravi.amount).toBe(2070 + 216)
  })
})

describe('owner cuttings & cutting master', () => {
  it('add → send → receive → note → submit → send back → submit → confirm', () => {
    const db = demoDb()
    const c = flow.addCutting(db, 'prod_p0020', {
      colour: 'Red',
      styleId: 'sty_t404',
      styleSnapshot: { ...flow.blankStyle(), styleName: 'Shorts', styleId: 'T 404' },
      sizeGrid: [
        { size: 'M', value: 2 },
        { size: 'L', value: 2 },
      ],
      layMarkingAvg: 1.5,
      bom: [],
      charges: db.styles[0].charges,
      personId: 'per_mahesh',
    })
    expect(c.no).toBe(4)
    flow.sendCuttingToMaster(db, 'prod_p0020', c.id)
    flow.updateCutting(db, 'prod_p0020', c.id, { ...c, layMarkingAvg: 1.6 })
    flow.receiveCutting(db, 'prod_p0020', c.id)
    expect(() => flow.updateCutting(db, 'prod_p0020', c.id, { ...c })).toThrow(/already received/)
    flow.addCuttingNote(db, 'prod_p0020', c.id, 'Started')
    const form = { rollWeight: 10, layMarkingQty: 4, onePcAvg: 0.4, layQty: 5, cuttingQty: 20, consumedFabric: 8, balance: 2, cutBySize: [{ size: 'M', pcs: 10 }, { size: 'L', pcs: 9 }] }
    expect(() => flow.submitCutting(db, 'prod_p0020', c.id, form)).toThrow(/total 19/)
    flow.submitCutting(db, 'prod_p0020', c.id, { ...form, cutBySize: [{ size: 'M', pcs: 10 }, { size: 'L', pcs: 10 }] })
    flow.sendBackCutting(db, 'prod_p0020', c.id, 'Check L')
    flow.submitCutting(db, 'prod_p0020', c.id, { ...form, cutBySize: [{ size: 'M', pcs: 10 }, { size: 'L', pcs: 10 }] })
    const done = flow.confirmCutting(db, 'prod_p0020', c.id)
    expect(done.status).toBe('confirmed')
    expect(done.layMarkingAvg).toBe(1.6)
    expect(done.notes[0].text).toBe('Started')
    expect(partsReadyForNext(p20(db)).find((r) => r.cuttingId === c.id)?.total).toBe(20)
  })

  it('old productions are read-only', () => {
    const db = demoDb()
    db.productions.push({ ...structuredClone(p20(db)), id: 'old', no: 'P-0001', notesFormatVersion: undefined })
    expect(() => flow.addCuttingNote(db, 'old', 'cut_p0020_c1', 'x')).toThrow(/old format/)
  })
})

describe('v7 upgrade', () => {
  it('adds people from old job workers and keeps old productions as they are', () => {
    const db = demoDb()
    delete db.people
    db.version = 6
    db.productions.push({
      ...structuredClone(p20(db)),
      id: 'old',
      no: 'P-0001',
      notesFormatVersion: undefined,
      cuttings: undefined,
      issues: undefined,
      steps: [{ unit: 'stitching', status: 'confirmed', sendBacks: 0, doneBy: 'jobWorker', jobWorker: 'Suresh', receipts: [] }],
    })
    const up = migrate(db)
    expect(up.version).toBe(7)
    expect(up.people).toEqual([expect.objectContaining({ name: 'Suresh', type: 'outside', sections: ['stitching'], active: true })])
    expect(up.productions.find((p) => p.id === 'old')!.cuttings).toBeUndefined()
  })
})

describe('finished goods from packing', () => {
  it('packing receipts by colour and size feed Finished Goods; dispatch takes them out', async () => {
    const { finishedGoods } = await import('./derived')
    const db = demoDb()
    const id = 'prod_p0020'
    const finish = (issueId: string) => {
      const iss = p20(db).issues!.find((i) => i.id === issueId)!
      if (iss.status === 'sent') flow.acceptIssue(db, id, issueId)
      const pend = issuePending(iss).rows.filter((r) => r.pending > 0)
      if (pend.length) flow.addIssueReceipt(db, id, issueId, pend.map((r) => ({ cuttingId: r.cuttingId, size: r.size, pcs: r.pending })))
      flow.submitIssue(db, id, issueId)
      flow.confirmIssue(db, id, issueId)
    }
    const blank = { work: '', how: '', photos: [], bomItems: [], chargePerPc: 0 }
    ;['iss_p0020_1', 'iss_p0020_2', 'iss_p0020_3'].forEach(finish)
    const pack = flow.sendToNextSection(db, id, { parts: [{ cuttingId: 'cut_p0020_c1', sizes: ['M', 'L', 'XL', '2XL'] }], section: 'packing', personId: 'per_pack', jobCard: blank })
    finish(pack.id)
    const black = finishedGoods(db).find((r) => r.colour === 'Black')!
    expect(black.style).toBe('Shorts / T 404')
    expect(black.packed).toEqual({ M: 120, L: 120, XL: 120, '2XL': 120 })
    const disp = flow.sendToNextSection(db, id, { parts: [{ cuttingId: 'cut_p0020_c1', sizes: ['M', 'L', 'XL', '2XL'] }], section: 'dispatch', personId: 'per_dispatch', jobCard: blank })
    finish(disp.id)
    expect(finishedGoods(db).find((r) => r.colour === 'Black')!.inHand).toEqual({ M: 0, L: 0, XL: 0, '2XL': 0 })
  })
})
