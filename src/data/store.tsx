import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import * as api from './api'
import { emptyCharges, USERS } from './constants'
import { buildDemo } from './demo'
import { nowStamp } from './format'
import { seedStyles } from './styles'
import { clearAllDrafts, clearDraft } from './drafts'
import type { Charges, DB, PackedCell, PieceType, Production, SlipSettings, StyleMaster, UnitId, User, WorkForm } from './types'

import { DB_KEY, USER_KEY, migrateStorageKeys } from './storageMigration'

// Move data saved under the old storage keys before anything reads storage.
migrateStorageKeys()

const stamp = (p: Production, steps = p.steps) =>
  steps
    .filter((s) => s.sentAt)
    .sort((a, b) => a.sentAt!.localeCompare(b.sentAt!))
    .forEach((s, i) => (s.issueNo = `${p.miId}/${i + 1}`))

/** Upgrades data saved by older versions of the app. */
function migrate(db: DB): DB {
  if ((db.version ?? 0) < 3) migrateIssues(db)
  if ((db.version ?? 0) < 4) {
    db.styles = seedStyles(nowStamp())
    db.version = 4
    localStorage.setItem(DB_KEY, JSON.stringify(db))
  }
  if ((db.version ?? 0) < 5) {
    migrateControls(db)
    localStorage.setItem(DB_KEY, JSON.stringify(db))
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
    if (raw) return migrate(JSON.parse(raw) as DB)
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
  addInward: (input: api.InwardInput) => ReturnType<typeof api.addInward>
  createProduction: (input: api.ProductionInput) => ReturnType<typeof api.createProduction>
  sendToUnit: (productionId: string, unit: UnitId, send?: api.SendInput) => void
  receive: (productionId: string, unit: UnitId) => void
  submitWork: (productionId: string, unit: UnitId, form: WorkForm, packedGrid?: PackedCell[]) => void
  confirmStep: (productionId: string, pendingReason?: string) => ReturnType<typeof api.confirmStep>
  recordReceipt: (productionId: string, unit: UnitId, r: api.ReceiptInput) => ReturnType<typeof api.recordReceipt>
  returnBalance: (productionId: string, qty: number, type: PieceType) => number
  saveCharges: (productionId: string, charges: Charges) => void
  sendBack: (productionId: string, note: string) => void
  setStages: (productionId: string, units: UnitId[]) => void
  saveSlip: (productionId: string, slip: SlipSettings) => void
  saveStyle: (input: api.StyleInput, id?: string) => StyleMaster
  deleteStyle: (id: string) => void
  importStyles: (rows: api.StyleInput[]) => ReturnType<typeof api.importStyles>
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
      addInward: (input) => mutate((d) => api.addInward(d, input)),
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
      sendBack: (id, note) => mutate((d) => api.sendBack(d, id, note)),
      saveStyle: (input, id) => mutate((d) => api.saveStyle(d, input, id)),
      deleteStyle: (id) => {
        mutate((d) => api.deleteStyle(d, id))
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
