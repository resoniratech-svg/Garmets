import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isSupabaseConfigured } from '../lib/supabase'
import { loadDbFromSupabase, saveDbToSupabase } from './supabaseSync'
import * as api from './api'
import * as flow from './flowApi'
import { emptyCharges, setSectionLabelOverrides, USERS } from './constants'
import { buildDemo, buildFullAvailableDemo, buildPermanentFourColourInward, DEFAULT_CLOTH_SWATCHES, PERMANENT_4COL_INWARD_ID, seedVendorRates } from './demo'
import { ensureMasters } from './mastersSeed'
import { summarizeColourCuttings } from './derived'
import { round2 } from './format'
import { clearAllDrafts, clearDraft } from './drafts'
import type {
  BomRow,
  BomTemplate,
  Charges,
  ConditionalRoute,
  CustomerMaster,
  CuttingMasterStatus,
  DB,
  DepartmentAssignment,
  DepartmentStatus,
  FabricMaster,
  Inward,
  JobUnitMaster,
  PackedCell,
  Person,
  PieceType,
  ProcessChargeConfig,
  ProductMasterConfig,
  Production,
  PurchaseOrder,
  RawMaterialItem,
  SlipSettings,
  StyleMaster,
  SupplierMaster,
  TransportMaster,
  UnitId,
  User,
  VendorRate,
  WorkForm,
} from './types'

import { DB_KEY, DRAFT_PREFIX, migrateStorageKeys, USER_KEY } from './storageMigration'

const VENDOR_RATE_SEED_KEY = 'garments_vendor_rates_seeded_v1'
const PERM_4COL_SEED_KEY = 'garments_perm_4col_seeded_v1'
const CLEAR_DEMO_STYLES_KEY = 'garments_clear_demo_styles_v1'
const FIX_COLOUR_WASTAGE_KEY = 'garments_fix_colour_wastage_v1'
const SWATCH_SEED_KEY = 'garments_cloth_swatches_v1'

// Move data saved under the old storage keys before anything reads storage.
if (typeof localStorage !== 'undefined') migrateStorageKeys()

const stamp = (p: Production, steps = p.steps) =>
  steps
    .filter((s) => s.sentAt)
    .sort((a, b) => a.sentAt!.localeCompare(b.sentAt!))
    .forEach((s, i) => (s.issueNo = `${p.miId}/${i + 1}`))

/** Upgrades data saved by older versions of the app. */
export function migrate(db: DB): DB {
  if ((db.version ?? 0) < 3) migrateIssues(db)
  if ((db.version ?? 0) < 4) {
    db.styles ??= []
    db.version = 4
  }
  if ((db.version ?? 0) < 5) {
    migrateControls(db)
  }
  if ((db.version ?? 0) < 6) {
    migrateV6(db)
  }
  if ((db.version ?? 0) < 7) {
    migrateV7(db)
  }
  db.vendorRates ??= []
  db.colourImages ??= {}
  db.customSections ??= []
  db.sectionLabels ??= {}
  db.hiddenSections ??= []
  setSectionLabelOverrides(db.sectionLabels)
  if (!db.masters) {
    db.masters = ensureMasters(db.masters)
  } else {
    db.masters = ensureMasters(db.masters)
  }
  return db
}

/** v7: People. Seeded from the job-worker names used on old stages (outside persons, with the sections they worked in). Old productions stay as they are ("old format", read-only). */
function migrateV7(db: DB) {
  if (!db.people) {
    const map = new Map<string, Person>()
    for (const p of db.productions) {
      for (const s of p.steps ?? []) {
        const name = s.doneBy === 'jobWorker' ? s.jobWorker?.trim() : ''
        if (!name) continue
        const key = name.toLowerCase()
        const person = map.get(key) ?? { id: api.uid(), name, type: 'outside' as const, sections: [], active: true }
        if (!person.sections.includes(s.unit)) person.sections.push(s.unit)
        map.set(key, person)
      }
    }
    db.people = [...map.values()]
  }
  for (const p of db.productions) {
    if (p.notesFormatVersion === 2) {
      p.cuttings ??= []
      p.issues ??= []
    }
  }
  db.version = 7
}

/** v5: the 5 controls. Fills the new fields with safe defaults. */
function migrateControls(db: DB) {
  for (const p of db.productions) {
    if (p.orderQty == null) {
      const first = p.steps.filter((s) => s.status === 'confirmed' && s.confirmedAt && s.form).sort((a, b) => a.confirmedAt!.localeCompare(b.confirmedAt!))[0]
      p.orderQty = first ? Math.round(Number(first.form!.prodQty) || 0) : 0
    }
    p.fabricPerPiece ??= 0
    p.charges ??= emptyCharges()
    p.balanceReturns ??= []
    for (const s of p.steps) {
      s.doneBy ??= 'own'
      s.receipts ??= []
    }
  }
  db.version = 5
}

/** v6: multi-fabric inwards, part-used pieces, per-piece BOM & 10 charges on styles & productions. */
function migrateV6(db: DB) {
  for (const inw of db.inwards) {
    inw.grd ??= inw.date
    inw.date ??= inw.grd
    inw.supplierLocation ??= inw.location
    if (inw.lot == null && inw.bags) {
      const n = parseInt(inw.bags, 10)
      if (Number.isFinite(n) && n > 0) inw.lot = n
    }
    inw.billUnit ??= inw.measure ?? 'kg'
    inw.measure ??= inw.billUnit
    if (!inw.fabrics?.length) {
      inw.fabrics = [{ id: `${inw.id}_f1`, name: inw.fabric?.trim() || 'Fabric', price: inw.rate ?? 0 }]
    }
    const defaultFabId = inw.fabrics[0].id
    for (const pc of inw.pieces) {
      pc.fabricId ??= defaultFabId
      pc.usedQty ??= pc.usedIn ? pc.qty : 0
    }
  }

  for (const st of db.styles) {
    st.bom = (st.bom ?? []).map((b) => migrateBomRow(b))
    st.charges = migrateChargesObj(st.charges, 1)
  }

  for (const p of db.productions) {
    if (!p.takes?.length) {
      p.takes = (p.pieceRefs ?? []).flatMap((r) => {
        const inw = db.inwards.find((i) => i.id === r.inwardId)
        const pc = inw?.pieces.find((x) => x.id === r.pieceId)
        return inw && pc ? [{ pieceId: pc.id, inwardId: inw.id, qty: pc.qty, rate: pc.rate }] : []
      })
    }
    p.bom = (p.bom ?? []).map((b) => migrateBomRow(b))
    const packStep = p.steps.find((s) => s.unit === 'packing' && s.status === 'confirmed' && s.form)
    const cutStep = p.steps.find((s) => s.unit === 'cutting' && s.status === 'confirmed' && s.form)
    const refPieces = Number(packStep?.form?.prodQty ?? cutStep?.form?.prodQty ?? p.orderQty ?? 0) || 1
    p.charges = migrateChargesObj(p.charges, refPieces)
    p.balanceReturns ??= []
  }

  db.version = 6
}

function migrateBomRow(b: unknown): BomRow {
  const row = b as Record<string, unknown>
  if (typeof row.qtyPerPiece === 'number' && typeof row.rate === 'number') {
    return {
      id: String(row.id ?? api.uid()),
      item: String(row.item ?? ''),
      qtyPerPiece: row.qtyPerPiece,
      unit: String(row.unit ?? 'pcs'),
      rate: row.rate,
    }
  }
  const qty = Number(row.qty ?? 0) || 0
  const amount = Number(row.amount ?? 0) || 0
  return {
    id: String(row.id ?? api.uid()),
    item: String(row.item ?? ''),
    qtyPerPiece: qty,
    unit: String(row.unit ?? 'pcs'),
    rate: qty > 0 ? round2(amount / qty) : 0,
  }
}

function migrateChargesObj(ch: unknown, refPieces: number): Charges {
  const out = emptyCharges()
  if (!ch || typeof ch !== 'object') return out
  const rec = ch as Record<string, unknown>
  for (const key of Object.keys(out) as (keyof Charges)[]) {
    const val = rec[key]
    if (typeof val === 'number') {
      out[key] = Number.isFinite(val) ? val : 0
    } else if (val && typeof val === 'object') {
      const legacy = val as { mode?: string; amount?: number }
      const amt = Number(legacy.amount ?? 0) || 0
      out[key] = legacy.mode === 'total' ? (refPieces > 0 ? round2(amt / refPieces) : 0) : amt
    }
  }
  return out
}

function migrateIssues(db: DB) {
  // MI IDs start at MI210 (demo productions are MI207–MI209)
  const DEMO: Record<string, string> = { 'P-0009': 'MI207', 'P-0010': 'MI208', 'P-0011': 'MI209' }
  let next = 210
  for (const p of [...db.productions].sort((a, b) => a.no.localeCompare(b.no))) {
    p.miId = DEMO[p.no] ?? `MI${next++}`
    stamp(p)
  }
  db.nextIssue = next
  db.version = 3
}

function loadDb(): DB {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DB
      const prevVersion = parsed.version ?? 0
      const hadMasters = Boolean(parsed.masters)
      const upgraded = migrate(parsed)
      let changed = upgraded.version !== prevVersion || !hadMasters
      if (!localStorage.getItem(VENDOR_RATE_SEED_KEY)) {
        if ((upgraded.vendorRates?.length ?? 0) === 0) {
          upgraded.vendorRates = seedVendorRates(new Date().toISOString().slice(0, 16))
          changed = true
        }
        localStorage.setItem(VENDOR_RATE_SEED_KEY, '1')
      }
      if (!localStorage.getItem(PERM_4COL_SEED_KEY)) {
        if (!upgraded.inwards.some((inw) => inw.id === PERMANENT_4COL_INWARD_ID)) {
          upgraded.inwards.unshift(buildPermanentFourColourInward())
          upgraded.nextInward = Math.max(upgraded.nextInward ?? 1, 1522)
          changed = true
        }
        localStorage.setItem(PERM_4COL_SEED_KEY, '1')
      }
      if (!localStorage.getItem(CLEAR_DEMO_STYLES_KEY)) {
        if (upgraded.styles?.length) {
          upgraded.styles = []
          changed = true
        }
        localStorage.setItem(CLEAR_DEMO_STYLES_KEY, '1')
      }
      if (!localStorage.getItem(FIX_COLOUR_WASTAGE_KEY)) {
        const fixCuttingForm = (f: WorkForm | undefined): boolean => {
          if (!f?.colourCuttings?.length) return false
          const hasExplicitScrap = Number(f.scrapWastage ?? f.wastage ?? 0) > 0
          const allOldBalance = f.colourCuttings.every((c) => !c.balanceDisposition || c.balanceDisposition === 'balance')
          if (!hasExplicitScrap && allOldBalance) {
            f.colourCuttings = f.colourCuttings.map((c) => ({ ...c, balanceDisposition: 'wastage' as const }))
            const sum = summarizeColourCuttings(f.colourCuttings)
            f.reusableLeftover = String(sum.totalReusableBalance)
            f.scrapWastage = String(sum.totalScrapWastage)
            f.wastage = String(sum.totalScrapWastage)
            return true
          }
          return false
        }
        for (const pr of upgraded.productions) {
          if ((pr.balanceReturns?.length ?? 0) > 0) continue
          const cutStep = pr.steps.find((s) => s.unit === 'cutting')
          if (fixCuttingForm(cutStep?.form)) changed = true
        }
        for (const k of Object.keys(localStorage)) {
          if (!k.startsWith(DRAFT_PREFIX) || !k.endsWith(':cutting')) continue
          try {
            const draft = JSON.parse(localStorage.getItem(k) || '') as WorkForm
            if (fixCuttingForm(draft)) localStorage.setItem(k, JSON.stringify(draft))
          } catch {
            /* ignore malformed draft */
          }
        }
        localStorage.setItem(FIX_COLOUR_WASTAGE_KEY, '1')
      }
      const shortVendorMap: Record<string, string> = {
        'Ramesh Tailors': 'Ramesh',
        'Suresh Garment Works': 'Suresh',
        'Kavitha Job Works': 'Kavitha',
      }
      if (
        upgraded.vendorRates?.some(
          (vr) => vr.id.startsWith('vr_seed_') && (vr.chargeKey === 'ironing' || vr.vendor in shortVendorMap),
        )
      ) {
        upgraded.vendorRates = upgraded.vendorRates.map((vr) =>
          vr.id.startsWith('vr_seed_')
            ? {
                ...vr,
                vendor: shortVendorMap[vr.vendor] ?? vr.vendor,
                chargeKey: vr.chargeKey === 'ironing' ? 'steamIron' : vr.chargeKey,
              }
            : vr,
        )
        changed = true
      }
      if (!localStorage.getItem(SWATCH_SEED_KEY)) {
        upgraded.colourImages = { ...DEFAULT_CLOTH_SWATCHES, ...(upgraded.colourImages ?? {}) }
        const perm = upgraded.inwards.find((inw) => inw.id === PERMANENT_4COL_INWARD_ID)
        if (perm?.fabrics?.[0] && !perm.fabrics[0].image) {
          perm.fabrics[0].image = '/swatches/biscuit.jpg'
        }
        changed = true
        localStorage.setItem(SWATCH_SEED_KEY, '1')
      }
      if (changed) {
        localStorage.setItem(DB_KEY, JSON.stringify(upgraded))
      }
      return upgraded
    }
  } catch {
    /* fall through to demo data */
  }
  const demo = buildDemo()
  localStorage.setItem(PERM_4COL_SEED_KEY, '1')
  localStorage.setItem(CLEAR_DEMO_STYLES_KEY, '1')
  localStorage.setItem(FIX_COLOUR_WASTAGE_KEY, '1')
  localStorage.setItem(DB_KEY, JSON.stringify(demo))
  return demo
}

function loadUser(): User | null {
  const id = localStorage.getItem(USER_KEY)
  return USERS.find((u) => u.id === id) ?? null
}

export type SyncStatus = 'local' | 'connecting' | 'synced' | 'syncing' | 'error'

interface DataContext {
  db: DB
  flow: FlowActions
  user: User | null
  syncStatus: SyncStatus
  syncError: string | null
  pushToSupabase: () => Promise<void>
  pullFromSupabase: () => Promise<void>
  login: (u: User) => void
  logout: () => void
  resetDemo: () => void
  clearAll: () => void
  addInward: (input: api.InwardInput) => ReturnType<typeof api.addInward>
  updateInward: (id: string, input: api.InwardInput) => ReturnType<typeof api.updateInward>
  deleteInward: (id: string) => void
  createProduction: (input: api.ProductionInput) => ReturnType<typeof api.createProduction>
  addCuttingEntry: (productionId: string, input: api.CuttingEntryInput) => ReturnType<typeof api.addCuttingEntry>
  updateCuttingEntry: (productionId: string, entryId: string, input: api.CuttingEntryInput) => ReturnType<typeof api.updateCuttingEntry>
  deleteCuttingEntry: (productionId: string, entryId: string) => void
  saveCuttingEntryBomAndCharges: (
    productionId: string,
    entryId: string,
    bom: Omit<BomRow, 'id'>[] | BomRow[],
    charges: Charges,
    processCharges?: ProcessChargeConfig[],
  ) => void
  saveCuttingEntryForm: (
    productionId: string,
    entryId: string,
    form: WorkForm,
    status?: 'pending' | 'submitted' | 'confirmed',
  ) => void
  sendToUnit: (productionId: string, unit: UnitId, send?: api.SendInput) => void
  receive: (productionId: string, unit: UnitId) => void
  submitWork: (
    productionId: string,
    unit: UnitId,
    form: WorkForm,
    packedGrid?: PackedCell[],
    cuttingFormsByEntry?: Record<string, WorkForm>,
  ) => void
  reopenSubmittedWork: (productionId: string, unit: UnitId) => void
  confirmStep: (productionId: string, pendingReason?: string) => ReturnType<typeof api.confirmStep>
  recordReceipt: (productionId: string, unit: UnitId, r: api.ReceiptInput) => ReturnType<typeof api.recordReceipt>
  returnBalance: (
    productionId: string,
    qtyOrItems: number | api.ReturnBalanceItem[],
    type?: PieceType,
    options?: { cuttingEntryId?: string },
  ) => number
  saveCharges: (productionId: string, charges: Charges) => void
  saveBomAndCharges: (productionId: string, bom: Omit<BomRow, 'id'>[] | BomRow[], charges: Charges, processCharges?: ProcessChargeConfig[]) => void
  sendBack: (productionId: string, note: string) => void
  setStages: (productionId: string, units: UnitId[]) => void
  saveSlip: (productionId: string, slip: SlipSettings) => void
  saveStyle: (input: api.StyleInput, id?: string) => StyleMaster
  deleteStyle: (id: string) => void
  saveMaterial: (input: Omit<RawMaterialItem, 'id'>, id?: string) => RawMaterialItem
  deleteMaterial: (id: string) => void
  saveVendorRate: (input: Omit<VendorRate, 'id'>, id?: string) => VendorRate
  deleteVendorRate: (id: string) => void
  saveColourImage: (colour: string, imageDataUrl: string) => void
  importStyles: (rows: api.SheetStyleInput[]) => ReturnType<typeof api.importStyles>
  saveProductConfig: (config: ProductMasterConfig) => ProductMasterConfig
  saveSupplier: (input: Omit<SupplierMaster, 'id'>, id?: string) => SupplierMaster
  deleteSupplier: (id: string) => void
  linkTransportToSupplier: (supplierName: string, transportName: string) => void
  saveCustomer: (input: Omit<CustomerMaster, 'id'>, id?: string) => CustomerMaster
  deleteCustomer: (id: string) => void
  saveJobUnit: (input: Omit<JobUnitMaster, 'id'>, id?: string) => JobUnitMaster
  deleteJobUnit: (id: string) => void
  saveTransport: (input: Omit<TransportMaster, 'id'>, id?: string) => TransportMaster
  deleteTransport: (id: string) => void
  saveFabricMaster: (input: Omit<FabricMaster, 'id'>, id?: string) => FabricMaster
  deleteFabricMaster: (id: string) => void
  saveBomTemplate: (input: Omit<BomTemplate, 'id'>, id?: string) => BomTemplate
  deleteBomTemplate: (id: string) => void
  savePurchaseOrder: (input: api.PurchaseOrderInput, id?: string) => PurchaseOrder
  deletePurchaseOrder: (id: string) => void
  markPurchaseOrderReceived: (poId: string, inwardId: string, inwardNo: string) => void
  assignCuttingMaster: (productionId: string, entryId: string, masterName: string, note?: string) => void
  saveCuttingNotes: (productionId: string, entryId: string, notes: string) => void
  setCuttingStatus: (productionId: string, entryId: string, status: CuttingMasterStatus) => void
  createEndBitsCuttingTask: (productionId: string, input: api.EndBitsCuttingInput) => ReturnType<typeof api.createEndBitsCuttingTask>
  assignDepartmentCuttings: (
    productionId: string,
    unit: UnitId,
    cuttingEntryIds: string[],
    worker: string,
    issuedQtyByEntry?: Record<string, number>,
  ) => DepartmentAssignment[]
  recordDepartmentWork: (
    productionId: string,
    unit: UnitId,
    cuttingEntryId: string,
    input: { issuedQty?: number; receivedQty: number; rejectedQty?: number; remarks?: string; status?: DepartmentStatus },
  ) => DepartmentAssignment
  addConditionalRoute: (
    productionId: string,
    input: {
      cuttingEntryId: string
      groupLabel: string
      sizes?: string[]
      qty: number
      fromUnit: UnitId
      toUnit: UnitId
      skippedUnits: UnitId[]
      worker?: string
      remarks?: string
    },
  ) => ConditionalRoute
  updateConditionalRouteProgress: (
    productionId: string,
    cuttingEntryId: string,
    routeId: string,
    input: { receivedQty: number; rejectedQty?: number; remarks?: string; status?: DepartmentStatus },
  ) => ConditionalRoute
}

type FlowFns = typeof flow
type Bound<F> = F extends (db: DB, ...args: infer A) => infer R ? (...args: A) => R : never
/** New format actions (people, cuttings, issues), bound to the live data */
export type FlowActions = {
  [K in
    | 'addCustomSection'
    | 'renameCustomSection'
    | 'deleteCustomSection'
    | 'savePerson'
    | 'deletePerson'
    | 'createProductionV2'
    | 'addCutting'
    | 'updateCutting'
    | 'deleteCutting'
    | 'sendCuttingToMaster'
    | 'recallCutting'
    | 'confirmCutting'
    | 'sendBackCutting'
    | 'createEndBitsCutting'
    | 'returnEndBitsToStock'
    | 'receiveCutting'
    | 'addCuttingNote'
    | 'saveCuttingForm'
    | 'submitCutting'
    | 'sendToNextSection'
    | 'cancelIssue'
    | 'acceptIssue'
    | 'addIssueReceipt'
    | 'removeIssueReceipt'
    | 'submitIssue'
    | 'confirmIssue'
    | 'sendBackIssue']: Bound<FlowFns[K]>
}

const Ctx = createContext<DataContext | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(loadDb)
  const [user, setUser] = useState<User | null>(loadUser)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(isSupabaseConfigured ? 'connecting' : 'local')
  const [syncError, setSyncError] = useState<string | null>(null)
  const ref = useRef(db)
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const syncingRef = useRef(false)
  const dirtyRef = useRef(false)

  const flushSync = useCallback(async () => {
    if (!isSupabaseConfigured || syncingRef.current) return
    syncingRef.current = true
    dirtyRef.current = false
    setSyncStatus('syncing')
    try {
      await saveDbToSupabase(ref.current)
      setSyncError(null)
      setSyncStatus('synced')
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : 'Supabase sync failed')
      setSyncStatus('error')
    } finally {
      syncingRef.current = false
      if (dirtyRef.current) {
        syncTimer.current = setTimeout(() => {
          void flushSync()
        }, 400)
      }
    }
  }, [])

  const scheduleSync = useCallback(() => {
    if (!isSupabaseConfigured) return
    dirtyRef.current = true
    if (syncTimer.current) clearTimeout(syncTimer.current)
    syncTimer.current = setTimeout(() => {
      void flushSync()
    }, 600)
  }, [flushSync])

  const pullFromSupabase = useCallback(async () => {
    if (!isSupabaseConfigured) return
    setSyncStatus('connecting')
    try {
      const remote = await loadDbFromSupabase()
      if (remote) {
        remote.sectionLabels ??= ref.current.sectionLabels ?? {}
        remote.hiddenSections ??= ref.current.hiddenSections ?? []
        if (remote.masters && ref.current.masters?.purchaseOrders?.length && !remote.masters.purchaseOrders?.length) {
          remote.masters.purchaseOrders = ref.current.masters.purchaseOrders
        }
        // Preserve locally stored multi-transport lists & GST state codes when remote schema lacks those columns
        if (remote.masters?.suppliers && ref.current.masters?.suppliers) {
          for (const rs of remote.masters.suppliers) {
            const ls = ref.current.masters.suppliers.find((x) => x.id === rs.id)
            if (ls?.transports?.length && !rs.transports?.length) rs.transports = ls.transports
            if (ls?.gstStateCode && !rs.gstStateCode) rs.gstStateCode = ls.gstStateCode
          }
        }
        if (remote.masters?.transports && ref.current.masters?.transports) {
          for (const rt of remote.masters.transports) {
            const lt = ref.current.masters.transports.find((x) => x.id === rt.id)
            if (lt?.gstStateCode && !rt.gstStateCode) rt.gstStateCode = lt.gstStateCode
          }
        }
        // Preserve locally stored transport freight fields when remote schema lacks those columns
        for (const rInw of remote.inwards) {
          const loc = ref.current.inwards.find((x) => x.id === rInw.id)
          if (loc) {
            if (rInw.transportFreight === undefined && loc.transportFreight !== undefined) rInw.transportFreight = loc.transportFreight
            if (rInw.transportFreightPaid === undefined && loc.transportFreightPaid !== undefined) rInw.transportFreightPaid = loc.transportFreightPaid
          }
        }
        const upgraded = migrate(remote)
        ref.current = upgraded
        localStorage.setItem(DB_KEY, JSON.stringify(upgraded))
        setDb(upgraded)
        setSyncError(null)
        setSyncStatus('synced')
      } else {
        // First-time connect: push current local DB up to Supabase
        await saveDbToSupabase(ref.current)
        setSyncError(null)
        setSyncStatus('synced')
      }
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : 'Supabase load failed')
      setSyncStatus('error')
    }
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    void pullFromSupabase()
    return () => {
      if (syncTimer.current) clearTimeout(syncTimer.current)
    }
  }, [pullFromSupabase])

  /** Runs a change on a copy of the data, saves it locally immediately, and syncs to Supabase in the background. */
  const mutate = useCallback(<R,>(fn: (d: DB) => R): R => {
    const draft = structuredClone(ref.current)
    const result = fn(draft)
    setSectionLabelOverrides(draft.sectionLabels)
    ref.current = draft
    localStorage.setItem(DB_KEY, JSON.stringify(draft))
    setDb(draft)
    scheduleSync()
    return result
  }, [scheduleSync])

  const value = useMemo<DataContext>(
    () => ({
      db,
      syncStatus,
      syncError,
      pushToSupabase: flushSync,
      pullFromSupabase,
      flow: Object.fromEntries(
        (
          [
            'addCustomSection',
            'renameCustomSection',
            'deleteCustomSection',
            'savePerson',
            'deletePerson',
            'createProductionV2',
            'addCutting',
            'updateCutting',
            'deleteCutting',
            'sendCuttingToMaster',
            'recallCutting',
            'confirmCutting',
            'sendBackCutting',
            'createEndBitsCutting',
            'returnEndBitsToStock',
            'receiveCutting',
            'addCuttingNote',
            'saveCuttingForm',
            'submitCutting',
            'sendToNextSection',
            'cancelIssue',
            'acceptIssue',
            'addIssueReceipt',
            'removeIssueReceipt',
            'submitIssue',
            'confirmIssue',
            'sendBackIssue',
          ] as const
        ).map((k) => [k, (...args: unknown[]) => mutate((d) => (flow[k] as (db: DB, ...a: unknown[]) => unknown)(d, ...args))]),
      ) as unknown as FlowActions,
      user,
      login: (u) => {
        localStorage.setItem(USER_KEY, u.id)
        setUser(u)
      },
      logout: () => {
        localStorage.removeItem(USER_KEY)
        setUser(null)
      },
      resetDemo: () => {
        clearAllDrafts()
        localStorage.setItem(VENDOR_RATE_SEED_KEY, '1')
        localStorage.setItem(PERM_4COL_SEED_KEY, '1')
        localStorage.setItem(CLEAR_DEMO_STYLES_KEY, '1')
        mutate((d) => Object.assign(d, buildFullAvailableDemo()))
      },
      clearAll: () => {
        clearAllDrafts()
        localStorage.setItem(VENDOR_RATE_SEED_KEY, '1')
        localStorage.setItem(PERM_4COL_SEED_KEY, '1')
        localStorage.setItem(CLEAR_DEMO_STYLES_KEY, '1')
        mutate((d) => {
          const keptInwards: Inward[] = d.inwards
            .filter((inw) => inw.kind !== 'balanceReturn')
            .map((inw) => ({
              ...inw,
              pieces: inw.pieces.map((pc) => ({ ...pc, usedQty: 0, usedIn: undefined })),
            }))
          if (!keptInwards.some((inw) => inw.id === PERMANENT_4COL_INWARD_ID)) {
            keptInwards.unshift(buildPermanentFourColourInward())
          }
          Object.assign(d, {
            inwards: keptInwards,
            productions: [],
            styles: (d.styles ?? []).filter((s) => !/\bboxers?\b/i.test(s.product)),
            materials: d.materials ?? [],
            vendorRates: d.vendorRates ?? [],
            masters: ensureMasters(d.masters),
            colourImages: d.colourImages ?? {},
            nextInward: Math.max(d.nextInward ?? 1, 1522),
            nextProduction: 1,
            nextIssue: 100,
            people: d.people ?? [],
            version: 7,
          })
        })
      },
      addInward: (input) => mutate((d) => api.addInward(d, input)),
      updateInward: (id, input) => mutate((d) => api.updateInward(d, id, input)),
      deleteInward: (id) => {
        mutate((d) => api.deleteInward(d, id))
      },
      createProduction: (input) => mutate((d) => api.createProduction(d, input)),
      addCuttingEntry: (productionId, input) => mutate((d) => api.addCuttingEntry(d, productionId, input)),
      updateCuttingEntry: (productionId, entryId, input) => mutate((d) => api.updateCuttingEntry(d, productionId, entryId, input)),
      deleteCuttingEntry: (productionId, entryId) => {
        mutate((d) => api.deleteCuttingEntry(d, productionId, entryId))
      },
      saveCuttingEntryBomAndCharges: (productionId, entryId, bom, charges, processCharges) => {
        mutate((d) => api.saveCuttingEntryBomAndCharges(d, productionId, entryId, bom, charges, processCharges))
      },
      saveCuttingEntryForm: (productionId, entryId, form, status) => {
        mutate((d) => api.saveCuttingEntryForm(d, productionId, entryId, form, status))
      },
      sendToUnit: (id, unit, send) => mutate((d) => api.sendToUnit(d, id, unit, send)),
      receive: (id, unit) => mutate((d) => api.receive(d, id, unit)),
      submitWork: (id, unit, form, grid, cuttingFormsByEntry) => {
        mutate((d) => api.submitWork(d, id, unit, form, grid, cuttingFormsByEntry))
        clearDraft(id, unit)
      },
      reopenSubmittedWork: (id, unit) => mutate((d) => api.reopenSubmittedWork(d, id, unit)),
      confirmStep: (id, reason) => mutate((d) => api.confirmStep(d, id, reason)),
      recordReceipt: (id, unit, r) => mutate((d) => api.recordReceipt(d, id, unit, r)),
      returnBalance: (id, q, type, options) => mutate((d) => api.returnBalance(d, id, q, type, options)),
      saveCharges: (id, charges) => {
        mutate((d) => api.saveCharges(d, id, charges))
      },
      saveBomAndCharges: (id, bom, charges, processCharges) => {
        mutate((d) => api.saveBomAndCharges(d, id, bom, charges, processCharges))
      },
      sendBack: (id, note) => mutate((d) => api.sendBack(d, id, note)),
      saveStyle: (input, id) => mutate((d) => api.saveStyle(d, input, id)),
      deleteStyle: (id) => {
        mutate((d) => api.deleteStyle(d, id))
      },
      saveMaterial: (input, id) => mutate((d) => api.saveMaterial(d, input, id)),
      deleteMaterial: (id) => {
        mutate((d) => api.deleteMaterial(d, id))
      },
      saveVendorRate: (input, id) => mutate((d) => api.saveVendorRate(d, input, id)),
      deleteVendorRate: (id) => {
        mutate((d) => api.deleteVendorRate(d, id))
      },
      saveColourImage: (colour, url) => {
        mutate((d) => api.saveColourImage(d, colour, url))
      },
      importStyles: (rows) => mutate((d) => api.importStyles(d, rows)),
      saveProductConfig: (config) => mutate((d) => api.saveProductConfig(d, config)),
      saveSupplier: (input, id) => mutate((d) => api.saveSupplier(d, input, id)),
      deleteSupplier: (id) => {
        mutate((d) => api.deleteSupplier(d, id))
      },
      linkTransportToSupplier: (supplierName, transportName) => {
        mutate((d) => api.linkTransportToSupplier(d, supplierName, transportName))
      },
      saveCustomer: (input, id) => mutate((d) => api.saveCustomer(d, input, id)),
      deleteCustomer: (id) => {
        mutate((d) => api.deleteCustomer(d, id))
      },
      saveJobUnit: (input, id) => mutate((d) => api.saveJobUnit(d, input, id)),
      deleteJobUnit: (id) => {
        mutate((d) => api.deleteJobUnit(d, id))
      },
      saveTransport: (input, id) => mutate((d) => api.saveTransport(d, input, id)),
      deleteTransport: (id) => {
        mutate((d) => api.deleteTransport(d, id))
      },
      saveFabricMaster: (input, id) => mutate((d) => api.saveFabricMaster(d, input, id)),
      deleteFabricMaster: (id) => {
        mutate((d) => api.deleteFabricMaster(d, id))
      },
      saveBomTemplate: (input, id) => mutate((d) => api.saveBomTemplate(d, input, id)),
      deleteBomTemplate: (id) => {
        mutate((d) => api.deleteBomTemplate(d, id))
      },
      savePurchaseOrder: (input, id) => mutate((d) => api.savePurchaseOrder(d, input, id)),
      deletePurchaseOrder: (id) => {
        mutate((d) => api.deletePurchaseOrder(d, id))
      },
      markPurchaseOrderReceived: (poId, inwardId, inwardNo) => {
        mutate((d) => api.markPurchaseOrderReceived(d, poId, inwardId, inwardNo))
      },
      assignCuttingMaster: (productionId, entryId, masterName, note) => {
        mutate((d) => api.assignCuttingMaster(d, productionId, entryId, masterName, note))
      },
      saveCuttingNotes: (productionId, entryId, notes) => {
        mutate((d) => api.saveCuttingNotes(d, productionId, entryId, notes))
      },
      setCuttingStatus: (productionId, entryId, status) => {
        mutate((d) => api.setCuttingStatus(d, productionId, entryId, status))
      },
      createEndBitsCuttingTask: (productionId, input) => mutate((d) => api.createEndBitsCuttingTask(d, productionId, input)),
      assignDepartmentCuttings: (productionId, unit, cuttingEntryIds, worker, issuedQtyByEntry) =>
        mutate((d) => api.assignDepartmentCuttings(d, productionId, unit, cuttingEntryIds, worker, issuedQtyByEntry)),
      recordDepartmentWork: (productionId, unit, cuttingEntryId, input) =>
        mutate((d) => api.recordDepartmentWork(d, productionId, unit, cuttingEntryId, input)),
      addConditionalRoute: (productionId, input) => mutate((d) => api.addConditionalRoute(d, productionId, input)),
      updateConditionalRouteProgress: (productionId, cuttingEntryId, routeId, input) =>
        mutate((d) => api.updateConditionalRouteProgress(d, productionId, cuttingEntryId, routeId, input)),
      saveSlip: (id, slip) => {
        mutate((d) => api.saveSlip(d, id, slip))
      },
      setStages: (id, units) => {
        mutate((d) => api.setStages(d, id, units))
      },
    }),
    [db, user, mutate, syncStatus, syncError, flushSync, pullFromSupabase],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useData(): DataContext {
  const c = useContext(Ctx)
  if (!c) throw new Error('useData must be used inside DataProvider')
  return c
}
