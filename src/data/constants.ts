import type { ChargeKey, Charges, Role, UnitId, User, WorkForm } from './types'

export interface UnitInfo {
  id: UnitId
  name: string
  short: string
  /** chip classes */
  tag: string
  dot: string
}

export const UNITS: UnitInfo[] = [
  { id: 'cutting', name: 'Cutting Master', short: 'Cutting', tag: 'bg-orange-50 text-orange-800 border-orange-200', dot: 'bg-orange-500' },
  { id: 'stitching', name: 'Stitching Unit', short: 'Stitching', tag: 'bg-blue-50 text-blue-800 border-blue-200', dot: 'bg-blue-500' },
  { id: 'printing', name: 'Printing Unit', short: 'Printing', tag: 'bg-purple-50 text-purple-800 border-purple-200', dot: 'bg-purple-500' },
  { id: 'embroidery', name: 'Embroidery Unit', short: 'Embroidery', tag: 'bg-pink-50 text-pink-800 border-pink-200', dot: 'bg-pink-500' },
  { id: 'washing', name: 'Washing Unit', short: 'Washing', tag: 'bg-cyan-50 text-cyan-800 border-cyan-200', dot: 'bg-cyan-500' },
  { id: 'checking', name: 'Checking Unit', short: 'Checking', tag: 'bg-lime-50 text-lime-800 border-lime-300', dot: 'bg-lime-500' },
  { id: 'steam', name: 'Steam Iron Unit', short: 'Steam Iron', tag: 'bg-teal-50 text-teal-800 border-teal-200', dot: 'bg-teal-500' },
  { id: 'packing', name: 'Packing Unit', short: 'Packing', tag: 'bg-[#f7efe6] text-[#6b3f1d] border-[#e3cdb4]', dot: 'bg-[#8b5a2b]' },
  { id: 'dispatch', name: 'Dispatching Unit', short: 'Dispatching', tag: 'bg-slate-100 text-slate-700 border-slate-300', dot: 'bg-slate-500' },
]

export const UNIT_IDS = UNITS.map((u) => u.id)

export function unitInfo(id: UnitId): UnitInfo {
  return UNITS.find((u) => u.id === id)!
}

export const USERS: User[] = [
  { id: 'owner', name: 'Owner', role: 'owner' },
  ...UNITS.map((u) => ({ id: u.id, name: u.name, role: u.id as Role })),
]

export const PRODUCTS = ['Lower', 'Short', 'Long Short', 'Cargo Lower', 'Cargo Shorts', 'T-shirt', 'Shirt']
export const GENDERS = ['Men', 'Boys', 'Men & Boys']
export const MODELS = ['Regular', 'Slim Fit', 'Semi Baggy', 'Mid Length', 'Knee Length', 'N/A']
export const STYLE_STATUSES = ['Regular', 'Close', 'Suspense', 'Sport Team', 'N/A']
export const SLEEVES = ['Half', 'Full', 'N/A']
export const BOM_ITEMS = ['Buttons', 'Thread', 'Labels', 'Zip', 'Elastic', 'Polybag', 'Carton']
export const BOM_UNITS = ['pcs', 'dozen', 'gross', 'cone', 'm', 'kg']

export const WORK_FIELDS: { key: keyof WorkForm; label: string; numeric: boolean; required?: boolean }[] = [
  { key: 'laySize', label: 'Lay Marking Size', numeric: false },
  { key: 'layAvg', label: 'Lay Marking AVG', numeric: true },
  { key: 'layQty', label: 'Lay Marking QTY', numeric: true },
  { key: 'onePiece', label: 'One Piece Production', numeric: true },
  { key: 'prodQty', label: 'Production QTY', numeric: true, required: true },
  { key: 'consumed', label: 'Production Consumed Fabric', numeric: true },
  { key: 'wastage', label: 'Production Wastage', numeric: true },
]

export const EMPTY_FORM: WorkForm = {
  laySize: '',
  layAvg: '',
  layQty: '',
  onePiece: '',
  prodQty: '',
  consumed: '',
  wastage: '',
}

/** Printed on every size slip */
export const COMPANY = {
  brand: 'TORCHBEARER',
  name: 'Garments',
  address: ['D NO:4-5-305&306 ,ashoknagar main road', 'karim nagar, telangana-505001  INDIA'],
  phones: ['9613466666', '8143799999'],
  website: 'www.torchbearersports.in',
}

export const COLOURS = ['Black', 'Navy', 'Grey', 'White', 'Red', 'Royal Blue', 'Maroon', 'Olive', 'Khaki']

export const CHARGE_ROWS: { key: ChargeKey; label: string; hint?: string }[] = [
  { key: 'cutting', label: 'Cutting charges' },
  { key: 'stitching', label: 'Stitching charges' },
  { key: 'finishing', label: 'Finishing charges', hint: 'Washing, checking, ironing' },
  { key: 'packing', label: 'Packing cost' },
]

export const emptyCharges = (): Charges => ({
  cutting: { mode: 'perPiece', amount: 0 },
  stitching: { mode: 'perPiece', amount: 0 },
  finishing: { mode: 'perPiece', amount: 0 },
  packing: { mode: 'perPiece', amount: 0 },
})
