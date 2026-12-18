import type { ChargeBasis, ChargeKey, Charges, Measure, ProcessChargeConfig, ProductionType, Role, UnitId, User, WorkForm } from './types'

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

export interface ProductionTypeInfo {
  id: ProductionType
  label: string
  short: string
  subtitle: string
  measureLabel: string
  defaultMeasure: Measure
  defaultUnits: UnitId[]
}

export const PRODUCTION_TYPES: ProductionTypeInfo[] = [
  {
    id: 'woven',
    label: 'Woven',
    short: 'Woven',
    subtitle: 'Shirts & woven garments · Kgs or Meters · Washing & Steam Iron',
    measureLabel: 'Kgs / Meters',
    defaultMeasure: 'm',
    defaultUnits: ['cutting', 'stitching', 'washing', 'checking', 'steam', 'packing', 'dispatch'],
  },
  {
    id: 'knitted',
    label: 'Knitted (Sports)',
    short: 'Knitted (Sports)',
    subtitle: 'Sports tees, lowers & shorts · Kgs · Printing & Stitching',
    measureLabel: 'Kgs',
    defaultMeasure: 'kg',
    defaultUnits: ['cutting', 'printing', 'stitching', 'checking', 'packing', 'dispatch'],
  },
]

export function productionTypeInfo(type: ProductionType): ProductionTypeInfo {
  return PRODUCTION_TYPES.find((t) => t.id === type)!
}

export const USERS: User[] = [
  { id: 'owner', name: 'Owner', role: 'owner' },
  ...UNITS.map((u) => ({ id: u.id, name: u.name, role: u.id as Role })),
]

export const PRODUCTS = ['Shirt', 'T-shirt', 'Lower', 'Short', 'Long Short', 'Cargo Lower', 'Cargo Shorts', 'Boxers']
export const GENDERS = ['Men', 'Boys', 'Men & Boys']
export const MODELS = ['Regular', 'Slim Fit', 'Semi Baggy', 'Mid Length', 'Knee Length', 'N/A']
export const STYLE_STATUSES = ['Regular', 'Close', 'Suspense', 'Sport Team', 'N/A']
export const SLEEVES = ['Half', 'Full', 'N/A']
export const BOM_ITEMS = ['Main Fabric', 'Shirt Buttons', 'Buttons', 'Sewing Thread', 'Collar Fusing', 'Main Label', 'Size Label', 'Wash Care Label', 'Packing Cover', 'Carton Box', 'Zip', 'Elastic', 'Polybag', 'Carton']
export const BOM_UNITS = ['pcs', 'g', 'grams', 'dozen', 'gross', 'cone', 'm', 'kg', 'box', 'bundle']

/** Standard unit conversion factors into rate units (configurable per BOM row). */
export const BOM_UNIT_CONVERSIONS: Record<string, number> = {
  gross: 144,
  dozen: 12,
  pcs: 1,
}

export const CHARGE_BASES: { value: ChargeBasis; label: string; short: string }[] = [
  { value: 'per_piece', label: 'Per Piece', short: '/pc' },
  { value: 'per_kg', label: 'Per KG', short: '/kg' },
  { value: 'per_m', label: 'Per Meter', short: '/m' },
  { value: 'per_design', label: 'Per Design', short: '/design' },
  { value: 'per_batch', label: 'Per Batch', short: '/batch' },
]

export const SIZE_GROUP_TEMPLATES: { label: string; sizes: string[] }[] = [
  { label: '20/22/24', sizes: ['20', '22', '24'] },
  { label: '26/28/30', sizes: ['26', '28', '30'] },
  { label: '32/34/36', sizes: ['32', '34', '36'] },
  { label: 'S', sizes: ['S'] },
  { label: 'M', sizes: ['M'] },
  { label: 'L', sizes: ['L'] },
  { label: 'XL', sizes: ['XL'] },
  { label: '2XL-5XL', sizes: ['2XL', '3XL', '4XL', '5XL'] },
]

export type WorkTextKey = 'laySize' | 'layAvg' | 'layQty' | 'onePiece' | 'prodQty' | 'consumed' | 'wastage'

export const WORK_FIELDS: { key: WorkTextKey; label: string; numeric: boolean; required?: boolean }[] = [
  { key: 'laySize', label: 'Lay Marking Size (meters)', numeric: false },
  { key: 'layAvg', label: 'Lay Marking Avg', numeric: true },
  { key: 'layQty', label: 'Lay Marking Qty (no. of pieces)', numeric: true },
  { key: 'onePiece', label: 'One Piece Avg', numeric: true },
  { key: 'prodQty', label: 'Production Qty', numeric: true, required: true },
  { key: 'consumed', label: 'Production Consumed Qty (raw qty)', numeric: true },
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

export const CHARGE_ROWS: { key: ChargeKey; label: string }[] = [
  { key: 'cutting', label: 'Cutting Charges' },
  { key: 'printing', label: 'Printing Charges' },
  { key: 'embroidery', label: 'Embroidery Charges' },
  { key: 'stitching', label: 'Stitching Charges' },
  { key: 'khajaButton', label: 'Khaja Button Charges' },
  { key: 'washing', label: 'Washing Charges' },
  { key: 'checking', label: 'Checking Charges' },
  { key: 'finishing', label: 'Finishing Charges' },
  { key: 'steamIron', label: 'Steam Iron Charges' },
  { key: 'packing', label: 'Packing Charges' },
  { key: 'maintenance', label: 'Maintenance Charges' },
]

export const CHARGE_KEYS = CHARGE_ROWS.map((r) => r.key)

export const emptyProcessCharges = (c?: Partial<Charges>): ProcessChargeConfig[] =>
  CHARGE_ROWS.map(({ key }) => ({
    key,
    enabled: true,
    rate: c?.[key] ?? 0,
    basis: 'per_piece' as ChargeBasis,
    doneBy: 'own',
  }))

export const emptyCharges = (): Charges => ({
  cutting: 0,
  printing: 0,
  embroidery: 0,
  stitching: 0,
  khajaButton: 0,
  washing: 0,
  checking: 0,
  finishing: 0,
  steamIron: 0,
  packing: 0,
  maintenance: 0,
})
