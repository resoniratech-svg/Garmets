// Bidirectional sync between the app's DB object and the 20 normalized Supabase tables
// defined in supabase/schema.sql.
import { supabase } from '../lib/supabase'
import { emptyCharges } from './constants'
import { buildInitialMasters } from './mastersSeed'
import type {
  BomRow,
  BomTemplate,
  Charges,
  CustomerMaster,
  CuttingEntry,
  DB,
  FabricMaster,
  Inward,
  InwardFabric,
  JobUnitMaster,
  Person,
  Piece,
  ProcessChargeConfig,
  ProductMasterConfig,
  Production,
  PurchaseOrder,
  RawMaterialItem,
  SectionId,
  StyleMaster,
  SupplierMaster,
  TransportMaster,
  VendorRate,
} from './types'

const n = (v: unknown, fallback = 0): number => {
  if (v == null || v === '') return fallback
  const num = Number(v)
  return Number.isFinite(num) ? num : fallback
}
const nOpt = (v: unknown): number | undefined => {
  if (v == null || v === '') return undefined
  const num = Number(v)
  return Number.isFinite(num) ? num : undefined
}
const s = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : v == null ? fallback : String(v))
const sOpt = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined)

type Row = Record<string, unknown>

function assertNoError(error: { message: string } | null, label: string) {
  if (error) throw new Error(`Supabase (${label}): ${error.message}`)
}

async function fetchAll(table: string): Promise<Row[]> {
  if (!supabase) return []
  const { data, error } = await supabase.from(table).select('*')
  assertNoError(error, `select ${table}`)
  return (data ?? []) as Row[]
}

async function upsertRows(table: string, rows: Row[], onConflict = 'id') {
  if (!supabase || rows.length === 0) return
  // Batch in chunks of 200 for large datasets
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200)
    const { error } = await supabase.from(table).upsert(chunk, { onConflict })
    assertNoError(error, `upsert ${table}`)
  }
}

async function pruneMissing(table: string, keepIds: Set<string>, pk = 'id') {
  if (!supabase) return
  const { data, error } = await supabase.from(table).select(pk)
  assertNoError(error, `list ${table}`)
  const toDelete = ((data ?? []) as unknown as Row[])
    .map((r) => String(r[pk]))
    .filter((id) => !keepIds.has(id))
  for (let i = 0; i < toDelete.length; i += 100) {
    const chunk = toDelete.slice(i, i + 100)
    const { error: delErr } = await supabase.from(table).delete().in(pk, chunk)
    assertNoError(delErr, `delete ${table}`)
  }
}

/**
 * Loads the complete DB from Supabase.
 * Returns `null` if the database has no records yet (first-time connection).
 */
export async function loadDbFromSupabase(): Promise<DB | null> {
  if (!supabase) return null
  const [
    countersRows,
    inwardRows,
    inwardFabRows,
    pieceRows,
    styleRows,
    rawMatRows,
    vendorRateRows,
    colourImgRows,
    productCfgRows,
    supplierRows,
    customerRows,
    jobUnitRows,
    transportRows,
    fabricMasterRows,
    bomTemplateRows,
    productionRows,
    cuttingEntryRows,
    peopleRows,
    purchaseOrderRows,
    appSettingsRows,
  ] = await Promise.all([
    fetchAll('app_counters'),
    fetchAll('inwards'),
    fetchAll('inward_fabrics'),
    fetchAll('pieces'),
    fetchAll('styles'),
    fetchAll('raw_materials'),
    fetchAll('vendor_rates'),
    fetchAll('colour_images'),
    fetchAll('product_config'),
    fetchAll('suppliers'),
    fetchAll('customers'),
    fetchAll('job_units'),
    fetchAll('transports'),
    fetchAll('fabric_masters'),
    fetchAll('bom_templates'),
    fetchAll('productions'),
    fetchAll('cutting_entries'),
    fetchAll('people'),
    fetchAll('purchase_orders'),
    fetchAll('app_settings'),
  ])

  const hasAnyData =
    inwardRows.length > 0 ||
    productionRows.length > 0 ||
    styleRows.length > 0 ||
    supplierRows.length > 0 ||
    customerRows.length > 0 ||
    jobUnitRows.length > 0 ||
    transportRows.length > 0 ||
    fabricMasterRows.length > 0 ||
    bomTemplateRows.length > 0 ||
    purchaseOrderRows.length > 0 ||
    peopleRows.length > 0
  if (!hasAnyData) return null

  const fabsByInward = new Map<string, InwardFabric[]>()
  for (const r of inwardFabRows) {
    const inwId = s(r.inward_id)
    const list = fabsByInward.get(inwId) ?? []
    list.push({
      id: s(r.id),
      name: s(r.name),
      price: n(r.price),
      ...(sOpt(r.colour) ? { colour: sOpt(r.colour) } : {}),
      ...(sOpt(r.gsm) ? { gsm: sOpt(r.gsm) } : {}),
      ...(sOpt(r.width) ? { width: sOpt(r.width) } : {}),
      ...(sOpt(r.image) ? { image: sOpt(r.image) } : {}),
    })
    fabsByInward.set(inwId, list)
  }

  const piecesByInward = new Map<string, Piece[]>()
  for (const r of pieceRows) {
    const inwId = s(r.inward_id)
    const list = piecesByInward.get(inwId) ?? []
    list.push({
      id: s(r.id),
      ...(sOpt(r.code) ? { code: sOpt(r.code) } : {}),
      sno: n(r.sno, 1),
      fabricId: s(r.fabric_id),
      type: (r.type === 'Lump' ? 'Lump' : 'Roll'),
      qty: n(r.qty),
      ...(r.unit === 'kg' || r.unit === 'm' ? { unit: r.unit } : {}),
      usedQty: n(r.used_qty),
      rate: n(r.rate),
      ...(sOpt(r.colour) ? { colour: sOpt(r.colour) } : {}),
      ...(sOpt(r.parcel_no) ? { parcelNo: sOpt(r.parcel_no) } : {}),
      ...(nOpt(r.lay_qty) != null ? { layQty: nOpt(r.lay_qty) } : {}),
      ...(nOpt(r.alt_qty) != null ? { altQty: nOpt(r.alt_qty) } : {}),
      ...(r.alt_measure === 'kg' || r.alt_measure === 'm' ? { altMeasure: r.alt_measure } : {}),
      ...(sOpt(r.remarks) ? { remarks: sOpt(r.remarks) } : {}),
      ...(sOpt(r.used_in) ? { usedIn: sOpt(r.used_in) } : {}),
      ...(r.source ? { source: r.source as Piece['source'] } : {}),
    })
    piecesByInward.set(inwId, list)
  }

  const inwards: Inward[] = inwardRows
    .map((r) => {
      const id = s(r.id)
      const pieces = (piecesByInward.get(id) ?? []).sort((a, b) => a.sno - b.sno)
      return {
        id,
        no: s(r.no),
        kind: r.kind === 'balanceReturn' ? 'balanceReturn' : 'inward',
        ...(sOpt(r.production_id) ? { productionId: sOpt(r.production_id) } : {}),
        ...(sOpt(r.cutting_entry_id) ? { cuttingEntryId: sOpt(r.cutting_entry_id) } : {}),
        grd: s(r.grd),
        date: s(r.date),
        supplier: s(r.supplier),
        ...(sOpt(r.supplier_location) ? { supplierLocation: sOpt(r.supplier_location) } : {}),
        ...(sOpt(r.transport) ? { transport: sOpt(r.transport) } : {}),
        ...(nOpt(r.transport_freight) != null ? { transportFreight: nOpt(r.transport_freight) } : {}),
        ...(typeof r.transport_freight_paid === 'boolean' ? { transportFreightPaid: r.transport_freight_paid } : {}),
        ...(sOpt(r.lr_no) ? { lrNo: sOpt(r.lr_no) } : {}),
        ...(nOpt(r.lot) != null ? { lot: nOpt(r.lot) } : {}),
        billNo: s(r.bill_no),
        billDate: s(r.bill_date),
        billAmount: n(r.bill_amount),
        billUnit: r.bill_unit === 'm' ? 'm' : 'kg',
        billQty: n(r.bill_qty),
        fabrics: fabsByInward.get(id) ?? [],
        pieces,
        createdAt: s(r.created_at),
        ...(sOpt(r.legacy_fabric) ? { fabric: sOpt(r.legacy_fabric) } : {}),
        ...(r.legacy_measure === 'kg' || r.legacy_measure === 'm' ? { measure: r.legacy_measure } : {}),
        ...(nOpt(r.legacy_rate) != null ? { rate: nOpt(r.legacy_rate) } : {}),
        ...(sOpt(r.legacy_location) ? { location: sOpt(r.legacy_location) } : {}),
        ...(sOpt(r.legacy_booking_date) ? { bookingDate: sOpt(r.legacy_booking_date) } : {}),
        ...(sOpt(r.legacy_bags) ? { bags: sOpt(r.legacy_bags) } : {}),
      } as Inward
    })
    .sort((a, b) => b.grd.localeCompare(a.grd) || b.createdAt.localeCompare(a.createdAt))

  const styles: StyleMaster[] = styleRows.map((r) => ({
    id: s(r.id),
    styleName: s(r.style_name),
    styleNo: s(r.style_no),
    styleNoRevised: s(r.style_no_revised),
    product: s(r.product),
    sleeves: s(r.sleeves),
    fabric: s(r.fabric),
    ...(sOpt(r.colour) ? { colour: sOpt(r.colour) } : {}),
    ...(sOpt(r.gsm) ? { gsm: sOpt(r.gsm) } : {}),
    ...(sOpt(r.width) ? { width: sOpt(r.width) } : {}),
    pattern: s(r.pattern),
    status: s(r.status, 'Regular'),
    ...(sOpt(r.box_mode) ? { boxMode: sOpt(r.box_mode) } : {}),
    hiddenFields: (r.hidden_fields as string[]) ?? [],
    customFields: (r.custom_fields as StyleMaster['customFields']) ?? [],
    ...(nOpt(r.fabric_per_piece) != null ? { fabricPerPiece: nOpt(r.fabric_per_piece) } : {}),
    ...(r.fabric_per_piece_unit === 'kg' || r.fabric_per_piece_unit === 'm'
      ? { fabricPerPieceUnit: r.fabric_per_piece_unit }
      : {}),
    ...(r.default_method === 'inHouse' || r.default_method === 'outside' ? { defaultMethod: r.default_method } : {}),
    ...(nOpt(r.in_house_per_piece) != null ? { inHousePerPiece: nOpt(r.in_house_per_piece) } : {}),
    ...(nOpt(r.outside_per_piece) != null ? { outsidePerPiece: nOpt(r.outside_per_piece) } : {}),
    sizeGroups: (r.size_groups as StyleMaster['sizeGroups']) ?? [],
    applicableUnits: (r.applicable_units as StyleMaster['applicableUnits']) ?? [],
    bom: (r.bom as BomRow[]) ?? [],
    charges: (r.charges as Charges) ?? emptyCharges(),
    processCharges: (r.process_charges as ProcessChargeConfig[]) ?? [],
    createdAt: s(r.created_at),
  }))

  const materials: RawMaterialItem[] = rawMatRows.map((r) => ({
    id: s(r.id),
    name: s(r.name),
    unit: s(r.unit, 'pcs'),
    rate: n(r.rate),
    ...(nOpt(r.stock_qty) != null ? { stockQty: nOpt(r.stock_qty) } : {}),
  }))

  const vendorRates: VendorRate[] = vendorRateRows.map((r) => ({
    id: s(r.id),
    vendor: s(r.vendor),
    chargeKey: s(r.charge_key),
    ...(sOpt(r.label) ? { label: sOpt(r.label) } : {}),
    rate: n(r.rate),
    basis: s(r.basis, 'per_piece') as VendorRate['basis'],
    ...(sOpt(r.style) ? { style: sOpt(r.style) } : {}),
    ...(sOpt(r.product) ? { product: sOpt(r.product) } : {}),
    ...(sOpt(r.updated_at) ? { updatedAt: sOpt(r.updated_at) } : {}),
  }))

  const colourImages: Record<string, string> = {}
  for (const r of colourImgRows) {
    colourImages[s(r.colour_key)] = s(r.image_url)
  }

  const defaultMasters = buildInitialMasters()
  const productConfig: ProductMasterConfig = productCfgRows[0]
    ? {
        styleFields: (productCfgRows[0].style_fields as string[]) ?? defaultMasters.productConfig.styleFields,
        categories: (productCfgRows[0].categories as ProductMasterConfig['categories']) ?? defaultMasters.productConfig.categories,
        sizes: (productCfgRows[0].sizes as string[]) ?? defaultMasters.productConfig.sizes,
      }
    : defaultMasters.productConfig

  const suppliers: SupplierMaster[] = supplierRows.map((r) => ({
    id: s(r.id),
    name: s(r.name),
    mobile: s(r.mobile),
    category: s(r.category),
    address: s(r.address),
    city: s(r.city),
    pinNo: s(r.pin_no),
    state: s(r.state),
    gstNo: s(r.gst_no),
    ...(sOpt(r.gst_state_code) ? { gstStateCode: sOpt(r.gst_state_code) } : {}),
    transportName: s(r.transport_name),
    crossingTransport: s(r.crossing_transport),
    ...(Array.isArray(r.transports) && r.transports.length > 0
      ? { transports: r.transports.map((x) => s(x)).filter(Boolean) }
      : {}),
  }))

  const customers: CustomerMaster[] = customerRows.map((r) => ({
    id: s(r.id),
    name: s(r.name),
    mobile: s(r.mobile),
    address: s(r.address),
    city: s(r.city),
    gstNo: s(r.gst_no),
    state: s(r.state),
    transport: s(r.transport),
    crossingTransport: s(r.crossing_transport),
  }))

  const jobUnits: JobUnitMaster[] = jobUnitRows.map((r) => ({
    id: s(r.id),
    code: s(r.code),
    unitName: s(r.unit_name),
    workerName: s(r.worker_name),
    mobile: s(r.mobile),
    address: s(r.address),
    city: s(r.city),
    gstNo: s(r.gst_no),
    workTypes: (r.work_types as string[]) ?? [],
  }))

  const transports: TransportMaster[] = transportRows.map((r) => ({
    id: s(r.id),
    name: s(r.name),
    code: s(r.code),
    address: s(r.address),
    city: s(r.city),
    gstNo: s(r.gst_no),
    ...(sOpt(r.gst_state_code) ? { gstStateCode: sOpt(r.gst_state_code) } : {}),
    transportType: s(r.transport_type),
    contactPerson: s(r.contact_person),
    mobile: s(r.mobile),
    bookingLocation: s(r.booking_location),
    deliveryLocation: s(r.delivery_location),
    crossingDelivery: s(r.crossing_delivery),
    chargePerKg: s(r.charge_per_kg),
    fixedParcelRate: s(r.fixed_parcel_rate),
  }))

  const fabrics: FabricMaster[] = fabricMasterRows.map((r) => ({
    id: s(r.id),
    name: s(r.name),
    fabricType: s(r.fabric_type),
    category: s(r.category),
    description: s(r.description),
    supplierName: s(r.supplier_name),
    purchaseUnit: s(r.purchase_unit, 'kgs'),
    purchaseRate: n(r.purchase_rate),
    gsm: s(r.gsm),
    width: s(r.width),
    composition: s(r.composition),
    fabricMode: s(r.fabric_mode),
    ...(sOpt(r.image) ? { image: sOpt(r.image) } : {}),
  }))

  const boms: BomTemplate[] = bomTemplateRows.map((r) => ({
    id: s(r.id),
    name: s(r.name),
    styleName: s(r.style_name),
    styleNo: s(r.style_no),
    brand: s(r.brand),
    productCategory: s(r.product_category),
    productType: s(r.product_type),
    fabricType: s(r.fabric_type),
    fabricRate: n(r.fabric_rate),
    materials: (r.materials as BomTemplate['materials']) ?? [],
    jobWorkCharges: (r.job_work_charges as BomTemplate['jobWorkCharges']) ?? [],
    additionalCharges: (r.additional_charges as BomTemplate['additionalCharges']) ?? [],
    sizePrices: (r.size_prices as BomTemplate['sizePrices']) ?? [],
  }))

  const cutsByProd = new Map<string, { sort: number; entry: CuttingEntry }[]>()
  for (const r of cuttingEntryRows) {
    const pid = s(r.production_id)
    const list = cutsByProd.get(pid) ?? []
    list.push({
      sort: n(r.sort_order),
      entry: {
        id: s(r.id),
        name: s(r.name),
        createdAt: s(r.created_at),
        measure: (r.measure === 'm' ? 'm' : 'kg') as Production['measure'],
        ...(r.production_type === 'woven' || r.production_type === 'knitted'
          ? { productionType: r.production_type }
          : {}),
        manufacturingMethod: r.manufacturing_method === 'outside' ? 'outside' : 'inHouse',
        takes: (r.takes as CuttingEntry['takes']) ?? [],
        style: (r.style as CuttingEntry['style']) ?? {
          styleName: '',
          styleId: '',
          product: '',
          gender: '',
          model: '',
          boxMode: '',
          status: '',
          sleeves: '',
          fabric: '',
        },
        ...(sOpt(r.product_category) ? { productCategory: sOpt(r.product_category) } : {}),
        ...(sOpt(r.product_type) ? { productType: sOpt(r.product_type) } : {}),
        colours: (r.colours as string[]) ?? [],
        sizePlan: (r.size_plan as CuttingEntry['sizePlan']) ?? [],
        layMarkingGrid: (r.lay_marking_grid as CuttingEntry['layMarkingGrid']) ?? [],
        colourLayAvgs: (r.colour_lay_avgs as Record<string, string>) ?? {},
        ...(sOpt(r.assigned_master) ? { assignedMaster: sOpt(r.assigned_master) } : {}),
        assignmentHistory: (r.assignment_history as CuttingEntry['assignmentHistory']) ?? [],
        ...(sOpt(r.owner_instructions) ? { ownerInstructions: sOpt(r.owner_instructions) } : {}),
        ...(sOpt(r.cutting_notes) ? { cuttingNotes: sOpt(r.cutting_notes) } : {}),
        ...(sOpt(r.status) ? { status: sOpt(r.status) as CuttingEntry['status'] } : {}),
        applicableUnits: (r.applicable_units as CuttingEntry['applicableUnits']) ?? [],
        ...(r.is_end_bits_task ? { isEndBitsTask: true } : {}),
        ...(r.end_bits_source ? { endBitsSource: r.end_bits_source as CuttingEntry['endBitsSource'] } : {}),
        departmentAssignments: (r.department_assignments as CuttingEntry['departmentAssignments']) ?? [],
        conditionalRoutes: (r.conditional_routes as CuttingEntry['conditionalRoutes']) ?? [],
        bom: (r.bom as BomRow[]) ?? [],
        charges: (r.charges as Charges) ?? emptyCharges(),
        processCharges: (r.process_charges as ProcessChargeConfig[]) ?? [],
        ...(r.cutting_form ? { cuttingForm: r.cutting_form as CuttingEntry['cuttingForm'] } : {}),
        ...(sOpt(r.cutting_status) ? { cuttingStatus: sOpt(r.cutting_status) as CuttingEntry['cuttingStatus'] } : {}),
        ...(sOpt(r.cutting_submitted_at) ? { cuttingSubmittedAt: sOpt(r.cutting_submitted_at) } : {}),
        ...(sOpt(r.cutting_confirmed_at) ? { cuttingConfirmedAt: sOpt(r.cutting_confirmed_at) } : {}),
        balanceReturns: (r.balance_returns as CuttingEntry['balanceReturns']) ?? [],
      },
    })
    cutsByProd.set(pid, list)
  }

  const productions: Production[] = productionRows
    .map((r) => {
      const id = s(r.id)
      const cuttingEntries = (cutsByProd.get(id) ?? [])
        .sort((a, b) => a.sort - b.sort)
        .map((x) => x.entry)
      return {
        id,
        no: s(r.no),
        miId: s(r.mi_id),
        createdAt: s(r.created_at),
        ...(r.production_type === 'woven' || r.production_type === 'knitted'
          ? { productionType: r.production_type as Production['productionType'] }
          : {}),
        ...(r.manufacturing_method === 'inHouse' || r.manufacturing_method === 'outside'
          ? { manufacturingMethod: r.manufacturing_method as Production['manufacturingMethod'] }
          : {}),
        ...(sOpt(r.colour) ? { colour: sOpt(r.colour) } : {}),
        sizeGroups: (r.size_groups as Production['sizeGroups']) ?? [],
        measure: (r.measure === 'm' ? 'm' : 'kg') as Production['measure'],
        takes: (r.takes as Production['takes']) ?? [],
        ...(r.piece_refs ? { pieceRefs: r.piece_refs as Production['pieceRefs'] } : {}),
        style: (r.style as Production['style']) ?? {
          styleName: '',
          styleId: '',
          product: '',
          gender: '',
          model: '',
          boxMode: '',
          status: '',
          sleeves: '',
          fabric: '',
        },
        bom: (r.bom as BomRow[]) ?? [],
        steps: (r.steps as Production['steps']) ?? [],
        current: (sOpt(r.current_unit) ?? null) as Production['current'],
        ...(sOpt(r.closed_at) ? { closedAt: sOpt(r.closed_at) } : {}),
        ...(r.slip ? { slip: r.slip as Production['slip'] } : {}),
        ...(nOpt(r.order_qty) != null ? { orderQty: nOpt(r.order_qty) } : {}),
        ...(nOpt(r.fabric_per_piece) != null ? { fabricPerPiece: nOpt(r.fabric_per_piece) } : {}),
        charges: (r.charges as Charges) ?? emptyCharges(),
        processCharges: (r.process_charges as ProcessChargeConfig[]) ?? [],
        balanceReturns: (r.balance_returns as Production['balanceReturns']) ?? [],
        ...(cuttingEntries.length > 0 ? { cuttingEntries } : {}),
        ...(nOpt(r.notes_format_version) === 2 ? { notesFormatVersion: 2 as const } : {}),
        ...(Array.isArray(r.cuttings) && r.cuttings.length > 0 ? { cuttings: r.cuttings as Production['cuttings'] } : {}),
        ...(Array.isArray(r.issues) && r.issues.length > 0 ? { issues: r.issues as Production['issues'] } : {}),
      }
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const people: Person[] = peopleRows.map((r) => ({
    id: s(r.id),
    name: s(r.name),
    type: r.type === 'outside' ? 'outside' : 'inhouse',
    sections: (r.sections as Person['sections']) ?? [],
    ...(sOpt(r.phone) ? { phone: sOpt(r.phone) } : {}),
    active: r.active !== false,
  }))

  const purchaseOrders: PurchaseOrder[] = purchaseOrderRows
    .map((r) => ({
      id: s(r.id),
      poNo: s(r.po_no),
      poDate: s(r.po_date),
      ...(sOpt(r.expected_date) ? { expectedDate: sOpt(r.expected_date) } : {}),
      ...(sOpt(r.supplier_id) ? { supplierId: sOpt(r.supplier_id) } : {}),
      supplierName: s(r.supplier_name),
      ...(sOpt(r.supplier_location) ? { supplierLocation: sOpt(r.supplier_location) } : {}),
      ...(sOpt(r.gst_state_code) ? { gstStateCode: sOpt(r.gst_state_code) } : {}),
      ...(sOpt(r.transport_id) ? { transportId: sOpt(r.transport_id) } : {}),
      ...(sOpt(r.transport_name) ? { transportName: sOpt(r.transport_name) } : {}),
      status: (s(r.status, 'Draft') as PurchaseOrder['status']),
      ...(sOpt(r.notes) ? { notes: sOpt(r.notes) } : {}),
      ...(sOpt(r.linked_inward_id) ? { linkedInwardId: sOpt(r.linked_inward_id) } : {}),
      ...(sOpt(r.linked_inward_no) ? { linkedInwardNo: sOpt(r.linked_inward_no) } : {}),
      items: (r.items as PurchaseOrder['items']) ?? [],
      createdAt: s(r.created_at),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const settings = appSettingsRows[0]
  const customSections: SectionId[] = Array.isArray(settings?.custom_sections)
    ? (settings.custom_sections as SectionId[])
    : []
  const sectionLabels: Record<string, string> =
    settings?.section_labels && typeof settings.section_labels === 'object'
      ? (settings.section_labels as Record<string, string>)
      : {}
  const hiddenSections: SectionId[] = Array.isArray(settings?.hidden_sections)
    ? (settings.hidden_sections as SectionId[])
    : []

  const counter = countersRows[0]
  return {
    inwards,
    productions,
    styles,
    materials,
    vendorRates,
    colourImages,
    people,
    customSections,
    sectionLabels,
    hiddenSections,
    masters: {
      productConfig,
      suppliers,
      customers,
      jobUnits,
      transports,
      fabrics,
      boms: boms.length > 0 ? boms : defaultMasters.boms,
      purchaseOrders,
    },
    nextInward: counter ? n(counter.next_inward, 1522) : 1522,
    nextProduction: counter ? n(counter.next_production, 1) : 1,
    nextIssue: counter ? n(counter.next_issue, 100) : 100,
    nextPo: counter ? n(counter.next_po, 1) : 1,
    version: counter ? n(counter.version, 7) : 7,
  }
}

/**
 * Persists the entire DB object to the 20 normalized Supabase tables in FK dependency order.
 */
export async function saveDbToSupabase(db: DB): Promise<void> {
  if (!supabase) return
  const m = db.masters ?? buildInitialMasters()

  // 1. Counters
  await upsertRows('app_counters', [
    {
      id: 1,
      next_inward: db.nextInward,
      next_production: db.nextProduction,
      next_issue: db.nextIssue,
      next_po: db.nextPo ?? 1,
      version: db.version ?? 7,
    },
  ])

  // 2. Inwards -> Inward Fabrics -> Pieces
  const inwardRows: Row[] = db.inwards.map((i) => ({
    id: i.id,
    no: i.no,
    kind: i.kind ?? 'inward',
    production_id: i.productionId ?? null,
    cutting_entry_id: i.cuttingEntryId ?? null,
    grd: i.grd,
    date: i.date,
    supplier: i.supplier,
    supplier_location: i.supplierLocation ?? null,
    transport: i.transport ?? null,
    transport_freight: i.transportFreight ?? null,
    transport_freight_paid: Boolean(i.transportFreightPaid),
    lr_no: i.lrNo ?? null,
    lot: i.lot ?? null,
    bill_no: i.billNo ?? '',
    bill_date: i.billDate ?? '',
    bill_amount: i.billAmount ?? 0,
    bill_unit: i.billUnit ?? 'kg',
    bill_qty: i.billQty ?? 0,
    legacy_fabric: i.fabric ?? null,
    legacy_measure: i.measure ?? null,
    legacy_rate: i.rate ?? null,
    legacy_location: i.location ?? null,
    legacy_booking_date: i.bookingDate ?? null,
    legacy_bags: i.bags ?? null,
    created_at: i.createdAt,
  }))
  const inwardFabRows: Row[] = db.inwards.flatMap((i) =>
    (i.fabrics ?? []).map((f) => ({
      id: f.id,
      inward_id: i.id,
      name: f.name,
      price: f.price ?? 0,
      colour: f.colour ?? null,
      gsm: f.gsm ?? null,
      width: f.width ?? null,
      image: f.image ?? null,
    })),
  )
  const pieceRows: Row[] = db.inwards.flatMap((i) =>
    (i.pieces ?? []).map((pc) => ({
      id: pc.id,
      inward_id: i.id,
      fabric_id: pc.fabricId,
      code: pc.code ?? null,
      sno: pc.sno,
      type: pc.type,
      qty: pc.qty ?? 0,
      unit: pc.unit ?? null,
      used_qty: pc.usedQty ?? 0,
      rate: pc.rate ?? 0,
      colour: pc.colour ?? null,
      parcel_no: pc.parcelNo ?? null,
      lay_qty: pc.layQty ?? null,
      alt_qty: pc.altQty ?? null,
      alt_measure: pc.altMeasure ?? null,
      remarks: pc.remarks ?? null,
      used_in: pc.usedIn ?? null,
      source: pc.source ?? null,
    })),
  )
  await upsertRows('inwards', inwardRows)
  await upsertRows('inward_fabrics', inwardFabRows)
  await upsertRows('pieces', pieceRows)
  await pruneMissing('pieces', new Set(pieceRows.map((r) => String(r.id))))
  await pruneMissing('inward_fabrics', new Set(inwardFabRows.map((r) => String(r.id))))
  await pruneMissing('inwards', new Set(inwardRows.map((r) => String(r.id))))

  // 3. Productions -> Cutting Entries
  const prodRows: Row[] = db.productions.map((p) => ({
    id: p.id,
    no: p.no,
    mi_id: p.miId,
    created_at: p.createdAt,
    production_type: p.productionType ?? null,
    manufacturing_method: p.manufacturingMethod ?? null,
    colour: p.colour ?? null,
    size_groups: p.sizeGroups ?? [],
    measure: p.measure ?? 'kg',
    takes: p.takes ?? [],
    piece_refs: p.pieceRefs ?? null,
    style: p.style,
    bom: p.bom ?? [],
    steps: p.steps ?? [],
    current_unit: p.current ?? null,
    closed_at: p.closedAt ?? null,
    slip: p.slip ?? null,
    order_qty: p.orderQty ?? null,
    fabric_per_piece: p.fabricPerPiece ?? null,
    charges: p.charges ?? emptyCharges(),
    process_charges: p.processCharges ?? [],
    balance_returns: p.balanceReturns ?? [],
    notes_format_version: p.notesFormatVersion ?? null,
    cuttings: p.cuttings ?? [],
    issues: p.issues ?? [],
  }))
  const cutRows: Row[] = db.productions.flatMap((p) =>
    (p.cuttingEntries ?? []).map((ce, idx) => ({
      id: ce.id,
      production_id: p.id,
      sort_order: idx,
      name: ce.name,
      created_at: ce.createdAt,
      measure: ce.measure,
      production_type: ce.productionType ?? null,
      manufacturing_method: ce.manufacturingMethod ?? 'inHouse',
      takes: ce.takes ?? [],
      style: ce.style,
      product_category: ce.productCategory ?? null,
      product_type: ce.productType ?? null,
      colours: ce.colours ?? [],
      size_plan: ce.sizePlan ?? [],
      lay_marking_grid: ce.layMarkingGrid ?? [],
      colour_lay_avgs: ce.colourLayAvgs ?? {},
      assigned_master: ce.assignedMaster ?? null,
      assignment_history: ce.assignmentHistory ?? [],
      owner_instructions: ce.ownerInstructions ?? null,
      cutting_notes: ce.cuttingNotes ?? null,
      status: ce.status ?? null,
      applicable_units: ce.applicableUnits ?? [],
      is_end_bits_task: Boolean(ce.isEndBitsTask),
      end_bits_source: ce.endBitsSource ?? null,
      department_assignments: ce.departmentAssignments ?? [],
      conditional_routes: ce.conditionalRoutes ?? [],
      bom: ce.bom ?? [],
      charges: ce.charges ?? emptyCharges(),
      process_charges: ce.processCharges ?? [],
      cutting_form: ce.cuttingForm ?? null,
      cutting_status: ce.cuttingStatus ?? null,
      cutting_submitted_at: ce.cuttingSubmittedAt ?? null,
      cutting_confirmed_at: ce.cuttingConfirmedAt ?? null,
      balance_returns: ce.balanceReturns ?? [],
    })),
  )
  await upsertRows('productions', prodRows)
  await upsertRows('cutting_entries', cutRows)
  await pruneMissing('cutting_entries', new Set(cutRows.map((r) => String(r.id))))
  await pruneMissing('productions', new Set(prodRows.map((r) => String(r.id))))

  // 4. Styles, Materials, Vendor Rates, Colour Images
  const styleRows: Row[] = (db.styles ?? []).map((st) => ({
    id: st.id,
    style_name: st.styleName,
    style_no: st.styleNo,
    style_no_revised: st.styleNoRevised,
    product: st.product,
    sleeves: st.sleeves,
    fabric: st.fabric,
    colour: st.colour ?? null,
    gsm: st.gsm ?? null,
    width: st.width ?? null,
    pattern: st.pattern,
    status: st.status,
    box_mode: st.boxMode ?? null,
    hidden_fields: st.hiddenFields ?? [],
    custom_fields: st.customFields ?? [],
    fabric_per_piece: st.fabricPerPiece ?? null,
    fabric_per_piece_unit: st.fabricPerPieceUnit ?? null,
    default_method: st.defaultMethod ?? null,
    in_house_per_piece: st.inHousePerPiece ?? null,
    outside_per_piece: st.outsidePerPiece ?? null,
    size_groups: st.sizeGroups ?? [],
    applicable_units: st.applicableUnits ?? [],
    bom: st.bom ?? [],
    charges: st.charges ?? emptyCharges(),
    process_charges: st.processCharges ?? [],
    created_at: st.createdAt,
  }))
  const rawMatRows: Row[] = (db.materials ?? []).map((rm) => ({
    id: rm.id,
    name: rm.name,
    unit: rm.unit,
    rate: rm.rate,
    stock_qty: rm.stockQty ?? null,
  }))
  const vrRows: Row[] = (db.vendorRates ?? []).map((vr) => ({
    id: vr.id,
    vendor: vr.vendor,
    charge_key: vr.chargeKey,
    label: vr.label ?? null,
    rate: vr.rate,
    basis: vr.basis,
    style: vr.style ?? null,
    product: vr.product ?? null,
  }))
  const imgRows: Row[] = Object.entries(db.colourImages ?? {}).map(([colour_key, image_url]) => ({
    colour_key,
    image_url,
  }))

  await upsertRows('styles', styleRows)
  await pruneMissing('styles', new Set(styleRows.map((r) => String(r.id))))
  await upsertRows('raw_materials', rawMatRows)
  await pruneMissing('raw_materials', new Set(rawMatRows.map((r) => String(r.id))))
  await upsertRows('vendor_rates', vrRows)
  await pruneMissing('vendor_rates', new Set(vrRows.map((r) => String(r.id))))
  await upsertRows('colour_images', imgRows, 'colour_key')
  await pruneMissing('colour_images', new Set(imgRows.map((r) => String(r.colour_key))), 'colour_key')

  // 5. Masters
  await upsertRows('product_config', [
    {
      id: 1,
      style_fields: m.productConfig.styleFields,
      categories: m.productConfig.categories,
      sizes: m.productConfig.sizes,
    },
  ])
  const supRows: Row[] = m.suppliers.map((x) => ({
    id: x.id,
    name: x.name,
    mobile: x.mobile,
    category: x.category,
    address: x.address,
    city: x.city,
    pin_no: x.pinNo,
    state: x.state,
    gst_no: x.gstNo,
    gst_state_code: x.gstStateCode ?? '',
    transport_name: x.transportName,
    crossing_transport: x.crossingTransport,
    transports: x.transports ?? [],
  }))
  const custRows: Row[] = m.customers.map((x) => ({
    id: x.id,
    name: x.name,
    mobile: x.mobile,
    address: x.address,
    city: x.city,
    gst_no: x.gstNo,
    state: x.state,
    transport: x.transport,
    crossing_transport: x.crossingTransport,
  }))
  const jwRows: Row[] = m.jobUnits.map((x) => ({
    id: x.id,
    code: x.code,
    unit_name: x.unitName,
    worker_name: x.workerName,
    mobile: x.mobile,
    address: x.address,
    city: x.city,
    gst_no: x.gstNo,
    work_types: x.workTypes,
  }))
  const trRows: Row[] = m.transports.map((x) => ({
    id: x.id,
    name: x.name,
    code: x.code,
    address: x.address,
    city: x.city,
    gst_no: x.gstNo,
    gst_state_code: x.gstStateCode ?? '',
    transport_type: x.transportType,
    contact_person: x.contactPerson,
    mobile: x.mobile,
    booking_location: x.bookingLocation,
    delivery_location: x.deliveryLocation,
    crossing_delivery: x.crossingDelivery,
    charge_per_kg: x.chargePerKg,
    fixed_parcel_rate: x.fixedParcelRate,
  }))
  const fmRows: Row[] = m.fabrics.map((x) => ({
    id: x.id,
    name: x.name,
    fabric_type: x.fabricType,
    category: x.category,
    description: x.description,
    supplier_name: x.supplierName,
    purchase_unit: x.purchaseUnit,
    purchase_rate: x.purchaseRate,
    gsm: x.gsm,
    width: x.width,
    composition: x.composition,
    fabric_mode: x.fabricMode,
    image: x.image ?? null,
  }))
  const bomRows: Row[] = m.boms.map((x) => ({
    id: x.id,
    name: x.name,
    style_name: x.styleName,
    style_no: x.styleNo,
    brand: x.brand,
    product_category: x.productCategory,
    product_type: x.productType,
    fabric_type: x.fabricType,
    fabric_rate: x.fabricRate,
    materials: x.materials,
    job_work_charges: x.jobWorkCharges,
    additional_charges: x.additionalCharges,
    size_prices: x.sizePrices,
  }))

  await upsertRows('suppliers', supRows)
  await pruneMissing('suppliers', new Set(supRows.map((r) => String(r.id))))
  await upsertRows('customers', custRows)
  await pruneMissing('customers', new Set(custRows.map((r) => String(r.id))))
  await upsertRows('job_units', jwRows)
  await pruneMissing('job_units', new Set(jwRows.map((r) => String(r.id))))
  await upsertRows('transports', trRows)
  await pruneMissing('transports', new Set(trRows.map((r) => String(r.id))))
  await upsertRows('fabric_masters', fmRows)
  await pruneMissing('fabric_masters', new Set(fmRows.map((r) => String(r.id))))
  await upsertRows('bom_templates', bomRows)
  await pruneMissing('bom_templates', new Set(bomRows.map((r) => String(r.id))))

  // 6. People
  const peopleSaveRows: Row[] = (db.people ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    type: p.type,
    sections: p.sections,
    phone: p.phone ?? null,
    active: p.active,
  }))
  await upsertRows('people', peopleSaveRows)
  await pruneMissing('people', new Set(peopleSaveRows.map((r) => String(r.id))))

  // 7. Purchase Orders
  const poRows: Row[] = (m.purchaseOrders ?? []).map((po) => ({
    id: po.id,
    po_no: po.poNo,
    po_date: po.poDate,
    expected_date: po.expectedDate ?? null,
    supplier_id: po.supplierId ?? null,
    supplier_name: po.supplierName,
    supplier_location: po.supplierLocation ?? null,
    gst_state_code: po.gstStateCode ?? '',
    transport_id: po.transportId ?? null,
    transport_name: po.transportName ?? null,
    status: po.status,
    notes: po.notes ?? null,
    linked_inward_id: po.linkedInwardId ?? null,
    linked_inward_no: po.linkedInwardNo ?? null,
    items: po.items ?? [],
    created_at: po.createdAt,
  }))
  await upsertRows('purchase_orders', poRows)
  await pruneMissing('purchase_orders', new Set(poRows.map((r) => String(r.id))))

  // 8. App Settings (dynamic custom sections, labels, hidden sections)
  await upsertRows('app_settings', [
    {
      id: 1,
      custom_sections: db.customSections ?? [],
      section_labels: db.sectionLabels ?? {},
      hidden_sections: db.hiddenSections ?? [],
    },
  ])
}
