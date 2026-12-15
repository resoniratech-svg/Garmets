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

export interface User {
  id: string
  name: string
  role: Role
}

export interface Piece {
  id: string
  sno: number
  type: PieceType
  qty: number
  rate: number
  /** id of the production that used this piece */
  usedIn?: string
  /** where the piece came from (missing = an inward bill) */
  source?: { kind: 'inward' | 'balanceReturn'; productionId?: string }
}

export interface Inward {
  id: string
  no: string
  date: string // YYYY-MM-DD
  supplier: string
  billNo: string
  billDate: string
  fabric: string
  measure: Measure
  billQty: number
  rate: number
  billAmount: number
  /** Transport details */
  lrNo?: string
  transport?: string
  location?: string
  bookingDate?: string
  bags?: string
  pieces: Piece[]
  createdAt: string
  /** 'balanceReturn' = fabric left over from a production, put back in stock (not shown in the Inward list) */
  kind?: 'inward' | 'balanceReturn'
  /** for a balance return: the production it came from */
  productionId?: string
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
  /** Design / decoration, e.g. Chest printing */
  pattern?: string
  /** Product Master row this was picked from */
  masterId?: string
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
  pattern: string
  status: string
  /** Pieces in each box, e.g. 20 */
  boxMode?: string
  /** Fabric needed for one piece, e.g. 0.5 */
  fabricPerPiece?: number
  fabricPerPieceUnit?: Measure
  createdAt: string
}

export interface BomRow {
  id: string
  item: string
  qty: number
  unit: string
  amount: number
}

/** The 7 fields every unit fills. Kept as typed text. */
export interface WorkForm {
  laySize: string
  layAvg: string
  layQty: string
  onePiece: string
  prodQty: string
  consumed: string
  wastage: string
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

export type ChargeMode = 'perPiece' | 'total'
export interface Charge {
  mode: ChargeMode
  amount: number
}
export type ChargeKey = 'cutting' | 'stitching' | 'finishing' | 'packing'
export type Charges = Record<ChargeKey, Charge>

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
  measure: Measure
  pieceRefs: PieceRef[]
  style: StyleDetails
  bom: BomRow[]
  /** Ticked units, in job-card order. Dispatching is always last. */
  steps: Step[]
  /** The unit holding the production right now (sent / received / submitted) */
  current: UnitId | null
  closedAt?: string
  slip?: SlipSettings
  /** Pieces ordered */
  orderQty: number
  /** Fabric needed per piece (kg or m, same as measure). 0 = not known */
  fabricPerPiece: number
  /** Making charges (owner only) */
  charges: Charges
  /** Left-over fabric put back in stock */
  balanceReturns: BalanceReturn[]
}

export interface DB {
  inwards: Inward[]
  productions: Production[]
  styles: StyleMaster[]
  nextInward: number
  nextProduction: number
  nextIssue: number
  /** data format version, for upgrades */
  version?: number
}
