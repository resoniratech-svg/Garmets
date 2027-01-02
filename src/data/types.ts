export type BuiltInUnitId =
  | 'cutting'
  | 'stitching'
  | 'khaja'
  | 'printing'
  | 'embroidery'
  | 'washing'
  | 'checking'
  | 'steam'
  | 'packing'
  | 'dispatch'

export type CustomSectionId = `custom:${string}`
export type UnitId = BuiltInUnitId | CustomSectionId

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
  /** Uploaded photo of the cloth (data URL) */
  image?: string
}

export interface Piece {
  id: string
  /** Persistent readable Roll / Lump ID (e.g. KNR1521-R1) */
  code?: string
  sno: number
  /** Which fabric of the inward (Particular) */
  fabricId: string
  type: PieceType
  qty: number
  /** Per-roll unit ('kg' or 'm'). Falls back to inward's billUnit when omitted. */
  unit?: Measure
  /** Quantity taken by productions (0..qty) */
  usedQty: number
  /** Number of physical lumps/rolls combined in this row (defaults to 1). */
  pcsCount?: number
  rate: number
  colour?: string
  parcelNo?: string
  layQty?: number
  /** Optional roll-specific recorded conversion (never assumed globally) */
  altQty?: number
  altMeasure?: Measure
  remarks?: string
  /** Legacy: id of the production that used this whole piece */
  usedIn?: string
  /** Where the piece came from (missing = an inward bill) */
  source?: { kind: 'inward' | 'balanceReturn'; productionId?: string; cuttingEntryId?: string }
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
  transportFreight?: number
  transportFreightPaid?: boolean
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
  /** for a balance return: the production (and optional cutting entry) it came from */
  productionId?: string
  cuttingEntryId?: string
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

export interface CustomField {
  id: string
  label: string
  value: string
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
  /** Optional standard field keys removed by the user */
  hiddenFields?: string[]
  /** Extra custom fields added manually */
  customFields?: CustomField[]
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
  key: string
  label?: string
  enabled: boolean
  rate: number
  basis: ChargeBasis
  doneBy: DoneBy
  vendor?: string
  effectiveDate?: string
}

/** Saved rate card entry per Job Worker / Vendor / Client and process */
export interface VendorRate {
  id: string
  /** Job Worker / Vendor / Client name */
  vendor: string
  /** Process / Charge key (e.g. 'stitching', 'printing', or custom key) */
  chargeKey: string
  /** Optional custom process label */
  label?: string
  /** Rate in ₹ */
  rate: number
  basis: ChargeBasis
  /** Optional style code or name scope */
  style?: string
  /** Optional product or category scope */
  product?: string
  updatedAt?: string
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
  hiddenFields?: string[]
  customFields?: CustomField[]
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
  rawQty?: number
  onePiece?: number
  pieceLabel?: string
  pieceIds?: string[]
  pieces: number
  consumed: number
  scrapWastage: number
  reusableLeftover: number
}

export interface CuttingColourRoll {
  id: string
  weightKg: number
  layQty: number
}

export type BalanceDisposition = 'balance' | 'wastage' | 'split'

export interface CuttingColourRow {
  id: string
  pieceId?: string
  fabricName?: string
  pieceType?: PieceType
  weightKg?: number
  unit?: Measure
  rate?: number
  inwardNo?: string
  parcelNo?: string
  remarks?: string
  laySize: string
  layAvgKg: string
  layQty: string
}

export interface CuttingColourEntry {
  id: string
  colour: string
  /** Supporting fabric weight for this colour (used to compute Production Wastage = Total Fabric Weight - Consumed Qty). */
  totalFabricWeightKg?: number
  /** Clean 7-field cutting records for this colour (one row by default, or multiple via Add Row). */
  rows?: CuttingColourRow[]
  rolls: CuttingColourRoll[]
  laySize: string
  layAvgKg: string
  layQtyOverride?: string
  balanceDisposition?: BalanceDisposition
  scrapWastageKg?: string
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
  colourCuttings?: CuttingColourEntry[]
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
  /** Job-worker / client-specific charge rate agreed when sending this stage */
  rate?: number
  /** Charge basis for the agreed job-worker rate */
  rateBasis?: ChargeBasis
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
  cuttingEntryId?: string
  batchId?: string
  label?: string
}

export type CuttingMasterStatus =
  | 'draft'
  | 'assigned'
  | 'in_progress'
  | 'completed'
  | 'reconciliation_pending'
  | 'approved'

export type DepartmentStatus =
  | 'waiting_assignment'
  | 'assigned'
  | 'in_progress'
  | 'partially_completed'
  | 'completed'
  | 'pending_quantity'
  | 'exception'

export interface LayMarkingGridItem {
  id: string
  size: string
  qty: number
}

export interface CuttingSizePlanItem {
  id: string
  label: string
  qty: number
}

export interface AssignmentHistoryItem {
  id: string
  at: string
  from?: string
  to: string
  note?: string
  department: UnitId
}

export interface DepartmentAssignment {
  cuttingEntryId: string
  unit: UnitId
  worker: string
  assignedAt: string
  status: DepartmentStatus
  issuedQty?: number
  receivedQty?: number
  rejectedQty?: number
  remarks?: string
  history?: AssignmentHistoryItem[]
}

export interface ConditionalRoute {
  id: string
  cuttingEntryId: string
  groupLabel: string
  sizes?: string[]
  qty: number
  fromUnit: UnitId
  toUnit: UnitId
  skippedUnits: UnitId[]
  worker?: string
  status: DepartmentStatus
  receivedQty?: number
  rejectedQty?: number
  remarks?: string
  createdAt: string
}

export interface EndBitsSource {
  productionId: string
  cuttingEntryIds: string[]
  pieceIds: string[]
  qty: number
  measure: Measure
}

/** Independent cutting entry inside a single Production Order */
export interface CuttingEntry {
  id: string
  /** Cutting label, e.g. C1, C2, Cut #1, End Bits Cutting */
  name: string
  createdAt: string
  /** Unit of this cutting entry's fabric stock, allocation, consumption & costing */
  measure: Measure
  productionType?: ProductionType
  manufacturingMethod: ManufacturingMethod
  /** Roll/lump quantities allocated specifically to this cutting entry */
  takes: ProductionTake[]
  /** Style assigned to this cutting entry */
  style: StyleDetails
  /** Independent product category & subcategory */
  productCategory?: string
  productType?: string
  /** Configured colours for this cutting */
  colours?: string[]
  /** Configured sizes and target quantities */
  sizePlan?: CuttingSizePlanItem[]
  /** Owner-entered dynamic Lay Marking Size grid (top row size, bottom row value) */
  layMarkingGrid?: LayMarkingGridItem[]
  /** Owner-entered colour-wise Lay Marking Average (keyed by lowercase colour name) */
  colourLayAvgs?: Record<string, string>
  /** Single responsible Cutting Master assigned to this complete cutting */
  assignedMaster?: string
  /** Assignment / reassignment audit history */
  assignmentHistory?: AssignmentHistoryItem[]
  /** Owner instructions shown on Cutting Master screen and Job Cards */
  ownerInstructions?: string
  /** Notes saved by Cutting Master against this specific cutting */
  cuttingNotes?: string
  /** Cutting workflow status */
  status?: CuttingMasterStatus
  /** Applicable downstream units configured for this cutting */
  applicableUnits?: UnitId[]
  /** End bits cutting task traceability */
  isEndBitsTask?: boolean
  endBitsSource?: EndBitsSource
  /** Per-department complete-cutting assignments */
  departmentAssignments?: DepartmentAssignment[]
  /** Partial routing by product or size group while retaining cutting association */
  conditionalRoutes?: ConditionalRoute[]
  /** BOM loaded/edited for this cutting entry */
  bom: BomRow[]
  /** Applicable process/making charges for this cutting entry */
  charges: Charges
  processCharges?: ProcessChargeConfig[]
  /** Cutting Master record for this cutting entry */
  cuttingForm?: WorkForm
  cuttingStatus?: 'pending' | 'submitted' | 'confirmed'
  cuttingSubmittedAt?: string
  cuttingConfirmedAt?: string
  /** Reusable leftovers returned back to stock from this cutting entry */
  balanceReturns: BalanceReturn[]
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
  /** Multiple independent cutting entries within this single production order */
  cuttingEntries?: CuttingEntry[]
  /** New format (2): a pool of fabric split into cuttings C1, C2 … that move as issues. Missing = old format (read-only). */
  notesFormatVersion?: 2
  /** New format: the cuttings of this production */
  cuttings?: Cutting[]
  /** New format: every send of cutting parts to one person in one section */
  issues?: Issue[]
}

/* ================= New format: People, Cuttings, Issues ================= */

/** A section a person can work in (same ids as the unit logins) */
export type SectionId = UnitId

export interface Person {
  id: string
  name: string
  type: 'inhouse' | 'outside'
  sections: SectionId[]
  phone?: string
  active: boolean
}

export interface SizeCell {
  size: string
  value: number
}

export interface CutSizeGroup {
  name: string
  sizes: string[]
}

export interface SizePcs {
  size: string
  pcs: number
}

export interface CuttingForm {
  rollWeight: number
  layMarkingQty: number
  onePcAvg: number
  layQty: number
  cuttingQty: number
  consumedFabric: number
  balance: number
  cutBySize: SizePcs[]
}

export type CuttingStatus = 'notSent' | 'sent' | 'received' | 'submitted' | 'confirmed' | 'sentBack'

export interface CuttingNote {
  at: string
  text: string
}

export interface Cutting {
  id: string
  /** C1, C2 … within the production */
  no: number
  isEndBits?: boolean
  colour: string
  styleId: string
  styleSnapshot: StyleDetails
  /** Owner: lay marking sizes (top row size, bottom row value) */
  sizeGrid: SizeCell[]
  /** Optional Boys / Men groups for splitting later */
  sizeGroups?: CutSizeGroup[]
  /** Owner only: kg or m per lay */
  layMarkingAvg: number
  /** Planned fabric for this cutting (guide for the cutting master) */
  fabricToUse?: number
  bom: BomRow[]
  charges: Charges
  personId: string
  status: CuttingStatus
  form?: CuttingForm
  notes: CuttingNote[]
  sendBackNote?: string
  createdAt: string
  sentAt?: string
  receivedAt?: string
  submittedAt?: string
  confirmedAt?: string
}

export interface IssuePart {
  cuttingId: string
  sizes: string[]
}

export interface PanelLine {
  cuttingId: string
  colour: string
  size: string
  pcs: number
}

export interface JobCardBomItem {
  item: string
  qty: number
  unit: string
}

export interface JobCard {
  work: string
  how: string
  /** data: URLs of design / sample photos */
  photos: string[]
  bomItems: JobCardBomItem[]
  /** Owner only */
  chargePerPc: number
}

export interface IssueReceiptLine {
  cuttingId: string
  size: string
  pcs: number
}

export interface IssueReceipt {
  at: string
  bySize: IssueReceiptLine[]
  note?: string
}

export type IssueStatus = 'sent' | 'accepted' | 'submitted' | 'confirmed' | 'sentBack'

/** One send of cutting parts to one person in one section */
export interface Issue {
  id: string
  /** MIxxx/n */
  miStage: string
  section: SectionId
  personId: string
  parts: IssuePart[]
  panels: PanelLine[]
  jobCard: JobCard
  issuedQty: number
  receipts: IssueReceipt[]
  status: IssueStatus
  sendBackNote?: string
  sentAt: string
  acceptedAt?: string
  submittedAt?: string
  confirmedAt?: string
}

export interface ProductCategoryMaster {
  id: string
  name: string
  types: string[]
}

export interface ProductMasterConfig {
  styleFields: string[]
  categories: ProductCategoryMaster[]
  sizes: string[]
}

export interface SupplierMaster {
  id: string
  name: string
  mobile: string
  category: string
  address: string
  city: string
  pinNo: string
  state: string
  gstNo: string
  gstStateCode?: string
  transportName: string
  crossingTransport: string
  /** Additional transports linked to this supplier */
  transports?: string[]
}

export interface CustomerMaster {
  id: string
  name: string
  mobile: string
  address: string
  city: string
  gstNo: string
  state: string
  transport: string
  crossingTransport: string
}

export interface JobUnitMaster {
  id: string
  code: string
  unitName: string
  workerName: string
  mobile: string
  address: string
  city: string
  gstNo: string
  workTypes: string[]
}

export interface TransportMaster {
  id: string
  name: string
  code: string
  address: string
  city: string
  gstNo: string
  gstStateCode?: string
  transportType: string
  contactPerson: string
  mobile: string
  bookingLocation: string
  deliveryLocation: string
  crossingDelivery: string
  chargePerKg: string
  fixedParcelRate: string
}

export interface FabricMaster {
  id: string
  name: string
  fabricType: string
  category: string
  description: string
  supplierName: string
  purchaseUnit: string
  purchaseRate: number
  gsm: string
  width: string
  composition: string
  fabricMode: string
  image?: string
}

export interface BomTemplateMaterial {
  id: string
  name: string
  qty: number
  unit: string
  rate: number
}

export interface BomTemplateCharge {
  id: string
  name: string
  qty: number
  rate: number
}

export interface BomTemplateSizeRow {
  id: string
  sizeLabel: string
  fabAvg: number
  rmCost?: number
  abcAmount?: number
  landingPrice?: number
}

export interface BomTemplate {
  id: string
  name: string
  styleName: string
  styleNo: string
  brand: string
  productCategory: string
  productType: string
  fabricType: string
  fabricRate: number
  materials: BomTemplateMaterial[]
  jobWorkCharges: BomTemplateCharge[]
  additionalCharges: BomTemplateCharge[]
  sizePrices: BomTemplateSizeRow[]
}

export type PurchaseOrderStatus = 'Draft' | 'Ordered' | 'Partially Received' | 'Received' | 'Cancelled'

export interface PurchaseOrderItem {
  id: string
  fabricMasterId?: string
  fabricName: string
  image?: string
  colour?: string
  gsm?: string
  width?: string
  qty: number
  unit: Measure
  rate: number
}

export interface PurchaseOrder {
  id: string
  poNo: string
  poDate: string
  expectedDate?: string
  supplierId?: string
  supplierName: string
  supplierLocation?: string
  gstStateCode?: string
  transportId?: string
  transportName?: string
  crossingTransport?: string
  status: PurchaseOrderStatus
  notes?: string
  linkedInwardId?: string
  linkedInwardNo?: string
  items: PurchaseOrderItem[]
  createdAt: string
}

export interface MastersData {
  productConfig: ProductMasterConfig
  suppliers: SupplierMaster[]
  customers: CustomerMaster[]
  jobUnits: JobUnitMaster[]
  transports: TransportMaster[]
  fabrics: FabricMaster[]
  boms: BomTemplate[]
  purchaseOrders?: PurchaseOrder[]
}

export interface DB {
  inwards: Inward[]
  productions: Production[]
  styles: StyleMaster[]
  materials?: RawMaterialItem[]
  /** Client / Vendor / Job Worker-specific process rate card */
  vendorRates?: VendorRate[]
  /** Standalone master records (Product config, Party, Transport, Fabric, BOM) */
  masters?: MastersData
  /** Reusable swatch images keyed by lowercase colour name */
  colourImages?: Record<string, string>
  /** People who do the work (in-house or outside), by section */
  people?: Person[]
  /** Custom sections manually added from People (persisted locally and recovered from Supabase records) */
  customSections?: SectionId[]
  /** Optional display name overrides for built-in sections */
  sectionLabels?: Record<string, string>
  /** Built-in sections hidden/deleted when unused */
  hiddenSections?: SectionId[]
  nextInward: number
  nextProduction: number
  nextIssue: number
  nextPo?: number
  /** data format version, for upgrades */
  version?: number
}
