import type { ChargeBasis, ChargeKey, Charges, DB, Measure, ProcessChargeConfig, ProductionType, Role, UnitId, User, WorkForm } from './types'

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
  { id: 'khaja', name: 'Khaja Button Unit', short: 'Khaja Button', tag: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500' },
  { id: 'printing', name: 'Printing Unit', short: 'Printing', tag: 'bg-purple-50 text-purple-800 border-purple-200', dot: 'bg-purple-500' },
  { id: 'embroidery', name: 'Embroidery Unit', short: 'Embroidery', tag: 'bg-pink-50 text-pink-800 border-pink-200', dot: 'bg-pink-500' },
  { id: 'washing', name: 'Washing Unit', short: 'Washing', tag: 'bg-cyan-50 text-cyan-800 border-cyan-200', dot: 'bg-cyan-500' },
  { id: 'checking', name: 'Checking Unit', short: 'Checking', tag: 'bg-lime-50 text-lime-800 border-lime-300', dot: 'bg-lime-500' },
  { id: 'steam', name: 'Steam Iron Unit', short: 'Steam Iron', tag: 'bg-teal-50 text-teal-800 border-teal-200', dot: 'bg-teal-500' },
  { id: 'packing', name: 'Packing Unit', short: 'Packing', tag: 'bg-[#f7efe6] text-[#6b3f1d] border-[#e3cdb4]', dot: 'bg-[#8b5a2b]' },
  { id: 'dispatch', name: 'Dispatching Unit', short: 'Dispatching', tag: 'bg-slate-100 text-slate-700 border-slate-300', dot: 'bg-slate-500' },
]

export const UNIT_IDS = UNITS.map((u) => u.id)

/** New format: sections in the order the owner sees them. Cutting first, Dispatching always last. */
export const SECTION_ORDER: UnitId[] = ['cutting', 'printing', 'embroidery', 'stitching', 'khaja', 'washing', 'checking', 'steam', 'packing', 'dispatch']
/** Sections a cutting can be sent to after cutting */
export const NEXT_SECTIONS: UnitId[] = SECTION_ORDER.filter((s) => s !== 'cutting')

export const CUSTOM_SECTION_PREFIX = 'custom:'

export const isCustomSection = (id: string): boolean => id.startsWith(CUSTOM_SECTION_PREFIX)

export const customSectionLabel = (id: string): string =>
  isCustomSection(id) ? id.slice(CUSTOM_SECTION_PREFIX.length).trim() : id

export function makeCustomSectionId(label: string): UnitId {
  const clean = label.trim().replace(/\s+/g, ' ')
  return `${CUSTOM_SECTION_PREFIX}${clean}` as UnitId
}

const CUSTOM_UNIT_PALETTE: { tag: string; dot: string }[] = [
  { tag: 'bg-violet-50 text-violet-800 border-violet-200', dot: 'bg-violet-500' },
  { tag: 'bg-rose-50 text-rose-800 border-rose-200', dot: 'bg-rose-500' },
  { tag: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500' },
  { tag: 'bg-sky-50 text-sky-800 border-sky-200', dot: 'bg-sky-500' },
  { tag: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200', dot: 'bg-fuchsia-500' },
  { tag: 'bg-indigo-50 text-indigo-800 border-indigo-200', dot: 'bg-indigo-500' },
]

function customPaletteFor(label: string) {
  let hash = 0
  for (let i = 0; i < label.length; i++) hash = (hash * 31 + label.charCodeAt(i)) >>> 0
  return CUSTOM_UNIT_PALETTE[hash % CUSTOM_UNIT_PALETTE.length]
}

let sectionLabelOverrides: Record<string, string> = {}

/** Sync live display-name overrides for built-in sections from DB. */
export function setSectionLabelOverrides(overrides?: Record<string, string>) {
  sectionLabelOverrides = overrides ? { ...overrides } : {}
}

export function unitInfo(id: UnitId): UnitInfo {
  const found = UNITS.find((u) => u.id === id)
  if (found) {
    const ov = sectionLabelOverrides[id]?.trim()
    if (!ov) return found
    return { ...found, short: ov, name: `${ov} Unit` }
  }
  const label = customSectionLabel(id) || id
  const pal = customPaletteFor(label.toLowerCase())
  return { id, name: `${label} Unit`, short: label, tag: pal.tag, dot: pal.dot }
}

/** Collect every custom section id stored locally or referenced inside loaded Supabase records. */
export function collectCustomSectionIds(db?: Pick<DB, 'customSections' | 'people' | 'styles' | 'productions'>): UnitId[] {
  const seen = new Map<string, UnitId>()
  const add = (id: string | undefined) => {
    if (!id || !isCustomSection(id)) return
    const label = customSectionLabel(id)
    if (!label) return
    const key = label.toLowerCase()
    if (!seen.has(key)) seen.set(key, `${CUSTOM_SECTION_PREFIX}${label}` as UnitId)
  }
  if (db) {
    for (const s of db.customSections ?? []) add(s)
    for (const p of db.people ?? []) for (const s of p.sections ?? []) add(s)
    for (const st of db.styles ?? []) for (const s of st.applicableUnits ?? []) add(s)
    for (const pr of db.productions ?? []) {
      for (const iss of pr.issues ?? []) add(iss.section)
      for (const st of pr.steps ?? []) add(st.unit)
      for (const ce of pr.cuttingEntries ?? []) {
        for (const s of ce.applicableUnits ?? []) add(s)
        for (const da of ce.departmentAssignments ?? []) add(da.unit)
        for (const rt of ce.conditionalRoutes ?? []) {
          add(rt.toUnit)
          for (const su of rt.skippedUnits ?? []) add(su)
        }
      }
    }
  }
  return [...seen.values()]
}

/** All sections in owner display order: built-in Cutting → … → custom sections → Dispatching. */
export function allSectionOrder(db?: Pick<DB, 'customSections' | 'hiddenSections' | 'people' | 'styles' | 'productions'>): UnitId[] {
  const hidden = new Set<string>(db?.hiddenSections ?? [])
  const customs = collectCustomSectionIds(db)
  const beforeDispatch = SECTION_ORDER.filter((s) => s !== 'dispatch' && !hidden.has(s))
  const dispatchPart: UnitId[] = hidden.has('dispatch') ? [] : ['dispatch']
  return [...beforeDispatch, ...customs, ...dispatchPart]
}

export function allNextSections(db?: Pick<DB, 'customSections' | 'hiddenSections' | 'people' | 'styles' | 'productions'>): UnitId[] {
  return allSectionOrder(db).filter((s) => s !== 'cutting')
}

export function allUnits(db?: Pick<DB, 'customSections' | 'hiddenSections' | 'people' | 'styles' | 'productions'>): UnitInfo[] {
  return allSectionOrder(db).map((id) => unitInfo(id))
}

export function sectionSortIndex(order: UnitId[], id: UnitId | undefined): number {
  if (!id) return order.length
  const i = order.indexOf(id)
  return i === -1 ? order.length : i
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

export const PRODUCTS = ['Shirt', 'T-shirt', 'Lower', 'Short', 'Long Short', 'Cargo Lower', 'Cargo Shorts']
export const GENDERS = ['Men', 'Boys', 'Men & Boys']
export const MODELS = ['Regular', 'Slim Fit', 'Semi Baggy', 'Mid Length', 'Knee Length', 'N/A']
export const STYLE_STATUSES = ['Regular', 'Close', 'Suspense', 'Sport Team', 'N/A']
export const SLEEVES = ['Half', 'Full', 'N/A']
export const BOM_ITEMS = ['Main Fabric', 'Shirt Buttons', 'Buttons', 'Sewing Thread', 'Collar Fusing', 'Main Label', 'Size Label', 'Wash Care Label', 'Packing Cover', 'Carton Box', 'Zip', 'Elastic', 'Polybag', 'Carton']
export const BOM_UNITS = ['pcs', '1 pcs', '2 pcs', '3 pcs', '4 pcs', 'g', 'grams', 'dozen', 'gross', 'cone', 'm', 'kg', 'box', 'bundle']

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
  { key: 'onePiece', label: 'One Piece Avg', numeric: true },
  { key: 'prodQty', label: 'Cutting Quantity', numeric: true, required: true },
  { key: 'consumed', label: 'Consumed Fabric', numeric: true },
  { key: 'wastage', label: 'Balance', numeric: true },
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

export const COLOURS = [
  'Black',
  'Biscuit',
  'Mehendi',
  'Airforce',
  'Navy Blue',
  'Navy',
  'Grey',
  'White',
  'Red',
  'Royal Blue',
  'Maroon',
  'Olive',
  'Khaki',
]

export const COLOUR_PALETTE: Record<string, [string, string]> = {
  black: ['#1e2024', '#0b0c0e'],
  biscuit: ['#c9ad7c', '#9d8052'],
  mehendi: ['#627038', '#3e4a20'],
  mehandi: ['#627038', '#3e4a20'],
  mehandii: ['#627038', '#3e4a20'],
  airforce: ['#5d7e9c', '#3c5975'],
  airfirce: ['#5d7e9c', '#3c5975'],
  'navy blue': ['#1e325c', '#101d3b'],
  navy: ['#1e325c', '#101d3b'],
  grey: ['#7c838d', '#545a63'],
  gray: ['#7c838d', '#545a63'],
  white: ['#f3f4f6', '#d6dae0'],
  red: ['#b92828', '#7f1616'],
  'royal blue': ['#284fb5', '#17327d'],
  maroon: ['#6e1d2a', '#461019'],
  olive: ['#656b38', '#424722'],
  khaki: ['#b39f72', '#87754b'],
  beige: ['#d8c5a3', '#b09a75'],
  cream: ['#ede4cf', '#cbbda0'],
  mustard: ['#c99628', '#966c14'],
  'bottle green': ['#1d4f38', '#0f3021'],
  green: ['#2d6a45', '#1a422a'],
  'sky blue': ['#68a5d8', '#3f76a6'],
  wine: ['#5f2036', '#3c1120'],
  coffee: ['#5c4033', '#3a251c'],
  charcoal: ['#36393f', '#1e2024'],
}

export function resolveColourSwatchHex(colour: string): [string, string] {
  const norm = colour.trim().toLowerCase()
  if (!norm) return ['#cbd5e1', '#94a3b8']
  if (COLOUR_PALETTE[norm]) return COLOUR_PALETTE[norm]
  for (const [key, pair] of Object.entries(COLOUR_PALETTE)) {
    if (norm.includes(key)) return pair
  }
  let hash = 0
  for (let i = 0; i < norm.length; i++) hash = (hash * 31 + norm.charCodeAt(i)) % 360
  return [`hsl(${hash}, 38%, 48%)`, `hsl(${hash}, 42%, 30%)`]
}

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

export function chargeLabel(key: string, customLabel?: string): string {
  if (customLabel?.trim()) return customLabel.trim()
  return CHARGE_ROWS.find((r) => r.key === key)?.label ?? key
}

const UNIT_TO_CHARGE_KEY: Partial<Record<UnitId, ChargeKey>> = {
  cutting: 'cutting',
  stitching: 'stitching',
  khaja: 'khajaButton',
  printing: 'printing',
  embroidery: 'embroidery',
  washing: 'washing',
  checking: 'checking',
  steam: 'steamIron',
  packing: 'packing',
}

export function unitChargeKey(unit: UnitId): ChargeKey | null {
  return UNIT_TO_CHARGE_KEY[unit] ?? null
}

export function chargeKeyUnit(key: string): UnitId | null {
  for (const [u, ck] of Object.entries(UNIT_TO_CHARGE_KEY)) {
    if (ck === key) return u as UnitId
  }
  return null
}

export const EXTRA_STYLE_FIELD_SUGGESTIONS = ['Fit', 'Collar', 'Pocket', 'Gender', 'Model', 'GSM', 'Width', 'Colour']

export const emptyProcessCharges = (c?: Partial<Charges>): ProcessChargeConfig[] =>
  CHARGE_ROWS.map(({ key }) => ({
    key,
    enabled: true,
    rate: c?.[key] ?? 0,
    basis: 'per_piece' as ChargeBasis,
    doneBy: 'own',
  }))

export const CUTTING_STATUS_META: Record<string, { label: string; tone: 'grey' | 'indigo' | 'amber' | 'green' | 'red' }> = {
  draft: { label: 'Draft', tone: 'grey' },
  assigned: { label: 'Assigned', tone: 'indigo' },
  in_progress: { label: 'In Progress', tone: 'amber' },
  completed: { label: 'Completed', tone: 'green' },
  reconciliation_pending: { label: 'Pending Reconciliation', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
}

export const DEPT_STATUS_META: Record<string, { label: string; tone: 'grey' | 'indigo' | 'amber' | 'green' | 'red' }> = {
  waiting_assignment: { label: 'Waiting for Assignment', tone: 'grey' },
  assigned: { label: 'Assigned', tone: 'indigo' },
  in_progress: { label: 'In Progress', tone: 'amber' },
  partially_completed: { label: 'Partially Completed', tone: 'amber' },
  completed: { label: 'Completed', tone: 'green' },
  pending_quantity: { label: 'Pending Quantity', tone: 'amber' },
  exception: { label: 'Rejected / Exception', tone: 'red' },
}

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
