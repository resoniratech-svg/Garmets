import { describe, expect, it } from 'vitest'
import {
  addConditionalRoute,
  addCuttingEntry,
  addInward,
  assignCuttingMaster,
  assignDepartmentCuttings,
  createEndBitsCuttingTask,
  createProduction,
  recordDepartmentWork,
  saveCuttingEntryForm,
  saveCuttingNotes,
  setCuttingStatus,
  updateConditionalRouteProgress,
} from './api'
import { emptyCharges } from './constants'
import { buildFullAvailableDemo } from './demo'
import { costBreakdown, cuttingEntriesOf } from './derived'
import { computeUnitReconciliation } from '../components/CuttingSummarySection'
import type { DB } from './types'

function makeCleanDb(): DB {
  const db = buildFullAvailableDemo()
  // Add dedicated KG and Meter rolls for PRD-TEST-001
  addInward(db, {
    grd: '2026-12-26',
    no: 'TST-KG-1',
    supplier: 'Test Knits',
    supplierLocation: 'Tiruppur',
    transport: 'VRL',
    lrNo: 'LR-1',
    billNo: 'B-1',
    billDate: '2026-12-26',
    billAmount: 30000,
    billUnit: 'kg',
    billQty: 100,
    fabrics: [{ id: 'fk1', name: '4Way Lycra Test', price: 300, colour: 'Black' }],
    pieces: [
      { fabricId: 'fk1', type: 'Roll', qty: 50, unit: 'kg', colour: 'Black' },
      { fabricId: 'fk1', type: 'Roll', qty: 50, unit: 'kg', colour: 'Navy' },
    ],
  })
  addInward(db, {
    grd: '2026-12-26',
    no: 'TST-M-1',
    supplier: 'Test Woven',
    supplierLocation: 'Surat',
    transport: 'SRMT',
    lrNo: 'LR-2',
    billNo: 'B-2',
    billDate: '2026-12-26',
    billAmount: 20000,
    billUnit: 'm',
    billQty: 200,
    fabrics: [{ id: 'fm1', name: 'Cotton Twill Test', price: 100, colour: 'White' }],
    pieces: [
      { fabricId: 'fm1', type: 'Lump', qty: 100, unit: 'm', colour: 'White' },
      { fabricId: 'fm1', type: 'Lump', qty: 100, unit: 'm', colour: 'Sky Blue' },
    ],
  })
  return db
}

describe('PRD-TEST-001: Multi-cutting, End Bits, Assignments & Conditional Routing', () => {
  it('runs complete 4-cutting workflow with KG/M separation, End Bits task, and conditional routing', () => {
    const db = makeCleanDb()
    const kgInw = db.inwards.find((i) => i.no === 'TST-KG-1')!
    const mInw = db.inwards.find((i) => i.no === 'TST-M-1')!

    // 1. Create PRD-TEST-001 with C1 (Shorts, KG, Ramesh)
    const prod = createProduction(db, {
      no: 'PRD-TEST-001',
      units: ['cutting', 'printing', 'stitching', 'packing', 'dispatch'],
      cuttingEntries: [
        {
          name: 'C1',
          measure: 'kg',
          manufacturingMethod: 'inHouse',
          productCategory: 'Sports Wear',
          productType: 'Shorts',
          colours: ['Black'],
          sizePlan: [
            { id: 's1', label: 'M', qty: 40 },
            { id: 's2', label: 'L', qty: 40 },
          ],
          layMarkingGrid: [
            { id: 'g1', size: 'M', qty: 3 },
            { id: 'g2', size: 'L', qty: 3 },
          ],
          colourLayAvgs: { black: '2.50' },
          assignedMaster: 'Ramesh',
          ownerInstructions: 'Check elastic tension',
          applicableUnits: ['cutting', 'printing', 'stitching', 'packing', 'dispatch'],
          takes: [{ inwardId: kgInw.id, pieceId: kgInw.pieces[0].id, qty: 50 }],
          style: { styleName: 'Style A', styleId: 'SA-01', product: 'Shorts', gender: 'Men', model: 'Regular', boxMode: '20', status: 'Regular', sleeves: 'N/A', fabric: '4Way Lycra Test', colour: 'Black' },
          bom: [{ item: 'Elastic', qtyPerPiece: 1, unit: 'pcs', rate: 5 }],
          charges: { ...emptyCharges(), cutting: 3, printing: 4, stitching: 12 },
        },
      ],
    })

    // 2. Add C2 (Lowers, KG, Mahesh)
    const c2 = addCuttingEntry(db, prod.id, {
      name: 'C2',
      measure: 'kg',
      manufacturingMethod: 'outside',
      productCategory: 'Sports Wear',
      productType: 'Lowers',
      colours: ['Navy'],
      layMarkingGrid: [
        { id: 'g3', size: 'XL', qty: 2 },
        { id: 'g4', size: '2XL', qty: 2 },
      ],
      colourLayAvgs: { navy: '3.00' },
      assignedMaster: 'Mahesh',
      applicableUnits: ['cutting', 'printing', 'stitching', 'packing', 'dispatch'],
      takes: [{ inwardId: kgInw.id, pieceId: kgInw.pieces[1].id, qty: 50 }],
      style: { styleName: 'Style B', styleId: 'SB-02', product: 'Lowers', gender: 'Men', model: 'Regular', boxMode: '20', status: 'Regular', sleeves: 'N/A', fabric: '4Way Lycra Test', colour: 'Navy' },
      bom: [{ item: 'Zip', qtyPerPiece: 2, unit: 'pcs', rate: 2.5 }],
      charges: { ...emptyCharges(), cutting: 4, printing: 6, stitching: 18 },
    })

    // 3. Add C3 (Men's Shirts, Meter, Ramesh)
    const c3 = addCuttingEntry(db, prod.id, {
      name: 'C3',
      measure: 'm',
      manufacturingMethod: 'inHouse',
      productCategory: 'Mens Wear',
      productType: "Men's Shirts",
      colours: ['White'],
      layMarkingGrid: [{ id: 'g5', size: '40', qty: 4 }],
      colourLayAvgs: { white: '6.00' },
      assignedMaster: 'Ramesh',
      applicableUnits: ['cutting', 'printing', 'stitching', 'packing', 'dispatch'],
      takes: [{ inwardId: mInw.id, pieceId: mInw.pieces[0].id, qty: 100 }],
      style: { styleName: 'Style C', styleId: 'SC-03', product: "Men's Shirts", gender: 'Men', model: 'Regular', boxMode: '20', status: 'Regular', sleeves: 'Full', fabric: 'Cotton Twill Test', colour: 'White' },
      bom: [{ item: 'Buttons', qtyPerPiece: 11, unit: 'pcs', rate: 0.5 }],
      charges: { ...emptyCharges(), cutting: 5, stitching: 22 },
    })

    // 4. Add C4 (Boys Shirts, Meter, Suresh — SKIPS Printing!)
    const c4 = addCuttingEntry(db, prod.id, {
      name: 'C4',
      measure: 'm',
      manufacturingMethod: 'outside',
      productCategory: 'Boys Wear',
      productType: 'Boys Shirts',
      colours: ['Sky Blue'],
      layMarkingGrid: [{ id: 'g6', size: '30', qty: 5 }],
      colourLayAvgs: { 'sky blue': '4.50' },
      assignedMaster: 'Suresh',
      applicableUnits: ['cutting', 'stitching', 'packing', 'dispatch'], // Printing skipped!
      takes: [{ inwardId: mInw.id, pieceId: mInw.pieces[1].id, qty: 100 }],
      style: { styleName: 'Style D', styleId: 'SD-04', product: 'Boys Shirts', gender: 'Boys', model: 'Regular', boxMode: '20', status: 'Regular', sleeves: 'Half', fabric: 'Cotton Twill Test', colour: 'Sky Blue' },
      bom: [{ item: 'Buttons', qtyPerPiece: 8, unit: 'pcs', rate: 0.5 }],
      charges: { ...emptyCharges(), cutting: 4, stitching: 15 },
    })

    const c1 = cuttingEntriesOf(prod)[0]
    expect(prod.cuttingEntries).toHaveLength(4)

    // Verify independent reassignment history
    assignCuttingMaster(db, prod.id, c1.id, 'Kiran', 'Temp cover')
    assignCuttingMaster(db, prod.id, c1.id, 'Ramesh', 'Returned to Ramesh')
    expect(c1.assignmentHistory?.length).toBeGreaterThanOrEqual(3)

    // Cutting Masters record cutting work + notes
    saveCuttingEntryForm(db, prod.id, c1.id, {
      laySize: 'M/3, L/3',
      layAvg: '2.50',
      layQty: '15',
      onePiece: '0.417',
      prodQty: '90',
      consumed: '37.5',
      reusableLeftover: '10',
      scrapWastage: '2.5',
      wastage: '2.5',
    }, 'confirmed')
    saveCuttingNotes(db, prod.id, c1.id, '10 kg reusable black end bits')
    setCuttingStatus(db, prod.id, c1.id, 'approved')

    saveCuttingEntryForm(db, prod.id, c2.id, {
      laySize: 'XL/2, 2XL/2',
      layAvg: '3.00',
      layQty: '14',
      onePiece: '0.75',
      prodQty: '56',
      consumed: '42',
      reusableLeftover: '5',
      scrapWastage: '3',
      wastage: '3',
    }, 'confirmed')

    saveCuttingEntryForm(db, prod.id, c3.id, {
      laySize: '40/4',
      layAvg: '6.00',
      layQty: '14',
      onePiece: '1.5',
      prodQty: '56',
      consumed: '84',
      reusableLeftover: '12',
      scrapWastage: '4',
      wastage: '4',
    }, 'confirmed')

    saveCuttingEntryForm(db, prod.id, c4.id, {
      laySize: '30/5',
      layAvg: '4.50',
      layQty: '18',
      onePiece: '0.9',
      prodQty: '90',
      consumed: '81',
      reusableLeftover: '14',
      scrapWastage: '5',
      wastage: '5',
    }, 'confirmed')

    // Verify KG & Meter reconciliation remain strictly separate!
    const kgRec = computeUnitReconciliation(db, prod, 'kg')
    const mRec = computeUnitReconciliation(db, prod, 'm')
    expect(kgRec.allocated).toBe(100)
    expect(kgRec.consumed).toBe(79.5)
    expect(kgRec.endBits).toBe(15)
    expect(kgRec.scrap).toBe(5.5)
    expect(kgRec.unreconciled).toBe(0)
    expect(kgRec.allocated).toBe(kgRec.consumed + kgRec.endBits + kgRec.scrap + kgRec.unreconciled)

    expect(mRec.allocated).toBe(200)
    expect(mRec.consumed).toBe(165)
    expect(mRec.endBits).toBe(26)
    expect(mRec.scrap).toBe(9)
    expect(mRec.unreconciled).toBe(0)
    expect(mRec.allocated).toBe(mRec.consumed + mRec.endBits + mRec.scrap + mRec.unreconciled)

    // Verify End Bits Cutting task creation does NOT deduct fresh inward stock!
    const usedBefore = kgInw.pieces[0].usedQty
    const endBitsTask = createEndBitsCuttingTask(db, prod.id, {
      name: 'End Bits Cutting',
      measure: 'kg',
      sourceEntryIds: [c1.id, c2.id],
      qty: 12,
      assignedMaster: 'Ramesh',
      style: { styleName: 'Kids Shorts', styleId: 'EB-01', product: 'Shorts', gender: 'Boys', model: 'Regular', boxMode: '20', status: 'Regular', sleeves: 'N/A', fabric: '4Way Lycra Test' },
      bom: [{ item: 'Elastic', qtyPerPiece: 1, unit: 'pcs', rate: 3 }],
      charges: { ...emptyCharges(), cutting: 2, stitching: 8 },
    })
    expect(endBitsTask.isEndBitsTask).toBe(true)
    expect(endBitsTask.endBitsSource?.qty).toBe(12)
    expect(kgInw.pieces[0].usedQty).toBe(usedBefore) // No double deduction!

    // Attempting to over-allocate end bits must throw
    expect(() =>
      createEndBitsCuttingTask(db, prod.id, {
        measure: 'kg',
        sourceEntryIds: [c1.id, c2.id],
        qty: 5, // Only 3 kg left (15 - 12 = 3)
        style: { styleName: 'Overflow', styleId: '', product: 'Shorts', gender: '', model: '', boxMode: '', status: 'Regular', sleeves: '', fabric: '' },
        bom: [],
      }),
    ).toThrow(/available reusable end bits/i)

    // Downstream Printing assignments: C1+C2 -> Printing Worker 1, C3 -> Printing Worker 2, C4 skips!
    assignDepartmentCuttings(db, prod.id, 'printing', [c1.id, c2.id], 'Printing Worker 1')
    assignDepartmentCuttings(db, prod.id, 'printing', [c3.id], 'Printing Worker 2')
    expect(() => assignDepartmentCuttings(db, prod.id, 'printing', [c4.id], 'Printing Worker 2')).toThrow(/skips Printing/i)

    // Over-receiving in Printing must throw
    expect(() => recordDepartmentWork(db, prod.id, 'printing', c1.id, { receivedQty: 95 })).toThrow(/cannot exceed Issued/i)
    recordDepartmentWork(db, prod.id, 'printing', c1.id, { receivedQty: 88, rejectedQty: 2 })
    expect(c1.departmentAssignments?.find((a) => a.unit === 'printing')?.status).toBe('completed')

    // Conditional partial routing on C1 (Men's + Boys' split without duplicating or losing qty)
    const boysRoute = addConditionalRoute(db, prod.id, {
      cuttingEntryId: c1.id,
      groupLabel: "Boys' pieces",
      qty: 30,
      fromUnit: 'cutting',
      toUnit: 'printing',
      skippedUnits: [],
      worker: 'Printing Worker 1',
    })
    addConditionalRoute(db, prod.id, {
      cuttingEntryId: c1.id,
      groupLabel: "Men's pieces",
      qty: 60,
      fromUnit: 'cutting',
      toUnit: 'stitching',
      skippedUnits: ['printing'],
      worker: 'Stitching Worker 1',
    })
    // Exceeding C1's 90 pcs must throw
    expect(() =>
      addConditionalRoute(db, prod.id, {
        cuttingEntryId: c1.id,
        groupLabel: 'Extra',
        qty: 1,
        fromUnit: 'cutting',
        toUnit: 'stitching',
        skippedUnits: [],
      }),
    ).toThrow(/exceeds/i)

    updateConditionalRouteProgress(db, prod.id, c1.id, boysRoute.id, { receivedQty: 30 })
    expect(boysRoute.status).toBe('completed')

    // Independent per-cutting costs verified
    const costs = costBreakdown(db, prod)
    expect(costs.byCutting.length).toBeGreaterThanOrEqual(4)
    const c1Bom = costs.byCutting.find((x) => x.entryId === c1.id)?.bomPerPiece
    const c3Bom = costs.byCutting.find((x) => x.entryId === c3.id)?.bomPerPiece
    expect(c1Bom).not.toBe(c3Bom)
    expect(costs.hasMixedUnits).toBe(true)
  })
})
