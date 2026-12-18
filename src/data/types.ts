export type UnitId =
  | 'cutting'
  | 'stitching'
  | 'printing'
  | 'embroidery'
  | 'washing'
  | 'checking'
  | 'steam'
  | 'packing'
  | 'dispatch'

export type Role = 'owner' | UnitId
export type Measure = 'kg' | 'm'
export type PieceType = 'Lump' | 'Roll'
export type ProductionType = 'woven' | 'knitted'
export type ManufacturingMethod = 'inHouse' | 'outside'
export type ChargeBasis = 'per_piece' | 'per_kg' | 'per_m' | 'per_design' | 'per_batch'

export interface User {
  id: string
  name: string
  role: Role
}

export interface InwardFabric {
  id: string
  name: string
  price: number
  colour?: string
  gsm?: string
  width?: string
}

export interface Piece {
  id: string
  sno: number
  /** Which fabric of the inward (Particular) */
  fabricId: string
  type: PieceType
  qty: number
  /** Quantity taken by productions (0..qty) */
  usedQty: number
  rate: number
  parcelNo?: string
  /** Optional roll-specific recorded conversion (never assumed globally) */
  altQty?: number
  altMeasure?: Measure
  remarks?: string
  /** Legacy: id of the production that used this whole piece */
  usedIn?: string
  /** Where the piece came from (missing = an inward bill) */
  source?: { kind: 'inward' | 'balanceReturn'; productionId?: string }
}

export interface Inward {
  id: string
  no: string
  /** Goods Received Date (YYYY-MM-DD) */
  grd: string
  /** Kept in sync with grd for sorting / legacy compatibility */
  date: string
  supplier: string
  supplierLocation?: string
  transport?: string
  lrNo?: string
  /** Whole number of parcels/bags in the lot */
  lot?: number
  billNo: string
  billDate: string
  billAmount: number
  billUnit: Measure
  billQty: number
  fabrics: InwardFabric[]
  pieces: Piece[]
  createdAt: string
  /** 'balanceReturn' = fabric left over from a production, put back in stock (not shown in the Inward list) */
  kind?: 'inward' | 'balanceReturn'
  /** for a balance return: the production it came from */
  productionId?: string
  /** Legacy fields kept for old records */
  fabric?: string
  measure?: Measure
  rate?: number
  location?: string
  bookingDate?: string
  bags?: string
}

export interface SizeGroup {
  id: string
  label: string
  sizes: string[]
  fabricPerPiece: number
  makingRate?: number
}

export interface StyleDetails {
  styleName: string
  styleId: string
  product: string
  gender: string
  model: string
  boxMode: string
  status: string
  sleeves: string
  fabric: string
  colour?: string
  gsm?: string
  width?: string
  /** Design / decoration, e.g. Chest printing */
  pattern?: string
  /** Product Master row this was picked from */
  masterId?: string
}

export interface RawMaterialItem {
  id: string
  name: string
  unit: string
  rate: number
  stockQty?: number
}

export interface BomRow {
  id: string
  item: string
  qtyPerPiece: number
  /** Unit the rate is quoted in (or single unit when consumeUnit is omitted) */
  unit: string
  rate: number
  /** Consumption unit when different from rate unit (e.g. 'pcs' while unit is 'gross') */
  consumeUnit?: string
  /** Number of consumeUnit per 1 rate unit (e.g. 144 for gross, 12 for dozen) */
  conversionFactor?: number
  /** Optional available stock quantity for reference */
  availableStock?: number
}

export type ChargeKey =
  | 'cutting'
  | 'printing'
  | 'embroidery'
  | 'stitching'
  | 'khajaButton'
  | 'washing'
  | 'checking'
  | 'finishing'
  | 'steamIron'
  | 'packing'
  | 'maintenance'

export type Charges = Record<ChargeKey, number>

export interface ProcessChargeConfig {
  key: ChargeKey
  enabled: boolean
  rate: number
  basis: ChargeBasis
  doneBy: DoneBy
  vendor?: string
  effectiveDate?: string
}

/** One row of the Product Master (design list) */
export interface StyleMaster {
  id: string
  /** Style Name (old) */
  styleName: string
  /** Style No (new) */
  styleNo: string
  /** Style No (revised) – only when the code changed again */
  styleNoRevised: string
  product: string
  sleeves: string
  fabric: string
  colour?: string
  gsm?: string
  width?: string
  pattern: string
  status: string
  /** Pieces in each box, e.g. 20 */
  boxMode?: string
  /** Fabric needed for one piece, e.g. 0.5 */
  fabricPerPiece?: number
  fabricPerPieceUnit?: Measure
  /** In-house vs outside consumption rates (never assumed equal) */
  defaultMethod?: ManufacturingMethod
  inHousePerPiece?: number
  outsidePerPiece?: number
  sizeGroups?: SizeGroup[]
  applicableUnits?: UnitId[]
  bom: BomRow[]
  charges: Charges
  processCharges?: ProcessChargeConfig[]
  createdAt: string
}

export interface CuttingBatch {
  id: string
  batchNo: string
  sizeGroup?: string
  sizes?: string
  pieces: number
  consumed: number
  scrapWastage: number
  reusableLeftover: number
}

export interface DispatchInfo {
  dispatchNo: string
  customer: string
  cartons?: number
  dispatchDate: string
  vehicleNo?: string
  invoiceNo?: string
}

/** The fields every unit fills. Kept as typed text. */
export interface WorkForm {
  laySize: string
  layAvg: string
  layQty: string
  onePiece: string
  prodQty: string
  consumed: string
  wastage: string
  reusableLeftover?: string
  scrapWastage?: string
  receivedQty?: string
  rejectedQty?: string
  processDate?: string
  responsible?: string
  remarks?: string
  cuttingBatches?: CuttingBatch[]
  dispatchInfo?: DispatchInfo
}

/** A goods receipt from a job worker */
export interface Receipt {
  id: string
  date: string // YYYY-MM-DD
  received: number
  rejected: number
  note?: string
}

/** Packed pieces for one colour and size (Packing only) */
export interface PackedCell {
  colour: string
  size: string
  pcs: number
}

export type DoneBy = 'own' | 'jobWorker'

export type StepStatus = 'not_started' | 'sent' | 'received' | 'submitted' | 'confirmed'

export interface Step {
  unit: UnitId
  status: StepStatus
  sentAt?: string
  receivedAt?: string
  submittedAt?: string
  confirmedAt?: string
  form?: WorkForm
  /** Note from the owner when the submission was sent back */
  note?: string
  sendBacks: number
  /** Material issue for this stage, e.g. MI209/2 (set when sent) */
  issueNo?: string
  /** Pieces issued to this stage when it was sent */
  issuedQty?: number
  /** Done by the own unit, or given to a job worker by name */
  doneBy: DoneBy
  jobWorker?: string
  /** Job worker receipts (several allowed) */
  receipts: Receipt[]
  /** Why the owner confirmed while pieces were still pending */
  pendingReason?: string
  /** Packing only: packed pieces by colour and size */
  packedGrid?: PackedCell[]
}

export interface PieceRef {
  inwardId: string
  pieceId: string
}

export interface ProductionTake {
  pieceId: string
  inwardId?: string
  qty: number
  rate: number
}

/** Size slip (label) settings, saved per production */
export interface SlipSettings {
  brand: string
  /** MRP in rupees, as typed */
  mrp: string
  /** month of manufacture, YYYY-MM */
  mfd: string
  netQty: string
  sizes: { size: string; pcs: string }[]
}

export interface BalanceReturn {
  date: string
  qty: number
  pieceId: string
}

export interface Production {
  id: string
  no: string
  /** Material Issue ID, e.g. MI209. Each send adds a stage: MI209/1, MI209/2 … */
  miId: string
  createdAt: string
  productionType?: ProductionType
  manufacturingMethod?: ManufacturingMethod
  colour?: string
  sizeGroups?: SizeGroup[]
  measure: Measure
  /** Fabric takes from pieces (replaces whole-piece selection) */
  takes: ProductionTake[]
  /** Legacy whole-piece refs (kept optional for old data compatibility) */
  pieceRefs?: PieceRef[]
  style: StyleDetails
  bom: BomRow[]
  /** Ticked units, in job-card order. Dispatching is always last. */
  steps: Step[]
  /** The unit holding the production right now (sent / received / submitted) */
  current: UnitId | null
  closedAt?: string
  slip?: SlipSettings
  /** Legacy: pieces ordered (kept read-only on old records) */
  orderQty?: number
  /** Legacy: fabric needed per piece (kept read-only on old records) */
  fabricPerPiece?: number
  /** Making charges per piece (owner only) */
  charges: Charges
  /** Optional detailed process charge configs (supports per_kg, per_m, per_design, per_batch, etc.) */
  processCharges?: ProcessChargeConfig[]
  /** Left-over fabric put back in stock */
  balanceReturns: BalanceReturn[]
}

export interface DB {
  inwards: Inward[]
  productions: Production[]
  styles: StyleMaster[]
  materials?: RawMaterialItem[]
  nextInward: number
  nextProduction: number
  nextIssue: number
  /** data format version, for upgrades */
  version?: number
}
