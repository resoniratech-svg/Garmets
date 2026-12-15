import { finYear, round2 } from './format'
import { seedStyles } from './styles'
import type { Charges, DB, Inward, Measure, PackedCell, PieceType, Production, Step, StepStatus, StyleDetails, UnitId, WorkForm } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

/** Local date stamp n days before today, at the given hour. */
function daysAgo(n: number, hour = 10): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:00`
}

const TRANSPORT: Record<string, { lrNo: string; transport: string; location: string }> = {
  Tirupathi: { lrNo: 'LR 44812', transport: 'VRL Logistics', location: 'Tiruppur' },
  Krishna: { lrNo: 'LR 20931', transport: 'Navata Road Transport', location: 'Surat' },
  Vamshi: { lrNo: 'LR 7710', transport: 'SRMT', location: 'Erode' },
  'Agarwal Trading': { lrNo: 'LR 55120', transport: 'VRL Logistics', location: 'Ludhiana' },
}

let seq = 0
const id = (prefix: string) => `${prefix}${++seq}`

function inward(
  no: number,
  ago: number,
  supplier: string,
  billNo: string,
  fabric: string,
  measure: Measure,
  rate: number,
  pieces: [PieceType, number][],
): Inward {
  const date = daysAgo(ago).slice(0, 10)
  const billQty = round2(pieces.reduce((s, [, q]) => s + q, 0))
  return {
    id: id('in'),
    no: `KNR${no}/${finYear(date)}`,
    date,
    supplier,
    billNo,
    billDate: daysAgo(ago + 1).slice(0, 10),
    fabric,
    measure,
    billQty,
    rate,
    billAmount: round2(billQty * rate),
    ...TRANSPORT[supplier],
    bookingDate: daysAgo(ago + 2).slice(0, 10),
    bags: String(Math.ceil(pieces.length / 2)),
    pieces: pieces.map(([type, qty], i) => ({ id: id('pc'), sno: i + 1, type, qty, rate })),
    createdAt: daysAgo(ago),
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

const perPiece = (cutting: number, stitching: number, finishing: number, packing: number): Charges => ({
  cutting: { mode: 'perPiece', amount: cutting },
  stitching: { mode: 'perPiece', amount: stitching },
  finishing: { mode: 'perPiece', amount: finishing },
  packing: { mode: 'perPiece', amount: packing },
})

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

export function buildDemo(): DB {
  seq = 0
  const tirupathi = inward(1515, 20, 'Tirupathi', 'TT-2231', 'Imported Lycra', 'kg', 100, [
    ['Lump', 48],
    ['Roll', 260],
    ['Lump', 52],
    ['Roll', 250],
  ])
  const krishna = inward(1516, 18, 'Krishna', 'KR-0874', 'Imported Lycra', 'kg', 110, [
    ['Roll', 120],
    ['Lump', 45],
  ])
  const vamshi = inward(1517, 16, 'Vamshi', 'VT-119', 'Imported Lycra', 'kg', 95, [
    ['Lump', 30],
    ['Roll', 255],
  ])
  const agarwal = inward(1518, 14, 'Agarwal Trading', 'AGT-5520', 'Imported Lycra', 'kg', 120, [
    ['Roll', 250],
    ['Lump', 60],
  ])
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
    'DOL-Dobby',
    'm',
    98,
    lumps.map((q) => ['Lump', q] as [PieceType, number]),
  )

  const productions: Production[] = []
  const make = (
    n: number,
    ago: number,
    measure: Measure,
    used: [Inward, number][],
    s: StyleDetails,
    bom: [string, number, string, number][],
    steps: Step[],
    order: { orderQty: number; fabricPerPiece: number; charges: Charges },
  ): Production => {
    const no = String(n).padStart(4, '0')
    const p: Production = {
      id: `p${n}`,
      no: `P-${no}`,
      miId: `MI${198 + n}`,
      createdAt: daysAgo(ago, 9),
      measure,
      pieceRefs: used.map(([inw, i]) => ({ inwardId: inw.id, pieceId: inw.pieces[i].id })),
      style: s,
      bom: bom.map(([item, q, unit, amount]) => ({ id: id('b'), item, qty: q, unit, amount })),
      steps,
      current: null,
      ...order,
      balanceReturns: [],
    }
    used.forEach(([inw, i]) => (inw.pieces[i].usedIn = p.id))
    // issue numbers in send order; issued qty = the previous stage's Production QTY (first stage: order qty)
    let prev = order.orderQty
    steps
      .filter((x) => x.sentAt)
      .sort((a, b) => a.sentAt!.localeCompare(b.sentAt!))
      .forEach((x, i) => {
        x.issueNo = `${p.miId}/${i + 1}`
        x.issuedQty ??= prev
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
      ['Buttons', 40, 'gross', 2400],
      ['Thread', 30, 'cone', 1650],
      ['Labels', 1200, 'pcs', 1800],
      ['Polybag', 1200, 'pcs', 960],
      ['Carton', 60, 'pcs', 2700],
    ],
    [
      step('cutting', 'confirmed', 11, form(1180, { laySize: '38-40-42-44', layAvg: '0.30', layQty: '30', consumed: '352', wastage: '6' })),
      step('stitching', 'confirmed', 9, form(1172)),
      step('packing', 'confirmed', 5, form(1170), { packedGrid: grid(['Black', 'Navy'], ['38', '40', '42', '44'], [150, 160, 150, 125]) }),
      step('dispatch', 'confirmed', 3, form(1170)),
    ],
    { orderQty: 1200, fabricPerPiece: 0.3, charges: perPiece(3, 25, 4, 2.5) },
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
      ['Elastic', 1000, 'm', 4000],
      ['Thread', 40, 'cone', 1800],
      ['Labels', 1000, 'pcs', 1400],
      ['Polybag', 1000, 'pcs', 800],
    ],
    [
      step('cutting', 'submitted', 3, form(1000, { laySize: 'M-L-XL', layAvg: '0.50', layQty: '32', onePiece: '0.49', consumed: '495', wastage: '5' })),
      step('stitching', 'not_started', 0),
      step('steam', 'not_started', 0),
      step('packing', 'not_started', 0),
      step('dispatch', 'not_started', 0),
    ],
    { orderQty: 1000, fabricPerPiece: 0.5, charges: perPiece(2, 15, 3, 2) },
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
      ['Zip', 1000, 'pcs', 6000],
      ['Elastic', 900, 'm', 3600],
      ['Thread', 40, 'cone', 2200],
      ['Labels', 1000, 'pcs', 1500],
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
    { orderQty: 1000, fabricPerPiece: 0.5, charges: perPiece(2, 14, 3, 2) },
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
      ['Zip', 240, 'pcs', 1440],
      ['Elastic', 216, 'm', 864],
      ['Labels', 240, 'pcs', 360],
    ],
    [
      step('cutting', 'confirmed', 9, form(238, { laySize: '28-30-32-34', layAvg: '0.49', layQty: '30', onePiece: '0.49', consumed: '118', wastage: '1.5' })),
      step('stitching', 'confirmed', 6, form(236)),
      step('packing', 'confirmed', 3, form(236), { packedGrid: grid(['Black', 'Grey'], ['28', '30', '32', '34'], [30, 32, 32, 24]) }),
      step('dispatch', 'not_started', 0),
    ],
    {
      orderQty: 240,
      fabricPerPiece: 0.5,
      charges: { ...perPiece(0, 15, 0, 2), cutting: { mode: 'total', amount: 500 } },
    },
  )

  // P-0009's left-over 4.1 m was put back in stock
  const back = round2(356.1 - 352)
  const backDate = daysAgo(10).slice(0, 10)
  const backPiece = id('pc')
  const ret: Inward = {
    id: id('in'),
    no: 'RET/P-0009/1',
    date: backDate,
    supplier: 'Balance from P-0009',
    billNo: '',
    billDate: backDate,
    fabric: 'DOL-Dobby',
    measure: 'm',
    billQty: back,
    rate: 98,
    billAmount: round2(back * 98),
    pieces: [{ id: backPiece, sno: 1, type: 'Lump', qty: back, rate: 98, source: { kind: 'balanceReturn', productionId: p9.id } }],
    createdAt: daysAgo(10),
    kind: 'balanceReturn',
    productionId: p9.id,
  }
  p9.balanceReturns = [{ date: backDate, qty: back, pieceId: backPiece }]

  return {
    inwards: [ret, dobby, agarwal, vamshi, krishna, tirupathi].sort((a, b) => b.date.localeCompare(a.date)),
    productions: productions.reverse(),
    nextInward: 1520,
    nextProduction: 13,
    nextIssue: 211,
    styles: seedStyles(daysAgo(30)),
    version: 5,
  }
}
