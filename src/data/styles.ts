// Product Master starting rows (from the PRODUCT MASTER sheet, plus the demo styles).
import { emptyCharges } from './constants'
import type { BomRow, Charges, StyleMaster } from './types'

type Row = [string, string, string, string, string, string, string, string?, number?, ('kg' | 'm')?]
// style name (old), style no (new), product, sleeves, fabric, pattern, status, box mode (pcs per box), fabric per piece, its unit
const ROWS: Row[] = [
  ['TRN 1000', 'TRN 1000', 'Round Neck Tshirt', 'Half', 'Dot Net', 'Multi colour solder pattern', 'Close'],
  ['TRN 1000', 'TRN 1000', 'Round Neck Tshirt', 'Half', 'Dot Net', 'Solid plain logo', 'Regular', '20', 0.25, 'kg'],
  ['TRN 2000', 'TRN 2000', 'Round Neck Tshirt', 'Full', 'Dot Net', 'Solid plain logo', 'Regular', '20', 0.3, 'kg'],
  ['TRN 1001', 'TRN 1001', 'Round Neck Tshirt', 'Half', 'Dot Net', '5 thread pattern', 'Regular', '20', 0.25, 'kg'],
  ['TRN 2001', 'TRN 2001', 'Round Neck Tshirt', 'Full', 'Dot Net', '5 thread pattern', 'Regular'],
  ['TRN 1002', 'TRN 1002', 'Basic Plain R/N', 'Half', 'Adidas Salina', 'Solid plain logo', 'Suspense'],
  ['TRN 1003', 'TRN 1003', 'Round Neck Tshirt', 'Half', 'Mario Rib', 'Double panel chest', 'Close'],
  ['TRN 1004', 'TRN 1004', 'Round Neck Tshirt', 'Full', 'Mario Rib', 'Front & back puff sticker', 'Close'],
  ['TRN 1005', 'TRN 1005', 'Round Neck Tshirt', 'Half', 'Mario Rib', 'Basic plain logo', 'Close'],
  ['TRN 1006', 'TRN 1006', 'Round Neck Tshirt', 'Full', 'Mario Rib', 'Bottom grip & hand grip puff sticker', 'Close'],
  ['TRN 1007', 'TRN 1007', 'Round Neck Tshirt', 'Half', 'Tencil Imported', 'Chest printing', 'Close'],
  ['TRN 1008', 'TRN 1008', 'Round Neck Tshirt', 'Half', '2Way Lycra', 'Basic plain logo', 'Close'],
  ['TRN 1009', 'TRN 1009', 'Round Neck Tshirt', 'Half', 'Tencil', 'Basic plain logo', 'Close'],
  ['TRN 1010', 'TRN 1010', 'Round Neck Tshirt', 'Half', 'PC Sinkar', 'Basic plain logo', 'Close'],
  ['TRN 1011', 'TRN 1011', 'Round Neck Tshirt', 'Half', 'Cotton 220gsm Knitted', 'Basic plain logo', 'Suspense'],
  ['TRN 1013', 'TRN 1013', 'Round Neck Tshirt', 'Half', 'Micro Loopar', 'Basic plain logo', 'Suspense'],
  ['TRN 1014', 'TRN 1014', 'Round Neck Tshirt', 'Half', 'Gucci Lycra', 'Basic plain logo', 'Close'],
  ['TRN 1015', 'TRN 1015', 'Round Neck Tshirt', 'Half', 'Cross Knit', 'Basic plain logo', 'Close'],
  ['TRN 1016', 'TRN 1016', 'Round Neck Tshirt', 'Half', 'Dot Net', 'Basic plain logo', 'Sport Team'],
  ['TRN 1017', 'TRN 1017', 'Round Neck Tshirt', 'Half', 'PC Milange', 'Basic plain logo', 'Regular'],
  ['TRN 2017', 'TRN 2017', 'Round Neck Tshirt', 'Full', 'PC Milange', 'Basic plain logo', 'Regular'],
  // styles used by the demo productions
  ['Sprit', 'T 553', 'Cargo Lower', 'N/A', 'Imported Lycra', 'Solid plain logo', 'Regular', '20', 0.5, 'kg'],
  ['Rock Star', 'T 304', 'Long Short', 'N/A', 'Imported Lycra', 'Basic plain logo', 'Regular', '25', 0.5, 'kg'],
  ['Urban Check', 'S 290', 'Shirt', 'Full', 'DOL-Dobby', 'Check', 'Regular', '20', 0.3, 'm'],
]

const bom = (prefix: string, items: [string, number, string, number][]): BomRow[] =>
  items.map(([item, qtyPerPiece, unit, rate], i) => ({
    id: `${prefix}_b${i + 1}`,
    item,
    qtyPerPiece,
    unit,
    rate,
  }))

const stdCharges = (patch: Partial<Charges>): Charges => ({ ...emptyCharges(), ...patch })

const DOT_NET_BOM = bom('dn', [
  ['Thread', 0.02, 'cone', 60],
  ['Labels', 1, 'pcs', 1.5],
  ['Polybag', 1, 'pcs', 0.8],
  ['Carton', 0.05, 'pcs', 45],
])

const DOT_NET_CHARGES = stdCharges({
  cutting: 2,
  printing: 3,
  stitching: 10,
  finishing: 2,
  steamIron: 1,
  packing: 1.5,
  maintenance: 0.5,
})

const LYCRA_LOWER_BOM = bom('lyc', [
  ['Zip', 1, 'pcs', 6],
  ['Elastic', 0.9, 'm', 4],
  ['Thread', 0.04, 'cone', 55],
  ['Labels', 1, 'pcs', 1.5],
  ['Polybag', 1, 'pcs', 0.8],
])

const LYCRA_CHARGES = stdCharges({
  cutting: 2,
  stitching: 14,
  finishing: 3,
  packing: 2,
  maintenance: 1,
})

const DOBBY_SHIRT_BOM = bom('dob', [
  ['Buttons', 7, 'pcs', 0.5],
  ['Thread', 0.02, 'cone', 60],
  ['Labels', 1, 'pcs', 1.5],
  ['Polybag', 1, 'pcs', 0.8],
  ['Carton', 0.05, 'pcs', 45],
])

const DOBBY_CHARGES = stdCharges({
  cutting: 3,
  stitching: 22,
  khajaButton: 2,
  finishing: 3,
  steamIron: 1.5,
  packing: 2.5,
  maintenance: 1,
})

function defaultsFor(styleNo: string, fabric: string, status: string): { bom: BomRow[]; charges: Charges } {
  const code = styleNo.trim().toUpperCase()
  const fab = fabric.trim().toLowerCase()
  if (code === 'TRN 1000' && status === 'Regular') return { bom: structuredClone(DOT_NET_BOM), charges: { ...DOT_NET_CHARGES } }
  if (code === 'TRN 2000' || code === 'TRN 1001') return { bom: structuredClone(DOT_NET_BOM), charges: { ...DOT_NET_CHARGES } }
  if (fab === 'imported lycra') return { bom: structuredClone(LYCRA_LOWER_BOM), charges: { ...LYCRA_CHARGES } }
  if (fab === 'dol-dobby') return { bom: structuredClone(DOBBY_SHIRT_BOM), charges: { ...DOBBY_CHARGES } }
  return { bom: [], charges: emptyCharges() }
}

export function seedStyles(createdAt: string): StyleMaster[] {
  return ROWS.map(([styleName, styleNo, product, sleeves, fabric, pattern, status, boxMode = '', fabricPerPiece, fabricPerPieceUnit], i) => {
    const extra = defaultsFor(styleNo, fabric, status)
    return {
      id: `st${i + 1}`,
      styleName,
      styleNo,
      styleNoRevised: '',
      product,
      sleeves,
      fabric,
      pattern,
      status,
      boxMode,
      ...(fabricPerPiece ? { fabricPerPiece, fabricPerPieceUnit } : {}),
      bom: extra.bom,
      charges: extra.charges,
      createdAt,
    }
  })
}
