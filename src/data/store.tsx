import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import * as api from './api'
import { emptyCharges, USERS } from './constants'
import { buildDemo } from './demo'
import { round2 } from './format'
import { seedStyles } from './styles'
import { clearAllDrafts, clearDraft } from './drafts'
import type { BomRow, Charges, DB, PackedCell, PieceType, ProcessChargeConfig, Production, RawMaterialItem, SlipSettings, StyleMaster, UnitId, User, WorkForm } from './types'

import { DB_KEY, USER_KEY, migrateStorageKeys } from './storageMigration'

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
    db.styles = seedStyles(new Date().toISOString().slice(0, 16))
    db.version = 4
  }
  if ((db.version ?? 0) < 5) {
    migrateControls(db)
  }
  if ((db.version ?? 0) < 6) {
    migrateV6(db)
  }
  return db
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
      const upgraded = migrate(parsed)
      if (upgraded.version !== prevVersion) {
        localStorage.setItem(DB_KEY, JSON.stringify(upgraded))
      }
      return upgraded
    }
  } catch {
    /* fall through to demo data */
  }
  const demo = buildDemo()
  localStorage.setItem(DB_KEY, JSON.stringify(demo))
  return demo
}

function loadUser(): User | null {
  const id = localStorage.getItem(USER_KEY)
  return USERS.find((u) => u.id === id) ?? null
}

interface DataContext {
  db: DB
  user: User | null
  login: (u: User) => void
  logout: () => void
  resetDemo: () => void
  clearAll: () => void
  addInward: (input: api.InwardInput) => ReturnType<typeof api.addInward>
  updateInward: (id: string, input: api.InwardInput) => ReturnType<typeof api.updateInward>
  deleteInward: (id: string) => void
  createProduction: (input: api.ProductionInput) => ReturnType<typeof api.createProduction>
  sendToUnit: (productionId: string, unit: UnitId, send?: api.SendInput) => void
  receive: (productionId: string, unit: UnitId) => void
  submitWork: (productionId: string, unit: UnitId, form: WorkForm, packedGrid?: PackedCell[]) => void
  confirmStep: (productionId: string, pendingReason?: string) => ReturnType<typeof api.confirmStep>
  recordReceipt: (productionId: string, unit: UnitId, r: api.ReceiptInput) => ReturnType<typeof api.recordReceipt>
  returnBalance: (productionId: string, qty: number, type: PieceType) => number
  saveCharges: (productionId: string, charges: Charges) => void
  saveBomAndCharges: (productionId: string, bom: Omit<BomRow, 'id'>[] | BomRow[], charges: Charges, processCharges?: ProcessChargeConfig[]) => void
  sendBack: (productionId: string, note: string) => void
  setStages: (productionId: string, units: UnitId[]) => void
  saveSlip: (productionId: string, slip: SlipSettings) => void
  saveStyle: (input: api.StyleInput, id?: string) => StyleMaster
  deleteStyle: (id: string) => void
  saveMaterial: (input: Omit<RawMaterialItem, 'id'>, id?: string) => RawMaterialItem
  deleteMaterial: (id: string) => void
  importStyles: (rows: api.SheetStyleInput[]) => ReturnType<typeof api.importStyles>
}

const Ctx = createContext<DataContext | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(loadDb)
  const [user, setUser] = useState<User | null>(loadUser)
  const ref = useRef(db)

  /** Runs a change on a copy of the data, saves it, and returns the result. Throws on error. */
  const mutate = useCallback(<R,>(fn: (d: DB) => R): R => {
    const draft = structuredClone(ref.current)
    const result = fn(draft)
    ref.current = draft
    localStorage.setItem(DB_KEY, JSON.stringify(draft))
    setDb(draft)
    return result
  }, [])

  const value = useMemo<DataContext>(
    () => ({
      db,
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
        mutate((d) => Object.assign(d, buildDemo()))
      },
      clearAll: () => {
        clearAllDrafts()
        mutate((d) =>
          Object.assign(d, {
            inwards: [],
            productions: [],
            styles: [],
            materials: [],
            nextInward: 1,
            nextProduction: 1,
            nextIssue: 100,
            version: 6,
          }),
        )
      },
      addInward: (input) => mutate((d) => api.addInward(d, input)),
      updateInward: (id, input) => mutate((d) => api.updateInward(d, id, input)),
      deleteInward: (id) => {
        mutate((d) => api.deleteInward(d, id))
      },
      createProduction: (input) => mutate((d) => api.createProduction(d, input)),
      sendToUnit: (id, unit, send) => mutate((d) => api.sendToUnit(d, id, unit, send)),
      receive: (id, unit) => mutate((d) => api.receive(d, id, unit)),
      submitWork: (id, unit, form, grid) => {
        mutate((d) => api.submitWork(d, id, unit, form, grid))
        clearDraft(id, unit)
      },
      confirmStep: (id, reason) => mutate((d) => api.confirmStep(d, id, reason)),
      recordReceipt: (id, unit, r) => mutate((d) => api.recordReceipt(d, id, unit, r)),
      returnBalance: (id, q, type) => mutate((d) => api.returnBalance(d, id, q, type)),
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
      importStyles: (rows) => mutate((d) => api.importStyles(d, rows)),
      saveSlip: (id, slip) => {
        mutate((d) => api.saveSlip(d, id, slip))
      },
      setStages: (id, units) => {
        mutate((d) => api.setStages(d, id, units))
      },
    }),
    [db, user, mutate],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useData(): DataContext {
  const c = useContext(Ctx)
  if (!c) throw new Error('useData must be used inside DataProvider')
  return c
}
