import { withFlowDemo } from './flowDemo'
import { emptyCharges } from './constants'
import { buildInitialMasters } from './mastersSeed'
import { finYear, round2 } from './format'
import type {
  BomRow,
  Charges,
  DB,
  Inward,
  InwardFabric,
  Measure,
  PackedCell,
  Piece,
  PieceType,
  Production,
  Step,
  StepStatus,
  StyleDetails,
  UnitId,
  VendorRate,
  WorkForm,
} from './types'

const pad = (n: number) => String(n).padStart(2, '0')

/** Local date stamp n days before today, at the given hour. */
function daysAgo(n: number, hour = 10): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:00`
}

const TRANSPORT: Record<string, { lrNo: string; transport: string; supplierLocation: string }> = {
  Tirupathi: { lrNo: 'LR 44812', transport: 'VRL Logistics', supplierLocation: 'Tiruppur' },
  Krishna: { lrNo: 'LR 20931', transport: 'Navata Road Transport', supplierLocation: 'Surat' },
  Vamshi: { lrNo: 'LR 7710', transport: 'SRMT', supplierLocation: 'Erode' },
  'Agarwal Trading': { lrNo: 'LR 55120', transport: 'VRL Logistics', supplierLocation: 'Ludhiana' },
}

let seq = 0
const id = (prefix: string) => `${prefix}${++seq}`

function inward(
  no: number,
  ago: number,
  supplier: string,
  billNo: string,
  fabricsInput: { name: string; price: number }[],
  billUnit: Measure,
  piecesInput: { fabricIdx: number; type: PieceType; qty: number; remarks?: string }[],
  lot?: number,
): Inward {
  const grd = daysAgo(ago).slice(0, 10)
  const fabrics: InwardFabric[] = fabricsInput.map((f) => ({ id: id('fb'), name: f.name, price: f.price }))
  const pieces: Piece[] = piecesInput.map((pc, i) => {
    const fab = fabrics[pc.fabricIdx]
    return {
      id: id('pc'),
      sno: i + 1,
      fabricId: fab.id,
      type: pc.type,
      qty: pc.qty,
      usedQty: 0,
      rate: fab.price,
      ...(pc.remarks ? { remarks: pc.remarks } : {}),
    }
  })
  const billQty = round2(pieces.reduce((s, p) => s + p.qty, 0))
  const billAmount = round2(pieces.reduce((s, p) => s + p.qty * p.rate, 0))
  return {
    id: id('in'),
    no: `KNR${no}/${finYear(grd)}`,
    grd,
    date: grd,
    supplier,
    ...TRANSPORT[supplier],
    lot: lot ?? Math.max(1, Math.ceil(pieces.length / 2)),
    billNo,
    billDate: daysAgo(ago + 1).slice(0, 10),
    billAmount,
    billUnit,
    billQty,
    fabrics,
    pieces,
    createdAt: daysAgo(ago),
    fabric: fabrics.map((f) => f.name).join(', '),
    measure: billUnit,
    rate: fabrics[0].price,
  }
}

function form(prodQty: number, extra: Partial<WorkForm> = {}): WorkForm {
  return {
    laySize: 'S-M-L-XL',
    layAvg: '0.42',
    layQty: '24',
    onePiece: '0.21',
    prodQty: String(prodQty),
    consumed: '',
    wastage: '',
    ...extra,
  }
}

function step(unit: UnitId, status: StepStatus, ago: number, f?: WorkForm, extra: Partial<Step> = {}): Step {
  const s: Step = { unit, status, sendBacks: 0, doneBy: 'own', receipts: [], ...extra }
  if (status === 'not_started') return s
  s.sentAt = daysAgo(ago, 9)
  if (status === 'sent') return s
  s.receivedAt = daysAgo(ago, 11)
  if (status === 'received') return s
  s.submittedAt = daysAgo(Math.max(ago - 1, 0), 16)
  s.form = f
  if (status === 'submitted') return s
  s.confirmedAt = daysAgo(Math.max(ago - 1, 0), 18)
  return s
}

const makeCharges = (patch: Partial<Charges>): Charges => ({ ...emptyCharges(), ...patch })

/** colours × sizes, same pcs list for every colour */
const grid = (colours: string[], sizes: string[], pcs: number[]): PackedCell[] =>
  colours.flatMap((colour) => sizes.map((size, i) => ({ colour, size, pcs: pcs[i] })))

function style(s: Partial<StyleDetails>): StyleDetails {
  return {
    styleName: '',
    styleId: '',
    product: '',
    gender: 'Men',
    model: 'Regular',
    boxMode: '',
    status: 'Regular',
    sleeves: 'N/A',
    fabric: '',
    ...s,
  }
}

/** Default person-wise process rate card test data (3 job workers). */
export function seedVendorRates(updatedAt = new Date().toISOString().slice(0, 16)): VendorRate[] {
  const rows: Array<[string, string, number]> = [
    // Person 1: Ramesh
    ['Ramesh', 'cutting', 6],
    ['Ramesh', 'stitching', 65],
    ['Ramesh', 'khajaButton', 6],
    ['Ramesh', 'checking', 4],
    ['Ramesh', 'finishing', 5],
    ['Ramesh', 'steamIron', 4],
    ['Ramesh', 'packing', 3],
    // Person 2: Suresh
    ['Suresh', 'cutting', 5],
    ['Suresh', 'stitching', 56],
    ['Suresh', 'printing', 12],
    ['Suresh', 'washing', 10],
    ['Suresh', 'checking', 3],
    ['Suresh', 'steamIron', 3],
    ['Suresh', 'packing', 2.5],
    // Person 3: Kavitha
    ['Kavitha', 'stitching', 60],
    ['Kavitha', 'printing', 15],
    ['Kavitha', 'embroidery', 18],
    ['Kavitha', 'washing', 12],
    ['Kavitha', 'finishing', 6],
    ['Kavitha', 'steamIron', 3.5],
    ['Kavitha', 'packing', 3],
  ]
  return rows.map(([vendor, chargeKey, rate], idx) => ({
    id: `vr_seed_${idx + 1}`,
    vendor,
    chargeKey,
    rate,
    basis: 'per_piece',
    updatedAt,
  }))
}

export const PERMANENT_4COL_INWARD_ID = 'in_perm_4col'

/** Permanent default 4-colour 23-roll inward (Biscuit, Black, Airforce, Mehendi — 596.92 kg, fully available). */
export const DEFAULT_CLOTH_SWATCHES: Record<string, string> = {
  biscuit: '/swatches/biscuit.jpg',
  black: '/swatches/black.jpg',
  airforce: '/swatches/airforce.jpg',
  mehendi: '/swatches/mehendi.jpg',
}

export function buildPermanentFourColourInward(): Inward {
  const grd = daysAgo(0).slice(0, 10)
  const fabId = 'fb_perm_4col_1'
  const specs: [string, number, number][] = [
    // Biscuit (1-5)
    ['Biscuit', 25.02, 6],
    ['Biscuit', 25.6, 8],
    ['Biscuit', 25.4, 8],
    ['Biscuit', 25.4, 8],
    ['Biscuit', 26.2, 9],
    // Black (6-10)
    ['Black', 26.0, 8],
    ['Black', 25.2, 8],
    ['Black', 26.2, 8],
    ['Black', 25.5, 9],
    ['Black', 25.4, 9],
    // Airforce (11-15)
    ['Airforce', 26.4, 8],
    ['Airforce', 26.0, 8],
    ['Airforce', 24.8, 8],
    ['Airforce', 24.4, 9],
    ['Airforce', 25.9, 8],
    // Mehendi (16-23)
    ['Mehendi', 25.8, 7],
    ['Mehendi', 24.4, 8],
    ['Mehendi', 26.6, 8],
    ['Mehendi', 29.5, 8],
    ['Mehendi', 26.7, 9],
    ['Mehendi', 28.9, 8],
    ['Mehendi', 26.8, 8],
    ['Mehendi', 24.8, 8],
  ]
  const pieces: Piece[] = specs.map(([colour, qty, layQty], i) => ({
    id: `pc_perm_4col_${i + 1}`,
    sno: i + 1,
    fabricId: fabId,
    type: 'Roll',
    qty,
    unit: 'kg',
    usedQty: 0,
    rate: 245,
    colour,
    parcelNo: '1',
    layQty,
  }))
  const billQty = round2(pieces.reduce((s, p) => s + p.qty, 0))
  const billAmount = round2(pieces.reduce((s, p) => s + p.qty * p.rate, 0))
  return {
    id: PERMANENT_4COL_INWARD_ID,
    no: `KNR1521/${finYear(grd)}`,
    grd,
    date: grd,
    supplier: 'Sri Balaji Fabrics',
    supplierLocation: 'Surat',
    transport: 'Mahabatco',
    lrNo: 'SRT 1-1685815',
    lot: 23,
    billNo: '159/S',
    billDate: grd,
    billAmount,
    billUnit: 'kg',
    billQty,
    fabrics: [{ id: fabId, name: 'ZURIC 4 way lycra', price: 245, gsm: '220', width: '58', image: '/swatches/biscuit.jpg' }],
    pieces,
    createdAt: daysAgo(0),
    fabric: 'ZURIC 4 way lycra',
    measure: 'kg',
    rate: 245,
  }
}

/** Old-format demo (before the cuttings flow) */
function buildBaseDemo(): DB {
  seq = 0
  const tirupathi = inward(
    1515,
    20,
    'Tirupathi',
    'TT-2231',
    [{ name: 'Imported Lycra', price: 100 }],
    'kg',
    [
      { fabricIdx: 0, type: 'Lump', qty: 48 },
      { fabricIdx: 0, type: 'Roll', qty: 260 },
      { fabricIdx: 0, type: 'Lump', qty: 52 },
      { fabricIdx: 0, type: 'Roll', qty: 250 },
    ],
  )
  const krishna = inward(
    1516,
    18,
    'Krishna',
    'KR-0874',
    [{ name: 'Imported Lycra', price: 110 }],
    'kg',
    [
      { fabricIdx: 0, type: 'Roll', qty: 120 },
      { fabricIdx: 0, type: 'Lump', qty: 120, remarks: 'Batch A' },
    ],
  )
  const vamshi = inward(
    1517,
    16,
    'Vamshi',
    'VT-119',
    [{ name: 'Imported Lycra', price: 95 }],
    'kg',
    [
      { fabricIdx: 0, type: 'Lump', qty: 30 },
      { fabricIdx: 0, type: 'Roll', qty: 255 },
    ],
  )
  const agarwal = inward(
    1518,
    14,
    'Agarwal Trading',
    'AGT-5520',
    [{ name: 'Imported Lycra', price: 120 }],
    'kg',
    [
      { fabricIdx: 0, type: 'Roll', qty: 250 },
      { fabricIdx: 0, type: 'Lump', qty: 60 },
    ],
  )
  // 24 lumps adding up to exactly 1,423.10 m
  const lumps = [
    58.4, 60.2, 59.8, 61.0, 57.6, 59.1, 60.5, 58.9, 59.7, 60.3, 58.2, 61.4, 59.0, 57.9, 60.8, 59.5, 58.6, 60.1, 59.3,
    58.8, 60.6, 59.2, 58.7,
  ]
  lumps.push(round2(1423.1 - lumps.reduce((s, x) => s + x, 0)))
  const dobby = inward(
    1519,
    25,
    'Agarwal Trading',
    'AGT-5391',
    [{ name: 'DOL-Dobby', price: 98 }],
    'm',
    lumps.map((q) => ({ fabricIdx: 0, type: 'Lump' as PieceType, qty: q })),
  )

  // Two-fabric inward (Dot Net @ ₹180/kg + Mario Rib @ ₹210/kg), LOT 6, pieces with remarks
  const multi = inward(
    1520,
    5,
    'Tirupathi',
    'TT-2490',
    [
      { name: 'Dot Net', price: 180 },
      { name: 'Mario Rib', price: 210 },
    ],
    'kg',
    [
      { fabricIdx: 0, type: 'Lump', qty: 120, remarks: 'colour Navy' },
      { fabricIdx: 0, type: 'Lump', qty: 100, remarks: 'colour Black' },
      { fabricIdx: 0, type: 'Roll', qty: 90, remarks: 'damaged end' },
      { fabricIdx: 1, type: 'Lump', qty: 75, remarks: 'colour Grey' },
      { fabricIdx: 1, type: 'Roll', qty: 85, remarks: 'colour Maroon' },
      { fabricIdx: 1, type: 'Lump', qty: 64 },
    ],
    6,
  )

  const productions: Production[] = []
  const make = (
    n: number,
    ago: number,
    measure: Measure,
    used: [Inward, number, number?][],
    s: StyleDetails,
    bom: [string, number, string, number][],
    steps: Step[],
    charges: Charges,
    firstIssuedQty?: number,
  ): Production => {
    const no = String(n).padStart(4, '0')
    const takes = used.map(([inw, i, takeQty]) => {
      const pc = inw.pieces[i]
      const q = takeQty ?? pc.qty
      return { inwardId: inw.id, pieceId: pc.id, qty: q, rate: pc.rate }
    })
    const p: Production = {
      id: `p${n}`,
      no: `P-${no}`,
      miId: `MI${198 + n}`,
      createdAt: daysAgo(ago, 9),
      productionType: measure === 'm' ? 'woven' : 'knitted',
      measure,
      takes,
      pieceRefs: used.map(([inw, i]) => ({ inwardId: inw.id, pieceId: inw.pieces[i].id })),
      style: s,
      bom: bom.map(([item, qtyPerPiece, unit, rate]): BomRow => ({ id: id('b'), item, qtyPerPiece, unit, rate })),
      steps,
      current: null,
      charges,
      balanceReturns: [],
    }
    used.forEach(([inw, i, takeQty]) => {
      const pc = inw.pieces[i]
      const q = takeQty ?? pc.qty
      pc.usedQty = round2((pc.usedQty ?? 0) + q)
      if (pc.usedQty >= pc.qty) pc.usedIn = p.id
    })
    // issue numbers in send order; issued qty = the previous stage's Production QTY
    let prev = firstIssuedQty
    steps
      .filter((x) => x.sentAt)
      .sort((a, b) => a.sentAt!.localeCompare(b.sentAt!))
      .forEach((x, i) => {
        x.issueNo = `${p.miId}/${i + 1}`
        if (x.issuedQty == null && prev != null) x.issuedQty = prev
        if (x.form) prev = Number(x.form.prodQty) || prev
      })
    const cur = steps.find((x) => x.status === 'sent' || x.status === 'received' || x.status === 'submitted')
    p.current = cur ? cur.unit : null
    if (steps.every((x) => x.status === 'confirmed')) p.closedAt = steps[steps.length - 1].confirmedAt
    productions.push(p)
    return p
  }

  // Closed: packed in Black/Navy and dispatched
  const p9 = make(
    9,
    12,
    'm',
    [0, 1, 2, 3, 4, 5].map((i) => [dobby, i] as [Inward, number]),
    style({
      styleName: 'Urban Check',
      styleId: 'S 290',
      product: 'Shirt',
      gender: 'Men',
      model: 'Slim Fit',
      boxMode: '20',
      sleeves: 'Full',
      fabric: 'DOL-Dobby',
    }),
    [
      ['Buttons', 7, 'pcs', 0.5],
      ['Thread', 0.02, 'cone', 60],
      ['Labels', 1, 'pcs', 1.5],
      ['Polybag', 1, 'pcs', 0.8],
      ['Carton', 0.05, 'pcs', 45],
    ],
    [
      step('cutting', 'confirmed', 11, form(1180, { laySize: '38-40-42-44', layAvg: '0.30', layQty: '30', consumed: '352', wastage: '6' })),
      step('stitching', 'confirmed', 9, form(1172)),
      step('packing', 'confirmed', 5, form(1170), { packedGrid: grid(['Black', 'Navy'], ['38', '40', '42', '44'], [150, 160, 150, 125]) }),
      step('dispatch', 'confirmed', 3, form(1170)),
    ],
    makeCharges({ cutting: 3, stitching: 22, khajaButton: 2, finishing: 3, steamIron: 1.5, packing: 2.5, maintenance: 1 }),
    1200,
  )

  // Cutting submitted, waiting for the owner: 510 kg issued, 495 consumed, 5 wasted
  make(
    10,
    6,
    'kg',
    [
      [tirupathi, 1],
      [tirupathi, 3],
    ],
    style({
      styleName: 'Rock Star',
      styleId: 'T 304',
      product: 'Long Short',
      gender: 'Men & Boys',
      model: 'Knee Length',
      boxMode: '25',
      sleeves: 'N/A',
      fabric: 'Imported Lycra',
      pattern: 'Basic plain logo',
    }),
    [
      ['Elastic', 1, 'm', 4],
      ['Thread', 0.04, 'cone', 45],
      ['Labels', 1, 'pcs', 1.4],
      ['Polybag', 1, 'pcs', 0.8],
    ],
    [
      step('cutting', 'submitted', 3, form(1000, { laySize: 'M-L-XL', layAvg: '0.50', layQty: '32', onePiece: '0.49', consumed: '495', wastage: '5' })),
      step('stitching', 'not_started', 0),
      step('steam', 'not_started', 0),
      step('packing', 'not_started', 0),
      step('dispatch', 'not_started', 0),
    ],
    makeCharges({ cutting: 2, stitching: 15, finishing: 3, packing: 2 }),
  )

  // Stitching given to job worker SS Garment: 1,000 issued, 850 back, 20 rejected → 130 pending
  make(
    11,
    12,
    'kg',
    [
      [vamshi, 1],
      [agarwal, 0],
    ],
    style({
      styleName: 'Sprit',
      styleId: 'T 553',
      product: 'Cargo Lower',
      gender: 'Men',
      model: 'Regular',
      boxMode: '20',
      sleeves: 'N/A',
      fabric: 'Imported Lycra',
      pattern: 'Solid plain logo',
    }),
    [
      ['Zip', 1, 'pcs', 6],
      ['Elastic', 0.9, 'm', 4],
      ['Thread', 0.04, 'cone', 55],
      ['Labels', 1, 'pcs', 1.5],
    ],
    [
      step('cutting', 'confirmed', 11, form(1000, { laySize: '28-30-32-34', layAvg: '0.49', layQty: '30', onePiece: '0.49', consumed: '492', wastage: '6' })),
      step('stitching', 'received', 9, undefined, {
        doneBy: 'jobWorker',
        jobWorker: 'SS Garment',
        receipts: [
          { id: id('r'), date: daysAgo(5).slice(0, 10), received: 500, rejected: 12 },
          { id: id('r'), date: daysAgo(2).slice(0, 10), received: 350, rejected: 8, note: 'Second lot' },
        ],
      }),
      step('printing', 'confirmed', 10, form(1000)),
      step('washing', 'not_started', 0),
      step('checking', 'not_started', 0),
      step('packing', 'not_started', 0),
      step('dispatch', 'not_started', 0),
    ],
    makeCharges({ cutting: 2, printing: 3, stitching: 14, finishing: 3, packing: 2 }),
    1000,
  )

  // Packed (Black/Grey), not dispatched yet → real stock on Finished Goods
  make(
    12,
    10,
    'kg',
    [[krishna, 0]],
    style({
      styleName: 'Sprit',
      styleId: 'T 553',
      product: 'Cargo Lower',
      gender: 'Men',
      model: 'Regular',
      boxMode: '20',
      sleeves: 'N/A',
      fabric: 'Imported Lycra',
      pattern: 'Solid plain logo',
    }),
    [
      ['Zip', 1, 'pcs', 6],
      ['Elastic', 0.9, 'm', 4],
      ['Labels', 1, 'pcs', 1.5],
    ],
    [
      step('cutting', 'confirmed', 9, form(238, { laySize: '28-30-32-34', layAvg: '0.49', layQty: '30', onePiece: '0.49', consumed: '118', wastage: '1.5' })),
      step('stitching', 'confirmed', 6, form(236)),
      step('packing', 'confirmed', 3, form(236), { packedGrid: grid(['Black', 'Grey'], ['28', '30', '32', '34'], [30, 32, 32, 24]) }),
      step('dispatch', 'not_started', 0),
    ],
    makeCharges({ cutting: 2, stitching: 15, packing: 2 }),
    240,
  )

  // Partly-taken lump: 80 of 120 kg (krishna piece 1), leaving 40 kg in stock
  make(
    13,
    4,
    'kg',
    [[krishna, 1, 80]],
    style({
      styleName: 'Rock Star',
      styleId: 'T 304',
      product: 'Long Short',
      gender: 'Men & Boys',
      model: 'Knee Length',
      boxMode: '25',
      sleeves: 'N/A',
      fabric: 'Imported Lycra',
      pattern: 'Basic plain logo',
    }),
    [
      ['Elastic', 1, 'm', 4],
      ['Thread', 0.04, 'cone', 55],
      ['Labels', 1, 'pcs', 1.5],
    ],
    [
      step('cutting', 'sent', 2),
      step('stitching', 'not_started', 0),
      step('packing', 'not_started', 0),
      step('dispatch', 'not_started', 0),
    ],
    makeCharges({ cutting: 2, stitching: 14, finishing: 3, packing: 2 }),
  )

  // P-0009's left-over 4.1 m was put back in stock
  const back = round2(356.1 - 352)
  const backDate = daysAgo(10).slice(0, 10)
  const backPiece = id('pc')
  const backFabId = id('fb')
  const ret: Inward = {
    id: id('in'),
    no: 'RET/P-0009/1',
    grd: backDate,
    date: backDate,
    supplier: 'Balance from P-0009',
    billNo: '',
    billDate: backDate,
    billUnit: 'm',
    billQty: back,
    billAmount: round2(back * 98),
    fabrics: [{ id: backFabId, name: 'DOL-Dobby', price: 98 }],
    pieces: [{ id: backPiece, sno: 1, fabricId: backFabId, type: 'Lump', qty: back, usedQty: 0, rate: 98, source: { kind: 'balanceReturn', productionId: p9.id } }],
    createdAt: daysAgo(10),
    kind: 'balanceReturn',
    productionId: p9.id,
    fabric: 'DOL-Dobby',
    measure: 'm',
    rate: 98,
  }
  p9.balanceReturns = [{ date: backDate, qty: back, pieceId: backPiece }]

  const fourCol = buildPermanentFourColourInward()

  return {
    inwards: [fourCol, multi, ret, dobby, agarwal, vamshi, krishna, tirupathi].sort((a, b) => b.grd.localeCompare(a.grd)),
    productions: productions.reverse(),
    nextInward: 1522,
    nextProduction: 14,
    nextIssue: 212,
    styles: [],
    vendorRates: seedVendorRates(daysAgo(1)),
    colourImages: { ...DEFAULT_CLOTH_SWATCHES },
    masters: buildInitialMasters(),
    version: 6,
  }
}

/** Reset data with all inwards 100% available (no stock pre-used by demo productions). */
export function buildDemo(): DB {
  return withFlowDemo(buildBaseDemo())
}

export function buildFullAvailableDemo(): DB {
  const base = buildBaseDemo()
  return withFlowDemo({
    ...base,
    inwards: base.inwards
      .filter((inw) => inw.kind !== 'balanceReturn')
      .map((inw) => ({
        ...inw,
        pieces: inw.pieces.map((pc) => ({ ...pc, usedQty: 0, usedIn: undefined })),
      })),
    productions: [],
    nextProduction: 1,
    nextIssue: 100,
  })
}
