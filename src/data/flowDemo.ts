// Demo for the new format: P-0020 (Dot Net, 300 kg from 3 inwards) split into C1, C2, C3,
// the people who do the work, and the three styles used.
import { emptyCharges } from './constants'
import { snapshotOf } from './flowApi'
import { finYear } from './format'
import type { BomRow, Charges, Cutting, CuttingForm, DB, Inward, Issue, Person, Production, SizeCell, StyleMaster } from './types'

const pad = (n: number) => String(n).padStart(2, '0')
function daysAgo(n: number, hour = 10): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:00`
}

export const DEMO_PEOPLE: Person[] = [
  { id: 'per_ramesh', name: 'Ramesh', type: 'inhouse', sections: ['cutting'], phone: '9848011111', active: true },
  { id: 'per_mahesh', name: 'Mahesh', type: 'outside', sections: ['cutting'], phone: '9848022222', active: true },
  { id: 'per_ravi', name: 'Ravi Prints', type: 'outside', sections: ['printing'], phone: '9848033333', active: true },
  { id: 'per_sri', name: 'Sri Prints', type: 'outside', sections: ['printing', 'embroidery'], active: true },
  { id: 'per_ss', name: 'SS Garment', type: 'outside', sections: ['stitching'], phone: '9848044444', active: true },
  { id: 'per_sana', name: 'Sana Embroidery', type: 'outside', sections: ['embroidery'], active: true },
  { id: 'per_khaja', name: 'Khaja Works', type: 'outside', sections: ['khaja'], active: true },
  { id: 'per_wash', name: 'Clean Wash', type: 'outside', sections: ['washing'], active: true },
  { id: 'per_lakshmi', name: 'Lakshmi', type: 'inhouse', sections: ['checking'], active: true },
  { id: 'per_raju', name: 'Raju', type: 'inhouse', sections: ['steam'], active: true },
  { id: 'per_pack', name: 'Packing Team', type: 'inhouse', sections: ['packing'], active: true },
  { id: 'per_dispatch', name: 'Dispatch Desk', type: 'inhouse', sections: ['dispatch'], active: true },
]

const ch = (patch: Partial<Charges>): Charges => ({ ...emptyCharges(), ...patch })
const bom = (rows: [string, number, string, number][]): BomRow[] =>
  rows.map(([item, qtyPerPiece, unit, rate], i) => ({ id: `bom_${item.replace(/\W/g, '')}_${i}`, item, qtyPerPiece, unit, rate }))

function styleMaster(id: string, styleNo: string, styleName: string, product: string, sleeves: string, b: BomRow[], c: Charges): StyleMaster {
  return { id, styleName, styleNo, styleNoRevised: '', product, sleeves, fabric: 'Dot Net', pattern: 'Chest printing', status: 'Regular', bom: b, charges: c, createdAt: daysAgo(30) }
}

export const DEMO_FLOW_STYLES: StyleMaster[] = [
  styleMaster('sty_t404', 'T 404', 'Shorts', 'Short', 'N/A', bom([['Elastic', 0.6, 'm', 6], ['Main Label', 1, 'pcs', 1.5], ['Polybag', 1, 'pcs', 1]]), ch({ cutting: 2, printing: 3, stitching: 12, checking: 1, packing: 1.5 })),
  styleMaster('sty_t504', 'T 504', 'Lowers', 'Lower', 'N/A', bom([['Elastic', 0.8, 'm', 6], ['Zip', 2, 'pcs', 3], ['Main Label', 1, 'pcs', 1.5]]), ch({ cutting: 3, printing: 3, stitching: 18, checking: 1, packing: 2 })),
  styleMaster('sty_s290', 'S 290', 'Shirts', 'Shirt', 'Half', bom([['Shirt Buttons', 7, 'pcs', 0.5], ['Collar Fusing', 0.1, 'm', 20], ['Main Label', 1, 'pcs', 1.5]]), ch({ cutting: 3, printing: 3, stitching: 22, khajaButton: 2, checking: 1, steamIron: 2, packing: 2 })),
]

function dotNetInward(no: number, ago: number, supplier: string, billNo: string, price: number, pieces: { type: 'Lump' | 'Roll'; qty: number; used: number }[]): Inward {
  const grd = daysAgo(ago).slice(0, 10)
  const fabId = `fb_dn_${no}`
  const billQty = pieces.reduce((s, p) => s + p.qty, 0)
  return {
    id: `in_dn_${no}`,
    no: `KNR${no}/${finYear(grd)}`,
    grd,
    date: grd,
    supplier,
    supplierLocation: 'Tiruppur',
    transport: 'VRL Logistics',
    lrNo: `LR ${60000 + no}`,
    lot: pieces.length,
    billNo,
    billDate: grd,
    billAmount: billQty * price,
    billUnit: 'kg',
    billQty,
    fabrics: [{ id: fabId, name: 'Dot Net', price }],
    pieces: pieces.map((p, i) => ({
      id: `pc_dn_${no}_${i + 1}`,
      sno: i + 1,
      fabricId: fabId,
      type: p.type,
      qty: p.qty,
      usedQty: p.used,
      rate: price,
      ...(p.used >= p.qty ? { usedIn: 'prod_p0020' } : {}),
    })),
    createdAt: daysAgo(ago),
    fabric: 'Dot Net',
    measure: 'kg',
    rate: price,
  }
}

const grid = (sizes: string[], values: number[]): SizeCell[] => sizes.map((size, i) => ({ size, value: values[i] }))

function cutting(
  no: number,
  colour: string,
  style: StyleMaster,
  sizeGrid: SizeCell[],
  layMarkingAvg: number,
  personId: string,
  f: Omit<CuttingForm, 'cutBySize' | 'layMarkingQty'>,
  extra: Partial<Cutting> = {},
): Cutting {
  const perLay = sizeGrid.reduce((s, c) => s + c.value, 0)
  return {
    id: `cut_p0020_c${no}`,
    no,
    colour,
    styleId: style.id,
    styleSnapshot: snapshotOf(style, colour),
    sizeGrid,
    layMarkingAvg,
    fabricToUse: f.rollWeight,
    bom: style.bom.map((b) => ({ ...b })),
    charges: { ...style.charges },
    personId,
    status: 'confirmed',
    form: { ...f, layMarkingQty: perLay, cutBySize: sizeGrid.map((c) => ({ size: c.size, pcs: c.value * f.layQty })) },
    notes: [{ at: daysAgo(9, 15), text: `Lay marking checked. ${f.layQty} lays done.` }],
    createdAt: daysAgo(11),
    sentAt: daysAgo(11, 11),
    receivedAt: daysAgo(10, 9),
    submittedAt: daysAgo(9, 16),
    confirmedAt: daysAgo(9, 18),
    ...extra,
  }
}

export function buildFlowDemo(): { inwards: Inward[]; production: Production; people: Person[]; styles: StyleMaster[] } {
  const [shorts, lowers, shirts] = DEMO_FLOW_STYLES
  // 300 kg taken from 3 inwards, including part of a lump
  const inwards = [
    dotNetInward(1525, 13, 'Tirupathi', 'TT-2290', 180, [
      { type: 'Lump', qty: 70, used: 70 },
      { type: 'Lump', qty: 60, used: 60 },
    ]),
    dotNetInward(1526, 12, 'Krishna', 'KR-0911', 190, [{ type: 'Roll', qty: 110, used: 110 }]),
    dotNetInward(1527, 12, 'Vamshi', 'VT-140', 175, [
      { type: 'Lump', qty: 50, used: 50 },
      { type: 'Lump', qty: 40, used: 10 },
    ]),
  ]
  const takes = [
    { inwardId: 'in_dn_1525', pieceId: 'pc_dn_1525_1', qty: 70, rate: 180 },
    { inwardId: 'in_dn_1525', pieceId: 'pc_dn_1525_2', qty: 60, rate: 180 },
    { inwardId: 'in_dn_1526', pieceId: 'pc_dn_1526_1', qty: 110, rate: 190 },
    { inwardId: 'in_dn_1527', pieceId: 'pc_dn_1527_1', qty: 50, rate: 175 },
    { inwardId: 'in_dn_1527', pieceId: 'pc_dn_1527_2', qty: 10, rate: 175 },
  ]
  const c1 = cutting(1, 'Black', shorts, grid(['M', 'L', 'XL', '2XL'], [3, 3, 3, 3]), 2.9, 'per_ramesh', {
    rollWeight: 120,
    onePcAvg: 0.242,
    layQty: 40,
    cuttingQty: 480,
    consumedFabric: 116,
    balance: 4,
  })
  const c2 = cutting(2, 'Navy', lowers, grid(['28', '30', '32', '34', '36'], [2, 2, 2, 2, 2]), 4.5, 'per_mahesh', {
    rollWeight: 100,
    onePcAvg: 0.45,
    layQty: 21,
    cuttingQty: 210,
    consumedFabric: 94.5,
    balance: 5.5,
  })
  const c3 = cutting(
    3,
    'Grey',
    shirts,
    grid(['28', '30', '32', 'M', 'L'], [2, 2, 2, 3, 3]),
    5.2,
    'per_ramesh',
    { rollWeight: 70, onePcAvg: 0.433, layQty: 12, cuttingQty: 144, consumedFabric: 62.4, balance: 7.6 },
    { sizeGroups: [{ name: 'Boys', sizes: ['28', '30', '32'] }, { name: 'Men', sizes: ['M', 'L'] }] },
  )
  const panels = (c: Cutting, sizes?: string[]) =>
    c.form!.cutBySize.filter((x) => !sizes || sizes.includes(x.size)).map((x) => ({ cuttingId: c.id, colour: c.colour, size: x.size, pcs: x.pcs }))
  const p1Panels = [...panels(c1), ...panels(c2)]
  const issues: Issue[] = [
    {
      id: 'iss_p0020_1',
      miStage: 'MI120/1',
      section: 'printing',
      personId: 'per_ravi',
      parts: [
        { cuttingId: c1.id, sizes: ['M', 'L', 'XL', '2XL'] },
        { cuttingId: c2.id, sizes: ['28', '30', '32', '34', '36'] },
      ],
      panels: p1Panels,
      jobCard: {
        work: 'Front chest print, 2 colours, logo 8 cm',
        how: 'Use the approved sample. White + red ink. Logo 8 cm wide, 7 cm below the neck seam. Cure 160°C.',
        photos: [],
        bomItems: [{ item: 'Plastisol ink', qty: 0.01, unit: 'kg' }],
        chargePerPc: 3,
      },
      issuedQty: 690,
      receipts: [
        { at: daysAgo(5, 17), bySize: panels(c1).map((x) => ({ cuttingId: x.cuttingId, size: x.size, pcs: x.pcs })), note: 'C1 all sizes back' },
        {
          at: daysAgo(3, 17),
          bySize: [
            { cuttingId: c2.id, size: '28', pcs: 42 },
            { cuttingId: c2.id, size: '30', pcs: 42 },
            { cuttingId: c2.id, size: '32', pcs: 42 },
            { cuttingId: c2.id, size: '34', pcs: 42 },
            { cuttingId: c2.id, size: '36', pcs: 32 },
          ],
        },
      ],
      status: 'accepted',
      sentAt: daysAgo(8, 10),
      acceptedAt: daysAgo(8, 14),
    },
    {
      id: 'iss_p0020_2',
      miStage: 'MI120/2',
      section: 'printing',
      personId: 'per_ravi',
      parts: [{ cuttingId: c3.id, sizes: ['28', '30', '32'] }],
      panels: panels(c3, ['28', '30', '32']),
      jobCard: { work: 'Back number print, 1 colour', how: 'Numbers 20 cm tall, centred, 8 cm below the collar.', photos: [], bomItems: [], chargePerPc: 3 },
      issuedQty: 72,
      receipts: [],
      status: 'sent',
      sentAt: daysAgo(2, 11),
    },
    {
      id: 'iss_p0020_3',
      miStage: 'MI120/3',
      section: 'stitching',
      personId: 'per_ss',
      parts: [{ cuttingId: c3.id, sizes: ['M', 'L'] }],
      panels: panels(c3, ['M', 'L']),
      jobCard: {
        work: 'Full shirt stitching, half sleeve',
        how: 'Single needle 12 SPI. Fuse the collar. Attach main label at back neck.',
        photos: [],
        bomItems: [
          { item: 'Collar Fusing', qty: 0.1, unit: 'm' },
          { item: 'Main Label', qty: 1, unit: 'pcs' },
        ],
        chargePerPc: 22,
      },
      issuedQty: 72,
      receipts: [],
      status: 'sent',
      sentAt: daysAgo(2, 12),
    },
  ]
  const production: Production = {
    id: 'prod_p0020',
    no: 'P-0020',
    miId: 'MI120',
    createdAt: daysAgo(12, 9),
    productionType: 'knitted',
    manufacturingMethod: 'inHouse',
    measure: 'kg',
    takes,
    pieceRefs: takes.map((t) => ({ inwardId: t.inwardId, pieceId: t.pieceId })),
    style: c1.styleSnapshot,
    bom: [],
    steps: [],
    current: null,
    charges: emptyCharges(),
    balanceReturns: [],
    notesFormatVersion: 2,
    cuttings: [c1, c2, c3],
    issues,
  }
  return { inwards, production, people: DEMO_PEOPLE.map((p) => ({ ...p, sections: [...p.sections] })), styles: DEMO_FLOW_STYLES.map((s) => structuredClone(s)) }
}

/** Adds the new-format demo to a database built by demo.ts */
export function withFlowDemo(db: DB): DB {
  const d = buildFlowDemo()
  return {
    ...db,
    inwards: [...d.inwards, ...db.inwards],
    productions: [d.production, ...db.productions],
    people: d.people,
    styles: [...d.styles, ...(db.styles ?? []).filter((s) => !d.styles.some((x) => x.id === s.id))],
    nextInward: Math.max(db.nextInward, 1528),
    nextProduction: Math.max(db.nextProduction, 21),
    nextIssue: Math.max(db.nextIssue, 121),
    version: 7,
  }
}
