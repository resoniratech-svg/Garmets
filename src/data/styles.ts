// Product Master starting rows (from the PRODUCT MASTER sheet, plus the demo styles).
import type { StyleMaster } from './types'

type Row = [string, string, string, string, string, string, string, string?, number?, ('kg' | 'm')?]
// style name (old), style no (new), product, sleeves, fabric, pattern, status, box mode (pcs per box), fabric per piece, its unit
const ROWS: Row[] = [
  ['TRN 1000', 'TRN 1000', 'Round Neck Tshirt', 'Half', 'Dot Net', 'Multi colour solder pattern', 'Close'],
  ['TRN 1000', 'TRN 1000', 'Round Neck Tshirt', 'Half', 'Dot Net', 'Solid plain logo', 'Regular'],
  ['TRN 2000', 'TRN 2000', 'Round Neck Tshirt', 'Full', 'Dot Net', 'Solid plain logo', 'Regular'],
  ['TRN 1001', 'TRN 1001', 'Round Neck Tshirt', 'Half', 'Dot Net', '5 thread pattern', 'Regular'],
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

export function seedStyles(createdAt: string): StyleMaster[] {
  return ROWS.map(([styleName, styleNo, product, sleeves, fabric, pattern, status, boxMode = '', fabricPerPiece, fabricPerPieceUnit], i) => ({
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
    createdAt,
  }))
}
