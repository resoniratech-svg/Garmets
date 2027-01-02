// Shared pieces for the 5 controls: charges, job work, packed grid, fabric return.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { BOM_ITEMS, BOM_UNITS, CHARGE_BASES, CHARGE_KEYS, CHARGE_ROWS, chargeLabel, COLOURS, emptyProcessCharges, unitChargeKey } from '../data/constants'
import { bomPerPiece, bomRowAmount, canReturnBalance, chargesPerPiece, cuttingEntriesOf, cuttingEntryRawMaterial, gridTotal, isJobWork, jobWorkerNames, jobWorkPending, pcsUnitCount, processChargesSummary, rawMaterial, resolveVendorRate, sortSizes, stepOf, withUsed } from '../data/derived'
import { fmtDate, money, money2, num, qty, round2, toNum, todayISO } from '../data/format'
import { useData } from '../data/store'
import type { BomRow, ChargeBasis, ChargeKey, Charges, DoneBy, Measure, PackedCell, PieceType, ProcessChargeConfig, Step, StyleDetails, UnitId } from '../data/types'
import { Badge, Button, Combo, cx, Field, Input, Modal, NumInput, Segmented, Select, useRun, useToast } from './ui'

/* ---------------- Per-piece BOM editor (Style page, New Production, Production detail) ---------------- */

export interface BomDraft {
  id: string
  item: string
  unit: string
  rate: string
}

export const toBomDraft = (rows: BomRow[] = []): BomDraft[] =>
  rows.map((b) => {
    const unit = b.unit || 'pcs'
    const mult = pcsUnitCount(unit)
    // For pcs1/pcs2/pcsN units, keep the unit rate per 1 piece in the input so changing pcs1 <-> pcs2 never double-multiplies.
    const rateVal = mult > 1 ? (b.rate || 0) : (bomRowAmount(b) || b.rate || 0)
    return {
      id: b.id,
      item: b.item,
      unit,
      rate: rateVal ? round2(rateVal).toFixed(2) : '',
    }
  })

export const fromBomDraft = (rows: BomDraft[]): BomRow[] =>
  rows
    .filter((b) => b.item.trim())
    .map((b) => {
      const unit = b.unit.trim() || 'pcs'
      return {
        id: b.id,
        item: b.item.trim(),
        qtyPerPiece: pcsUnitCount(unit),
        unit,
        rate: toNum(b.rate),
      }
    })

export function BomPerPieceEditor({
  value,
  onChange,
  pieces = 0,
  disabled,
  newId,
}: {
  value: BomDraft[]
  onChange: (rows: BomDraft[]) => void
  pieces?: number
  disabled?: boolean
  newId: () => string
}) {
  const { db } = useData()
  const materials = db.materials ?? []
  const bomItems = withUsed(BOM_ITEMS, [
    ...materials.map((m) => m.name),
    ...db.styles.flatMap((s) => (s.bom ?? []).map((b) => b.item)),
    ...db.productions.flatMap((p) => (p.bom ?? []).map((b) => b.item)),
  ])
  const bomUnits = withUsed(BOM_UNITS, [
    ...materials.map((m) => m.unit),
    ...db.styles.flatMap((s) => (s.bom ?? []).map((b) => b.unit)),
    ...db.productions.flatMap((p) => (p.bom ?? []).map((b) => b.unit)),
  ])
  const parsedRows = value.map((r) => {
    const unit = r.unit.trim() || 'pcs'
    return {
      qtyPerPiece: pcsUnitCount(unit),
      rate: toNum(r.rate),
      unit,
    }
  })
  const perPc = bomPerPiece(parsedRows)

  useEffect(() => {
    if (!disabled && value.length === 0) {
      onChange([{ id: newId(), item: '', unit: 'pcs', rate: '' }])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, value.length])

  const upd = (id: string, patch: Partial<BomDraft>) => {
    const next = value.map((r) => (r.id === id ? { ...r, ...patch } : r))
    const last = next[next.length - 1]
    if (last && last.id === id && last.item.trim() !== '') {
      next.push({ id: newId(), item: '', unit: 'pcs', rate: '' })
    }
    onChange(next)
  }

  const handleItemChange = (row: BomDraft, itemName: string) => {
    const mat = materials.find((m) => m.name.toLowerCase() === itemName.trim().toLowerCase())
    if (!mat) return upd(row.id, { item: itemName })
    const isPiece = mat.unit.trim().toLowerCase() === 'pcs' || mat.unit.trim().toLowerCase() === 'piece'
    upd(row.id, {
      item: itemName,
      unit: mat.unit,
      ...(isPiece ? { rate: round2(mat.rate).toFixed(2) } : {}),
    })
  }

  if (disabled) {
    return value.length === 0 ? (
      <p className="text-sm text-slate-500">No BOM items.</p>
    ) : (
      <div className="overflow-x-auto md:overflow-visible rounded-lg border border-slate-300 bg-white">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600">
            <tr className="border-b border-slate-300">
              <th className="w-12 border-r border-slate-200 px-2.5 py-2 font-semibold">S.No</th>
              <th className="border-r border-slate-200 px-2.5 py-2 font-semibold">Item</th>
              <th className="w-28 border-r border-slate-200 px-2.5 py-2 font-semibold">Unit</th>
              <th className="w-32 border-r border-slate-200 px-2.5 py-2 text-right font-semibold">Rate / pc (₹)</th>
              <th className="w-32 border-r border-slate-200 px-2.5 py-2 text-right font-semibold">Total Rate (₹)</th>
              {pieces > 0 && <th className="w-32 px-2.5 py-2 text-right font-semibold">Total ({num(pieces)} pcs)</th>}
            </tr>
          </thead>
          <tbody>
            {value.map((b, i) => {
              const unit = b.unit || 'pcs'
              const mult = pcsUnitCount(unit)
              const baseRate = round2(toNum(b.rate))
              const amt = round2(baseRate * mult)
              return (
                <tr key={b.id} className="border-b border-slate-200">
                  <td className="border-r border-slate-200 px-2.5 py-2 font-semibold text-slate-500 tabular-nums">{i + 1}</td>
                  <td className="border-r border-slate-200 px-2.5 py-2 font-semibold text-slate-900">{b.item || '—'}</td>
                  <td className="border-r border-slate-200 px-2.5 py-2 text-slate-700">{unit}</td>
                  <td className="border-r border-slate-200 px-2.5 py-2 text-right tabular-nums text-slate-700">
                    {money2(baseRate)}
                  </td>
                  <td className="border-r border-slate-200 px-2.5 py-2 text-right font-semibold tabular-nums text-slate-900">
                    {money2(amt)}
                    {mult > 1 && baseRate > 0 && (
                      <span className="block text-[10px] font-medium text-indigo-600">{mult} × {round2(baseRate).toFixed(2)}</span>
                    )}
                  </td>
                  {pieces > 0 && (
                    <td className="px-2.5 py-2 text-right font-semibold tabular-nums text-slate-900">
                      {money2(round2(amt * pieces))}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
          <tfoot className="border-t border-slate-300 bg-indigo-50/60 font-bold text-indigo-950">
            <tr>
              <td className="border-r border-slate-200 px-2.5 py-2.5" colSpan={4}>
                BOM total per piece
              </td>
              <td className="border-r border-slate-200 px-2.5 py-2.5 text-right tabular-nums">
                {money2(perPc)}/pc
              </td>
              {pieces > 0 && (
                <td className="px-2.5 py-2.5 text-right tabular-nums text-indigo-800">
                  {money2(round2(perPc * pieces))}
                </td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>
    )
  }

  const cellInputCls =
    '!min-h-9 !rounded-none !border-0 !bg-transparent !px-2.5 !py-1.5 !text-xs !shadow-none focus:!bg-indigo-50/40 focus:!ring-1 focus:!ring-inset focus:!ring-indigo-500'

  return (
    <div className="space-y-3">
      {value.length === 0 ? (
        <p className="text-sm text-slate-500">No items yet. Add buttons, thread, collar fusing, labels…</p>
      ) : (
        <div className="overflow-x-auto md:overflow-visible rounded-lg border border-slate-300 bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600">
              <tr className="border-b border-slate-300">
                <th className="w-12 border-r border-slate-200 px-2.5 py-2 font-semibold">S.No</th>
                <th className="min-w-44 border-r border-slate-200 px-2.5 py-2 font-semibold">Item</th>
                <th className="w-32 border-r border-slate-200 px-2.5 py-2 font-semibold">Unit</th>
                <th className="w-32 border-r border-slate-200 px-2.5 py-2 text-right font-semibold">Rate / pc (₹)</th>
                <th className="w-32 border-r border-slate-200 px-2.5 py-2 text-right font-semibold">Total Rate (₹)</th>
                {pieces > 0 && (
                  <th className="w-32 border-r border-slate-200 px-2.5 py-2 text-right font-semibold">
                    Total ({num(pieces)} pcs)
                  </th>
                )}
                <th className="w-10 px-1.5 py-2 text-center" aria-label="Remove" />
              </tr>
            </thead>
            <tbody>
              {value.map((b, i) => {
                const mult = pcsUnitCount(b.unit)
                const baseRate = round2(toNum(b.rate))
                const amtPc = round2(baseRate * mult)
                return (
                  <tr key={b.id} className="border-b border-slate-200 hover:bg-slate-50/50">
                    <td className="border-r border-slate-200 px-2.5 py-1.5 font-semibold text-slate-500 tabular-nums">
                      {i + 1}
                    </td>
                    <td className="border-r border-slate-200 p-0">
                      <Combo
                        value={b.item}
                        options={bomItems}
                        className={`${cellInputCls} font-medium`}
                        onValue={(v) => handleItemChange(b, v)}
                        placeholder={`Item ${i + 1}`}
                      />
                    </td>
                    <td className="border-r border-slate-200 p-0">
                      <Combo
                        value={b.unit}
                        options={bomUnits}
                        className={cellInputCls}
                        onValue={(v) => upd(b.id, { unit: v })}
                      />
                    </td>
                    <td className="border-r border-slate-200 p-0">
                      <NumInput
                        value={b.rate}
                        className={`${cellInputCls} text-right font-semibold tabular-nums`}
                        onValue={(v) => upd(b.id, { rate: v })}
                        onBlur={() => {
                          if (!b.rate.trim()) return
                          const n = round2(toNum(b.rate))
                          upd(b.id, { rate: n.toFixed(2) })
                        }}
                        placeholder="0.00"
                      />
                    </td>
                    <td className="border-r border-slate-200 px-2.5 py-1.5 text-right font-semibold tabular-nums text-slate-900">
                      {money2(amtPc)}
                      {mult > 1 && baseRate > 0 && (
                        <span className="block text-[10px] font-medium text-indigo-600">{mult} × {round2(baseRate).toFixed(2)}</span>
                      )}
                    </td>
                    {pieces > 0 && (
                      <td className="border-r border-slate-200 px-2.5 py-1.5 text-right font-semibold tabular-nums text-slate-900">
                        {money2(round2(amtPc * pieces))}
                      </td>
                    )}
                    <td className="px-1.5 py-1 text-center">
                      <button
                        type="button"
                        aria-label={`Remove item ${i + 1}`}
                        onClick={() => {
                          if (value.length <= 1) {
                            onChange([{ id: b.id, item: '', unit: 'pcs', rate: '' }])
                          } else {
                            onChange(value.filter((r) => r.id !== b.id))
                          }
                        }}
                        className="inline-flex size-6 items-center justify-center rounded text-sm font-bold text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title={`Remove item ${i + 1}`}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="border-t border-slate-300 bg-indigo-50/60 font-bold text-indigo-950">
              <tr>
                <td className="border-r border-slate-200 px-2.5 py-2.5" colSpan={4}>
                  BOM total per piece
                </td>
                <td className="border-r border-slate-200 px-2.5 py-2.5 text-right tabular-nums">
                  {money2(perPc)}/pc
                </td>
                {pieces > 0 && (
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right tabular-nums text-indigo-800">
                    {money2(round2(perPc * pieces))}
                  </td>
                )}
                <td className="px-1.5 py-2.5" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <Button
        variant="secondary"
        full
        className="border-dashed"
        onClick={() =>
          onChange([
            ...value,
            { id: newId(), item: '', unit: 'pcs', rate: '' },
          ])
        }
      >
        + Add item
      </Button>
    </div>
  )
}

/* ---------------- Charges (owner only, 10 lines, ₹ per piece) ---------------- */

export type ChargesDraft = Record<ChargeKey, string>

export const toChargesDraft = (c?: Partial<Charges>): ChargesDraft =>
  Object.fromEntries(CHARGE_ROWS.map(({ key }) => [key, c?.[key] ? String(c[key]) : ''])) as ChargesDraft

export const fromChargesDraft = (d: ChargesDraft): Charges =>
  Object.fromEntries(CHARGE_ROWS.map(({ key }) => [key, round2(toNum(d[key]))])) as Charges

/** Per-piece & basis-aware process charge rows. When `pieces > 0`, also shows calculated total. */
export function ChargesEditor({
  value,
  onChange,
  processCharges,
  onProcessChange,
  measure = 'kg',
  fabricQty = 0,
  pieces = 0,
  styleContext,
  jobCardUnits,
  disabled,
}: {
  value: ChargesDraft
  onChange: (v: ChargesDraft) => void
  processCharges?: ProcessChargeConfig[]
  onProcessChange?: (v: ProcessChargeConfig[]) => void
  measure?: Measure
  fabricQty?: number
  pieces?: number
  styleContext?: Partial<Pick<StyleDetails, 'styleId' | 'styleName' | 'product'>>
  jobCardUnits?: UnitId[]
  disabled?: boolean
}) {
  const { db, saveVendorRate } = useData()
  const toast = useToast()
  const [drafts, setDrafts] = useState<Partial<Record<string, string>>>({})
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [personEditOpen, setPersonEditOpen] = useState(false)
  const [addPersonOpen, setAddPersonOpen] = useState(false)
  const [newPersonName, setNewPersonName] = useState('')
  const [newPersonChargeKey, setNewPersonChargeKey] = useState<string>('stitching')
  const [newPersonRate, setNewPersonRate] = useState('')
  const [newPersonError, setNewPersonError] = useState('')
  const [bulkDoneBy, setBulkDoneBy] = useState<DoneBy>('jobWorker')
  const [bulkVendor, setBulkVendor] = useState('')
  const [bulkAutoRate, setBulkAutoRate] = useState(true)
  const [bulkError, setBulkError] = useState('')
  const flatCharges = fromChargesDraft(value)
  const procs = processCharges !== undefined ? processCharges : emptyProcessCharges(flatCharges)
  const usedKeys = new Set(procs.map((p) => p.key))
  const deletedStandard = CHARGE_ROWS.filter((r) => !usedKeys.has(r.key))
  const vendorOptions = jobWorkerNames(db)

  const makeBlankCustomCharge = (): ProcessChargeConfig => ({
    key: `custom_${Math.random().toString(36).slice(2, 9)}`,
    label: '',
    enabled: true,
    rate: 0,
    basis: 'per_piece',
    doneBy: 'own',
  })

  const isChargeRowBlank = (p: ProcessChargeConfig) => {
    const isStd = CHARGE_KEYS.includes(p.key as ChargeKey)
    const effectiveName = p.label !== undefined ? p.label.trim() : isStd ? chargeLabel(p.key).trim() : ''
    return !isStd && !effectiveName && !(p.rate > 0)
  }

  useEffect(() => {
    if (!onProcessChange || disabled) return
    const last = procs[procs.length - 1]
    if (!last || !isChargeRowBlank(last)) {
      onProcessChange([...procs, makeBlankCustomCharge()])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, Boolean(onProcessChange)])

  const syncFlat = (nextProcs: ProcessChargeConfig[]) => {
    const nextFlat = { ...value }
    for (const k of CHARGE_KEYS) {
      const item = nextProcs.find((x) => x.key === k)
      nextFlat[k] = item && item.enabled && item.basis === 'per_piece' && item.rate > 0 ? String(item.rate) : ''
    }
    onChange(nextFlat)
  }

  const set = (k: string, v: string) => {
    setDrafts((prev) => ({ ...prev, [k]: v }))
    const rate = round2(toNum(v))
    if (onProcessChange) {
      const next = procs.map((p) => (p.key === k ? { ...p, rate } : p))
      const last = next[next.length - 1]
      if (last && last.key === k && !isChargeRowBlank(last)) {
        next.push(makeBlankCustomCharge())
      }
      onProcessChange(next)
    }
    if (CHARGE_KEYS.includes(k as ChargeKey)) {
      onChange({ ...value, [k]: v })
    }
  }

  const updProc = (k: string, patch: Partial<ProcessChargeConfig>) => {
    if (!onProcessChange) return
    const next = procs.map((p) => (p.key === k ? { ...p, ...patch } : p))
    const last = next[next.length - 1]
    if (last && last.key === k && !isChargeRowBlank(last)) {
      next.push(makeBlankCustomCharge())
    }
    onProcessChange(next)
    if (patch.basis === 'per_piece' || patch.enabled !== undefined || patch.rate !== undefined) {
      syncFlat(next)
    }
  }

  const handleVendorChange = (proc: ProcessChargeConfig, nextVendor: string) => {
    const vr = resolveVendorRate(db, nextVendor, proc.key, styleContext)
    const compatBasis = vr && !((vr.basis === 'per_kg' && measure !== 'kg') || (vr.basis === 'per_m' && measure !== 'm'))
    if (vr && compatBasis) {
      setDrafts((prev) => {
        if (!(proc.key in prev)) return prev
        const next = { ...prev }
        delete next[proc.key]
        return next
      })
      updProc(proc.key, { vendor: nextVendor, rate: vr.rate, basis: vr.basis })
    } else {
      updProc(proc.key, { vendor: nextVendor })
    }
  }

  const saveRateForCard = (proc: ProcessChargeConfig) => {
    const vendor = proc.vendor?.trim()
    if (!vendor) return toast.error('Enter vendor / job worker name first')
    const label = chargeLabel(proc.key, proc.label)
    saveVendorRate({
      vendor,
      chargeKey: proc.key,
      ...(proc.label?.trim() ? { label: proc.label.trim() } : {}),
      rate: proc.rate,
      basis: proc.basis,
    })
    const short = CHARGE_BASES.find((b) => b.value === proc.basis)?.short ?? '/pc'
    toast.ok(`Saved ${vendor} · ${label} ${money(proc.rate)}${short}`)
  }

  const removeProc = (k: string) => {
    if (!onProcessChange) return
    const next = procs.filter((p) => p.key !== k)
    onProcessChange(next)
    syncFlat(next)
    setSelectedKeys((prev) => prev.filter((x) => x !== k))
  }

  const selectedSet = new Set(selectedKeys)
  const selectedInList = procs.filter((p) => selectedSet.has(p.key)).map((p) => p.key)
  const ownKeys = procs.filter((p) => p.doneBy === 'own').map((p) => p.key)
  const vendorGroups = (() => {
    const byVendor = new Map<string, { label: string; keys: string[] }>()
    for (const p of procs) {
      if (p.doneBy !== 'jobWorker' || !p.vendor?.trim()) continue
      const k = p.vendor.trim().toLowerCase()
      const cur = byVendor.get(k)
      if (cur) cur.keys.push(p.key)
      else byVendor.set(k, { label: p.vendor.trim(), keys: [p.key] })
    }
    return [...byVendor.values()]
  })()

  const toggleSelectBatch = (keys: string[]) => {
    if (!keys.length) return
    const allIn = keys.every((k) => selectedSet.has(k))
    setSelectedKeys((prev) => (allIn ? prev.filter((k) => !keys.includes(k)) : [...new Set([...prev, ...keys])]))
  }

  const jobCardKeySet: Set<string> = (() => {
    if (jobCardUnits && jobCardUnits.length > 0) {
      const unitKeys = new Set(jobCardUnits.map((u) => unitChargeKey(u)).filter((k): k is ChargeKey => !!k))
      return new Set(procs.filter((p) => p.enabled && (unitKeys.has(p.key as ChargeKey) || !CHARGE_KEYS.includes(p.key as ChargeKey))).map((p) => p.key))
    }
    return new Set(procs.filter((p) => p.enabled).map((p) => p.key))
  })()

  const jobCardProcs = procs.filter((p) => jobCardKeySet.has(p.key))
  const activeJobCardPerson = (() => {
    if (jobCardProcs.length === 0) return null
    if (jobCardProcs.every((p) => p.doneBy === 'own')) return 'own'
    const vendors = [...new Set(jobCardProcs.filter((p) => p.doneBy === 'jobWorker' && p.vendor?.trim()).map((p) => p.vendor!.trim()))]
    return vendors.length === 1 && jobCardProcs.every((p) => p.doneBy === 'jobWorker' && p.vendor?.trim() === vendors[0]) ? vendors[0] : null
  })()

  const assignPersonToJobCardWorks = (target: 'own' | string) => {
    if (!onProcessChange || jobCardKeySet.size === 0) return
    const next = procs.map((p) => {
      if (!jobCardKeySet.has(p.key)) return p
      if (target === 'own') {
        return { ...p, doneBy: 'own' as const, vendor: undefined }
      }
      const vr = resolveVendorRate(db, target, p.key, styleContext)
      const compatBasis = vr && !((vr.basis === 'per_kg' && measure !== 'kg') || (vr.basis === 'per_m' && measure !== 'm'))
      return {
        ...p,
        doneBy: 'jobWorker' as const,
        vendor: target,
        ...(vr && compatBasis ? { rate: vr.rate, basis: vr.basis } : {}),
      }
    })
    setDrafts((prev) => {
      const copy = { ...prev }
      for (const k of jobCardKeySet) delete copy[k]
      return copy
    })
    onProcessChange(next)
    syncFlat(next)
    toast.ok(
      target === 'own'
        ? `Set all ${jobCardKeySet.size} Job Card works to In-house ✓`
        : `Assigned ${target} to all ${jobCardKeySet.size} Job Card works ✓`,
    )
  }

  const openPersonPanel = () => {
    if (personEditOpen) {
      setPersonEditOpen(false)
      setBulkError('')
      return
    }
    const targetProcs = procs.filter((p) => selectedSet.has(p.key))
    if (targetProcs.length === 0) return
    const assignedVendors = [...new Set(targetProcs.filter((p) => p.doneBy === 'jobWorker' && p.vendor?.trim()).map((p) => p.vendor!.trim()))]
    setBulkDoneBy('jobWorker')
    setBulkVendor(assignedVendors.length === 1 ? assignedVendors[0] : '')
    setBulkAutoRate(true)
    setBulkError('')
    setAddPersonOpen(false)
    setPersonEditOpen(true)
  }

  const applyPersonBulk = () => {
    if (!onProcessChange || !personEditOpen) return
    const targetSet = new Set(selectedInList)
    if (targetSet.size === 0) return
    if (bulkDoneBy === 'jobWorker' && !bulkVendor.trim()) {
      setBulkError('Select or enter a Person / Job Worker name')
      return
    }
    const vName = bulkVendor.trim()

    const next = procs.map((p) => {
      if (!targetSet.has(p.key)) return p
      if (bulkDoneBy === 'own') {
        return {
          ...p,
          doneBy: 'own' as const,
          vendor: undefined,
        }
      }
      let nextRate = p.rate
      let nextBasis = p.basis
      if (bulkAutoRate) {
        const vr = resolveVendorRate(db, vName, p.key, styleContext)
        const compatBasis = vr && !((vr.basis === 'per_kg' && measure !== 'kg') || (vr.basis === 'per_m' && measure !== 'm'))
        if (vr && compatBasis) {
          nextRate = vr.rate
          nextBasis = vr.basis
        }
      }
      return {
        ...p,
        doneBy: 'jobWorker' as const,
        vendor: vName,
        rate: nextRate,
        basis: nextBasis,
      }
    })

    setDrafts((prev) => {
      const copy = { ...prev }
      for (const k of targetSet) delete copy[k]
      return copy
    })
    onProcessChange(next)
    syncFlat(next)
    setPersonEditOpen(false)
    setSelectedKeys([])
    setBulkError('')
    toast.ok(
      bulkDoneBy === 'own'
        ? `Updated ${targetSet.size} charge${targetSet.size === 1 ? '' : 's'} to In-house ✓`
        : `Assigned ${vName} to ${targetSet.size} charge${targetSet.size === 1 ? '' : 's'} ✓`,
    )
  }

  const saveNewPerson = () => {
    const name = newPersonName.trim()
    if (!name) return setNewPersonError('Enter person name')
    const rateNum = newPersonRate.trim() ? round2(toNum(newPersonRate)) : 0
    saveVendorRate({
      vendor: name,
      chargeKey: newPersonChargeKey || 'stitching',
      rate: rateNum,
      basis: 'per_piece',
    })
    setBulkDoneBy('jobWorker')
    setBulkVendor(name)
    setNewPersonName('')
    setNewPersonRate('')
    setNewPersonError('')
    setAddPersonOpen(false)
    toast.ok(`Added ${name}${rateNum > 0 ? ` (${money(rateNum)}/pc)` : ''} ✓`)
  }

  const addCharge = (preset?: { key: string; label: string }) => {
    if (!onProcessChange) return
    const newItem: ProcessChargeConfig = preset
      ? { key: preset.key, enabled: true, rate: 0, basis: 'per_piece', doneBy: 'own' }
      : {
          key: `custom_${Math.random().toString(36).slice(2, 9)}`,
          label: '',
          enabled: true,
          rate: 0,
          basis: 'per_piece',
          doneBy: 'own',
        }
    onProcessChange([...procs, newItem])
  }

  const summary = processChargesSummary({ charges: flatCharges, processCharges: procs, measure }, pieces, fabricQty, db)
  const perPcTotal = processCharges !== undefined ? summary.perPiece : chargesPerPiece(flatCharges)
  const grandTotal = processCharges !== undefined ? summary.total : round2(perPcTotal * pieces)

  return (
    <div>
      {onProcessChange && !disabled && procs.length > 0 && (
        <div className="mb-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleSelectBatch(procs.map((p) => p.key))}
                className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
              >
                {procs.length > 0 && procs.every((p) => selectedSet.has(p.key)) ? 'Untick all' : `Select all (${procs.length})`}
              </button>
              {ownKeys.length > 0 && ownKeys.length < procs.length && (
                <button
                  type="button"
                  onClick={() => toggleSelectBatch(ownKeys)}
                  className={cx(
                    'rounded-full border px-2.5 py-1 text-xs font-semibold transition',
                    ownKeys.every((k) => selectedSet.has(k))
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400',
                  )}
                >
                  In-house ({ownKeys.length})
                </button>
              )}
              {vendorGroups.map((g) => {
                const allOn = g.keys.every((k) => selectedSet.has(k))
                return (
                  <button
                    key={g.label}
                    type="button"
                    onClick={() => toggleSelectBatch(g.keys)}
                    className={cx(
                      'rounded-full border px-2.5 py-1 text-xs font-semibold transition',
                      allOn ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400',
                    )}
                  >
                    {g.label} ({g.keys.length})
                  </button>
                )
              })}
              {selectedInList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedKeys([])
                    setPersonEditOpen(false)
                  }}
                  className="px-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Clear ({selectedInList.length})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedInList.length > 0 && (
                <Button
                  variant="primary"
                  className="!min-h-8 !px-2.5 text-xs"
                  onClick={openPersonPanel}
                >
                  {personEditOpen ? 'Close Edit' : `✎ Change Person (${selectedInList.length})`}
                </Button>
              )}
              <Button
                variant="secondary"
                className="!min-h-8 !px-2.5 text-xs"
                onClick={() => {
                  setAddPersonOpen((v) => !v)
                  setNewPersonError('')
                }}
              >
                {addPersonOpen ? 'Close' : '+ Add person'}
              </Button>
            </div>
          </div>

          {jobCardKeySet.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200/80 bg-indigo-50/40 px-3 py-2">
              <label htmlFor="assign-jobcard-person" className="text-xs font-semibold text-indigo-950">
                Assign all {jobCardUnits?.length ? 'Job Card' : 'enabled'} works ({jobCardKeySet.size}):
              </label>
              <Select
                id="assign-jobcard-person"
                aria-label="Assign person for all Job Card works"
                value={activeJobCardPerson ?? ''}
                onChange={(e) => {
                  if (e.target.value) assignPersonToJobCardWorks(e.target.value)
                }}
                className="!min-h-9 !w-auto min-w-48 bg-white text-xs font-semibold"
              >
                {activeJobCardPerson === null && <option value="">— Select person —</option>}
                <option value="own">In-house</option>
                {vendorOptions.map((vName) => (
                  <option key={`jc-${vName}`} value={vName}>
                    {vName}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {addPersonOpen && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
              <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-indigo-900">Add new person / job worker</p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <Field label="Person Name" required error={newPersonError}>
                  <Input
                    aria-label="New person name"
                    value={newPersonName}
                    placeholder="e.g. Ravi"
                    onChange={(e) => {
                      setNewPersonName(e.target.value)
                      setNewPersonError('')
                    }}
                  />
                </Field>
                <Field label="Default Process">
                  <Select
                    aria-label="New person process"
                    value={newPersonChargeKey}
                    onChange={(e) => setNewPersonChargeKey(e.target.value)}
                  >
                    {CHARGE_ROWS.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Rate (₹/pc, optional)">
                  <NumInput
                    aria-label="New person rate"
                    value={newPersonRate}
                    placeholder="e.g. 60"
                    onValue={(v) => setNewPersonRate(v)}
                  />
                </Field>
              </div>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setAddPersonOpen(false)
                    setNewPersonError('')
                  }}
                >
                  Cancel
                </Button>
                <Button onClick={saveNewPerson}>Save Person</Button>
              </div>
            </div>
          )}

          {personEditOpen && selectedInList.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-amber-900">
                  Change person for {selectedInList.length} selected charge{selectedInList.length === 1 ? '' : 's'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAddPersonOpen(true)
                    setNewPersonError('')
                  }}
                  className="rounded-full border border-dashed border-indigo-400 bg-white px-2.5 py-0.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  + Add person
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Field label="Done by">
                  <div className="inline-flex w-full rounded-lg border border-slate-300 bg-white p-0.5" role="radiogroup" aria-label="Bulk charge done by">
                    {(
                      [
                        ['own', 'In-house'],
                        ['jobWorker', 'Outside'],
                      ] as const
                    ).map(([mode, txt]) => (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={bulkDoneBy === mode}
                        onClick={() => {
                          setBulkDoneBy(mode)
                          setBulkError('')
                        }}
                        className={cx(
                          'min-h-10 flex-1 rounded-md px-2 text-xs font-semibold transition',
                          bulkDoneBy === mode ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-50',
                        )}
                      >
                        {txt}
                      </button>
                    ))}
                  </div>
                </Field>

                {bulkDoneBy === 'jobWorker' && (
                  <Field label="Person / Job Worker" required>
                    <Combo
                      aria-label="Bulk person or job worker"
                      value={bulkVendor}
                      options={vendorOptions}
                      placeholder="Select or type person name"
                      onValue={(v) => {
                        setBulkVendor(v)
                        setBulkError('')
                      }}
                    />
                  </Field>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {bulkDoneBy === 'jobWorker' ? (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={bulkAutoRate}
                      onChange={(e) => setBulkAutoRate(e.target.checked)}
                      className="size-4 rounded"
                    />
                    Auto-fill each person’s saved rate per process
                  </label>
                ) : (
                  <span className="text-xs text-slate-600">Switches selected charges to In-house (clears vendor).</span>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setPersonEditOpen(false)
                      setBulkError('')
                    }}
                  >
                    Cancel
                  </Button>
                  <Button onClick={applyPersonBulk}>Apply to {selectedInList.length} selected</Button>
                </div>
              </div>
              {bulkError && <p className="mt-2 text-xs font-medium text-red-600">{bulkError}</p>}
            </div>
          )}
        </div>
      )}

      {procs.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-500">
          No charges added. Use + Add charge below to add the charges you need.
        </p>
      ) : (() => {
        const showTotalCol = pieces > 0 || procs.some((x) => x.enabled && x.basis !== 'per_piece' && x.rate > 0)
        const cellInputCls =
          '!min-h-9 !rounded-none !border-0 !bg-transparent !px-2.5 !py-1.5 !text-xs !shadow-none focus:!bg-indigo-50/40 focus:!ring-1 focus:!ring-inset focus:!ring-indigo-500'
        const editable = Boolean(onProcessChange && !disabled)
        const nameColSpan = 1 + (editable ? 1 : 0)
        return (
          <div className="overflow-x-auto md:overflow-visible rounded-lg border border-slate-300 bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600">
                <tr className="border-b border-slate-300">
                  <th className="w-11 border-r border-slate-200 px-2 py-2 font-semibold">S.No</th>
                  <th className="min-w-36 border-r border-slate-200 px-2.5 py-2 font-semibold">Charge</th>
                  {editable && <th className="w-12 border-r border-slate-200 px-2 py-2 text-center font-semibold">Use</th>}
                  <th className="w-24 border-r border-slate-200 px-2.5 py-2 text-right font-semibold">Rate (₹)</th>
                  <th className="w-20 border-r border-slate-200 px-2 py-2 font-semibold">Basis</th>
                  <th className="min-w-44 border-r border-slate-200 px-2.5 py-2 font-semibold">Done By / Person</th>
                  {showTotalCol && <th className="w-28 border-r border-slate-200 px-2.5 py-2 text-right font-semibold">Total</th>}
                  {editable && <th className="w-9 px-1 py-2 text-center" aria-label="Delete" />}
                </tr>
              </thead>
              <tbody>
                {procs.map((proc, idx) => {
                  const key = proc.key
                  const label = chargeLabel(key, proc.label)
                  const isCustom = proc.label !== undefined || !CHARGE_KEYS.includes(key as ChargeKey)
                  const isSel = selectedSet.has(key)
                  const calc = summary.items.find((x) => x.key === key) ?? summary.byKey[key as ChargeKey]
                  const draft = drafts[key]
                  const draftMatches = draft !== undefined && round2(toNum(draft)) === proc.rate
                  const val = draftMatches ? draft : processCharges !== undefined ? (proc.rate ? String(proc.rate) : '') : (value[key as ChargeKey] ?? '')
                  const basisShort = CHARGE_BASES.find((b) => b.value === proc.basis)?.short ?? '/pc'
                  const rowTotal = processCharges !== undefined ? (calc?.total ?? 0) : pieces > 0 ? round2(toNum(val) * pieces) : 0
                  const matchedVr = proc.doneBy === 'jobWorker' && proc.vendor?.trim() ? resolveVendorRate(db, proc.vendor, key, styleContext) : undefined
                  const rateIsSaved = Boolean(matchedVr && matchedVr.rate === proc.rate && matchedVr.basis === proc.basis)
                  return (
                    <tr
                      key={key}
                      className={cx(
                        'border-b border-slate-200 transition',
                        !proc.enabled ? 'bg-slate-50/80 opacity-60' : isSel ? 'bg-indigo-50/40' : 'hover:bg-slate-50/50',
                      )}
                    >
                      <td className="border-r border-slate-200 px-2 py-1.5 font-semibold text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        {editable ? (
                          <input
                            type="text"
                            aria-label={`${label} charge name`}
                            value={proc.label !== undefined ? proc.label : label}
                            onChange={(e) => updProc(key, { label: e.target.value })}
                            placeholder={isCustom ? 'Charge name' : label}
                            className="h-9 w-full border-0 bg-transparent px-2.5 text-xs font-semibold text-slate-900 outline-none focus:bg-indigo-50/40 focus:ring-1 focus:ring-inset focus:ring-indigo-500"
                          />
                        ) : (
                          <label className="block px-2.5 py-2 font-semibold text-slate-800" htmlFor={`charge-${key}`}>
                            {label}
                          </label>
                        )}
                        {calc?.unitMismatch && (
                          <p className="px-2.5 pb-1 text-[11px] font-medium text-red-700">
                            ⚠ {proc.basis === 'per_kg' ? 'KG' : 'Meter'} basis doesn’t match {measure}
                          </p>
                        )}
                      </td>
                      {editable && (
                        <td className="border-r border-slate-200 px-2 py-1.5 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Enable ${label}`}
                            className="size-4"
                            checked={proc.enabled}
                            onChange={(e) => updProc(key, { enabled: e.target.checked })}
                          />
                        </td>
                      )}
                      <td className="border-r border-slate-200 p-0">
                        {disabled ? (
                          <div className="px-2.5 py-2 text-right font-semibold tabular-nums text-slate-900">
                            {proc.enabled ? money(proc.rate) : 'Skipped'}
                          </div>
                        ) : (
                          <NumInput
                            id={`charge-${key}`}
                            aria-label={label}
                            disabled={!proc.enabled}
                            className={`${cellInputCls} text-right font-semibold`}
                            value={val}
                            onValue={(v) => set(key, v)}
                            onBlur={() =>
                              setDrafts((prev) => {
                                if (!(key in prev)) return prev
                                const next = { ...prev }
                                delete next[key]
                                return next
                              })
                            }
                            placeholder="0"
                          />
                        )}
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        {disabled || !onProcessChange ? (
                          <div className="px-2 py-2 text-slate-600">{basisShort}</div>
                        ) : (
                          <select
                            aria-label={`${label} basis`}
                            disabled={!proc.enabled}
                            value={proc.basis}
                            onChange={(e) => updProc(key, { basis: e.target.value as ChargeBasis })}
                            className="h-9 w-full border-0 bg-transparent px-2 text-xs font-semibold text-slate-700 outline-none focus:bg-indigo-50/40"
                          >
                            {CHARGE_BASES.map((b) => (
                              <option key={b.value} value={b.value}>
                                {b.short}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        {disabled ? (
                          <div className="px-2.5 py-2 text-slate-700">
                            {!proc.enabled
                              ? '—'
                              : proc.doneBy === 'jobWorker' && proc.vendor
                                ? `Outside · ${proc.vendor}`
                                : 'In-house'}
                          </div>
                        ) : !onProcessChange || !proc.enabled ? (
                          <div className="px-2.5 py-2 text-slate-400">{proc.enabled ? 'In-house' : 'Skipped'}</div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5 px-2 py-1">
                            <button
                              type="button"
                              onClick={() => updProc(key, { doneBy: proc.doneBy === 'own' ? 'jobWorker' : 'own' })}
                              className={cx(
                                'shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold',
                                proc.doneBy === 'jobWorker' ? 'bg-amber-100 text-amber-800' : 'bg-slate-200/70 text-slate-700',
                              )}
                            >
                              {proc.doneBy === 'jobWorker' ? 'Outside' : 'In-house'}
                            </button>
                            {proc.doneBy === 'jobWorker' && (
                              <div className="min-w-28 flex-1">
                                <Combo
                                  aria-label={`${label} vendor`}
                                  value={proc.vendor ?? ''}
                                  options={vendorOptions}
                                  onValue={(v) => handleVendorChange(proc, v)}
                                  placeholder="Select person"
                                  className="!min-h-7 !rounded !border-slate-200 !bg-white !py-0.5 !pl-2 !pr-7 !text-xs"
                                />
                              </div>
                            )}
                            {proc.doneBy === 'jobWorker' && proc.vendor?.trim() && (
                              rateIsSaved ? (
                                <span className="shrink-0 text-[10px] font-semibold text-emerald-700">✓ Saved</span>
                              ) : proc.rate > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => saveRateForCard(proc)}
                                  className="shrink-0 text-[10px] font-semibold text-indigo-700 hover:underline"
                                >
                                  Save rate
                                </button>
                              ) : null
                            )}
                          </div>
                        )}
                      </td>
                      {showTotalCol && (
                        <td className="border-r border-slate-200 px-2.5 py-1.5 text-right font-semibold tabular-nums text-slate-900">
                          {proc.enabled ? money(rowTotal) : '—'}
                        </td>
                      )}
                      {editable && (
                        <td className="px-1 py-1 text-center">
                          <button
                            type="button"
                            aria-label={`Delete ${label}`}
                            onClick={() => removeProc(key)}
                            className="inline-flex size-6 items-center justify-center rounded text-sm font-bold text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title={`Remove ${label}`}
                          >
                            ×
                          </button>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="border-t border-slate-300 bg-indigo-50/60 font-bold text-indigo-950">
                <tr>
                  <td className="border-r border-slate-200 px-2.5 py-2.5" colSpan={nameColSpan + 1}>
                    Charges total per piece
                  </td>
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right tabular-nums" colSpan={3}>
                    {money(perPcTotal)}/pc
                    {pieces > 0 && !showTotalCol && (
                      <span className="ml-2 text-xs font-semibold text-indigo-800">({money(grandTotal)} total)</span>
                    )}
                  </td>
                  {showTotalCol && (
                    <td className="border-r border-slate-200 px-2.5 py-2.5 text-right tabular-nums text-indigo-800">
                      {money(grandTotal)}
                    </td>
                  )}
                  {editable && <td className="px-1 py-2.5" />}
                </tr>
              </tfoot>
            </table>
          </div>
        )
      })()}
      {onProcessChange && !disabled && (
        <div className="mt-3 space-y-2">
          {deletedStandard.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500">Quick add:</span>
              {deletedStandard.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => addCharge(r)}
                  className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
                >
                  + {r.label}
                </button>
              ))}
            </div>
          )}
          <Button variant="secondary" full className="border-dashed" onClick={() => addCharge()}>
            + Add charge
          </Button>
        </div>
      )}
    </div>
  )
}

/* ---------------- Job work ---------------- */

export function JobWorkerTag({ step, className }: { step?: Step; className?: string }) {
  if (!step || !isJobWork(step)) return null
  const basisShort = CHARGE_BASES.find((b) => b.value === (step.rateBasis ?? 'per_piece'))?.short ?? '/pc'
  return (
    <Badge tone="red" className={className}>
      Job worker: {step.jobWorker}
      {step.rate != null && step.rate > 0 ? ` · ${money(step.rate)}${basisShort}` : ''}
    </Badge>
  )
}

/** Issued 1,000 · Received 850 · Rejected 20 · Pending 130 */
export function JobWorkLine({ step, className }: { step: Step; className?: string }) {
  const w = jobWorkPending(step)
  return (
    <p className={cx('text-sm text-slate-700', className)}>
      Issued <b>{num(w.issued)}</b> · Received <b>{num(w.received)}</b> · Rejected <b>{num(w.rejected)}</b> · Pending{' '}
      <b className={w.pending > 0 ? 'text-red-700' : 'text-emerald-700'}>{num(w.pending)}</b>
    </p>
  )
}

export function ReceiptsTable({ step }: { step: Step }) {
  if (!step.receipts?.length) return <p className="text-sm text-slate-500">No receipts yet.</p>
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-xs uppercase tracking-wide text-slate-500">
        <tr className="border-b border-slate-200">
          <th className="py-1.5 pr-2 font-semibold">Date</th>
          <th className="py-1.5 pr-2 text-right font-semibold">Received</th>
          <th className="py-1.5 pr-2 text-right font-semibold">Rejected</th>
          <th className="py-1.5 font-semibold">Note</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {step.receipts.map((r) => (
          <tr key={r.id}>
            <td className="py-1.5 pr-2">{fmtDate(r.date)}</td>
            <td className="py-1.5 pr-2 text-right font-medium">{num(r.received)}</td>
            <td className="py-1.5 pr-2 text-right">{num(r.rejected)}</td>
            <td className="py-1.5 text-slate-600">{r.note}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Record goods back from a job worker (owner or the stage's unit) */
export function ReceiptModal({ productionId, unit, onClose }: { productionId: string | null; unit: UnitId | null; onClose: () => void }) {
  const { db, recordReceipt } = useData()
  const run = useRun()
  const [f, setF] = useState({ date: todayISO(), received: '', rejected: '', note: '' })
  const [error, setError] = useState('')
  useEffect(() => {
    setF({ date: todayISO(), received: '', rejected: '', note: '' })
    setError('')
  }, [productionId, unit])

  const p = db.productions.find((x) => x.id === productionId)
  const step = p && unit ? stepOf(p, unit) : undefined
  if (!p || !step || !isJobWork(step)) return null
  const w = jobWorkPending(step)
  const rec = toNum(f.received)
  const rej = toNum(f.rejected)

  const save = () => {
    if (rec + rej <= 0) return setError('Enter the received or rejected qty')
    if (rec + rej > w.pending) return setError('More than issued')
    let left = 0
    if (run(() => (left = recordReceipt(p.id, unit!, { date: f.date, received: rec, rejected: rej, note: f.note }).pending), () => `Receipt saved ✓ · ${num(left)} pcs pending`))
      onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Record receipt"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>Save receipt</Button>
        </>
      }
    >
      <p className="mb-1 text-sm text-slate-600">
        {p.no} · {step.issueNo} · <b>{step.jobWorker}</b>
      </p>
      <JobWorkLine step={step} className="mb-4" />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" className="col-span-2">
          <Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        </Field>
        <Field label="Received Qty (pcs)">
          <NumInput
            inputMode="numeric"
            value={f.received}
            onValue={(v) => {
              setF({ ...f, received: v.replace('.', '') })
              setError('')
            }}
          />
        </Field>
        <Field label="Rejected Qty (pcs)">
          <NumInput
            inputMode="numeric"
            value={f.rejected}
            onValue={(v) => {
              setF({ ...f, rejected: v.replace('.', '') })
              setError('')
            }}
          />
        </Field>
        <Field label="Note" className="col-span-2">
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Second lot" />
        </Field>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      <p className="mt-3 text-sm text-slate-600">
        Pending after this: <b>{num(round2(w.pending - rec - rej))}</b> pcs
      </p>
    </Modal>
  )
}

/* ---------------- Fabric balance back to stock (owner) ---------------- */

export function ReturnModal({
  productionId,
  cuttingEntryId,
  onClose,
}: {
  productionId: string | null
  cuttingEntryId?: string | null
  onClose: () => void
}) {
  const { db, returnBalance } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const p = db.productions.find((x) => x.id === productionId)
  const entries = p ? cuttingEntriesOf(p) : []
  const returnableEntries = p ? entries.filter((e) => canReturnBalance(db, p, e.id)) : []
  const [pickedEntryId, setPickedEntryId] = useState('')
  const targetEntry =
    (p && pickedEntryId ? entries.find((e) => e.id === pickedEntryId) : undefined) ??
    (cuttingEntryId ? entries.find((e) => e.id === cuttingEntryId) : undefined) ??
    returnableEntries[0] ??
    entries[0]
  const multiEntry = Boolean(p?.cuttingEntries && p.cuttingEntries.length > 1)
  const r = p ? (multiEntry && targetEntry ? cuttingEntryRawMaterial(db, p, targetEntry) : rawMaterial(db, p)) : null
  const activeMeasure = multiEntry && targetEntry ? targetEntry.measure : (p?.measure ?? 'kg')
  const bal = r ? r.balance : 0
  const leftover = r ? r.reusableLeftover : 0
  const [q, setQ] = useState('')
  const [type, setType] = useState<PieceType>('Lump')
  const [error, setError] = useState('')

  useEffect(() => {
    const defId = cuttingEntryId ?? returnableEntries[0]?.id ?? entries[0]?.id ?? ''
    setPickedEntryId(defId)
    setType('Lump')
    setError('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productionId, cuttingEntryId])

  useEffect(() => {
    setQ(bal > 0 ? String(bal) : '')
    setError('')
  }, [bal, pickedEntryId])

  if (!p) return null
  const save = (andUseInNewProd = false) => {
    const n = toNum(q)
    if (!(n > 0)) return setError('Enter the qty to return')
    if (n > bal + 0.0001) return setError(`Only ${qty(bal, activeMeasure)} left to return`)
    if (
      run(
        () => returnBalance(p.id, n, type, multiEntry && targetEntry ? { cuttingEntryId: targetEntry.id } : undefined),
        `${qty(n, activeMeasure)} returned to Fabric Master (Stock) ✓`,
      )
    ) {
      onClose()
      if (andUseInNewProd) navigate(`/production/new?returnFrom=${encodeURIComponent(p.id)}`)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Return balance to stock"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="secondary" onClick={() => save(false)}>
            Return to stock
          </Button>
          <Button onClick={() => save(true)}>Return &amp; Use in New Production →</Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">
        {p.no} · {(targetEntry?.style ?? p.style).styleName} / {(targetEntry?.style ?? p.style).styleId} · balance{' '}
        <b>{qty(bal, activeMeasure)}</b>
      </p>
      {multiEntry && (
        <div className="mb-3">
          <Field label="Cutting Entry">
            <Select value={targetEntry?.id ?? ''} onChange={(e) => setPickedEntryId(e.target.value)}>
              {entries.map((e) => {
                const em = cuttingEntryRawMaterial(db, p, e)
                return (
                  <option key={e.id} value={e.id}>
                    {e.name} · {e.style.styleName} ({qty(em.balance, e.measure)} balance)
                  </option>
                )
              })}
            </Select>
          </Field>
        </div>
      )}
      {leftover > 0 && leftover < bal && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Quick pick:</span>
          <button
            type="button"
            onClick={() => {
              setQ(String(leftover))
              setError('')
            }}
            className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            Cut leftover ({qty(leftover, activeMeasure)}
            {activeMeasure === 'kg' ? ` · ${Math.round(leftover * 1000)} g` : ''})
          </button>
          <button
            type="button"
            onClick={() => {
              setQ(String(bal))
              setError('')
            }}
            className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Full balance ({qty(bal, activeMeasure)})
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={`Qty (${activeMeasure})`} required error={error}>
          <NumInput
            value={q}
            onValue={(v) => {
              setQ(v)
              setError('')
            }}
          />
        </Field>
        <Field label="Type">
          <Segmented
            className="flex w-full"
            value={type}
            onChange={setType}
            options={[
              { value: 'Lump', label: 'Lump' },
              { value: 'Roll', label: 'Roll' },
            ]}
          />
        </Field>
      </div>
      <p className="mt-3 text-sm text-slate-500">
        It goes back into Fabric Master (Stock) as an Available piece in <b>{activeMeasure.toUpperCase()}</b>, at{' '}
        {multiEntry && targetEntry ? `${targetEntry.name}’s` : 'this production’s'} average rate, marked “Balance from {p.no}”.
      </p>
    </Modal>
  )
}

/* ---------------- Packed pieces by colour & size (Packing) ---------------- */

export interface GridDraft {
  colours: string[]
  sizes: string[]
  /** `${colourIndex}:${sizeIndex}` → pcs as typed */
  cells: Record<string, string>
}

export const emptyGrid = (sizes: string[]): GridDraft => ({ colours: [''], sizes: sizes.length ? sizes : [''], cells: {} })

export function gridFromDraft(g: GridDraft): PackedCell[] {
  const out: PackedCell[] = []
  g.colours.forEach((colour, ci) =>
    g.sizes.forEach((size, si) => {
      const pcs = toNum(g.cells[`${ci}:${si}`] ?? '')
      if (pcs > 0) out.push({ colour: colour.trim(), size: size.trim(), pcs })
    }),
  )
  return out
}

export function draftFromGrid(grid: PackedCell[]): GridDraft {
  const colours = [...new Set(grid.map((c) => c.colour))]
  const sizes = sortSizes([...new Set(grid.map((c) => c.size))])
  const cells: Record<string, string> = {}
  for (const c of grid) cells[`${colours.indexOf(c.colour)}:${sizes.indexOf(c.size)}`] = String(c.pcs)
  return { colours, sizes, cells }
}

export function PackedGridEditor({ value, onChange, prodQty }: { value: GridDraft; onChange: (g: GridDraft) => void; prodQty: string }) {
  const cell = (ci: number, si: number) => value.cells[`${ci}:${si}`] ?? ''
  const rowTotal = (ci: number) => value.sizes.reduce((s, _, si) => s + toNum(cell(ci, si)), 0)
  const colTotal = (si: number) => value.colours.reduce((s, _, ci) => s + toNum(cell(ci, si)), 0)
  const grand = gridTotal(gridFromDraft(value))
  const want = toNum(prodQty)

  /** remove row/column ci/si and shift the cell keys */
  const dropRow = (drop: number) => {
    const cells: Record<string, string> = {}
    for (const [k, v] of Object.entries(value.cells)) {
      const [ci, si] = k.split(':').map(Number)
      if (ci !== drop) cells[`${ci > drop ? ci - 1 : ci}:${si}`] = v
    }
    onChange({ ...value, colours: value.colours.filter((_, i) => i !== drop), cells })
  }
  const dropCol = (drop: number) => {
    const cells: Record<string, string> = {}
    for (const [k, v] of Object.entries(value.cells)) {
      const [ci, si] = k.split(':').map(Number)
      if (si !== drop) cells[`${ci}:${si > drop ? si - 1 : si}`] = v
    }
    onChange({ ...value, sizes: value.sizes.filter((_, i) => i !== drop), cells })
  }

  return (
    <div>
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="min-w-max border-separate border-spacing-1 text-sm sm:w-full">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 w-28 min-w-28 bg-white text-left text-xs font-semibold uppercase tracking-wide text-slate-500 sm:min-w-36">Colour \ Size</th>
              {value.sizes.map((size, si) => (
                <th key={si} className="w-16 sm:w-20">
                  <div className="flex items-center gap-0.5">
                    <Input
                      aria-label={`Size ${si + 1}`}
                      value={size}
                      placeholder="Size"
                      className="min-h-9 px-1.5 text-center text-sm font-semibold"
                      onChange={(e) => onChange({ ...value, sizes: value.sizes.map((s, i) => (i === si ? e.target.value : s)) })}
                    />
                    {value.sizes.length > 1 && (
                      <button type="button" aria-label={`Remove size ${size}`} className="px-1 text-slate-400 hover:text-red-600" onClick={() => dropCol(si)}>
                        ×
                      </button>
                    )}
                  </div>
                </th>
              ))}
              <th className="w-16 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">Total</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {value.colours.map((colour, ci) => (
              <tr key={ci}>
                <td className="sticky left-0 z-10 bg-white">
                  <Combo
                    aria-label={`Colour ${ci + 1}`}
                    value={colour}
                    options={COLOURS}
                    placeholder="e.g. Black"
                    className="min-h-10"
                    onValue={(v) => onChange({ ...value, colours: value.colours.map((c, i) => (i === ci ? v : c)) })}
                  />
                </td>
                {value.sizes.map((_, si) => (
                  <td key={si}>
                    <NumInput
                      aria-label={`${colour || 'Colour'} size ${value.sizes[si]} pieces`}
                      inputMode="numeric"
                      value={cell(ci, si)}
                      className="min-h-10 px-1.5 text-center"
                      onValue={(v) => onChange({ ...value, cells: { ...value.cells, [`${ci}:${si}`]: v.replace('.', '') } })}
                    />
                  </td>
                ))}
                <td className="text-right font-semibold">{num(rowTotal(ci))}</td>
                <td>
                  {value.colours.length > 1 && (
                    <button type="button" aria-label="Remove colour" className="px-1 text-lg text-slate-400 hover:text-red-600" onClick={() => dropRow(ci)}>
                      ×
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="text-slate-700">
              <td className="sticky left-0 z-10 bg-white text-xs font-semibold uppercase tracking-wide text-slate-500">Total</td>
              {value.sizes.map((_, si) => (
                <td key={si} className="text-center font-semibold">
                  {num(colTotal(si))}
                </td>
              ))}
              <td className="text-right text-base font-bold text-slate-900">{num(grand)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="secondary" className="min-h-10 border-dashed text-sm" onClick={() => onChange({ ...value, colours: [...value.colours, ''] })}>
          + Add colour
        </Button>
        <Button variant="secondary" className="min-h-10 border-dashed text-sm" onClick={() => onChange({ ...value, sizes: [...value.sizes, ''] })}>
          + Add size
        </Button>
      </div>
      <div className="mt-3">
        {!prodQty.trim() ? (
          <Badge tone="grey">Enter Cutting Quantity above</Badge>
        ) : round2(grand) === round2(want) ? (
          <Badge tone="green">✓ Total {num(grand)} = Cutting Quantity</Badge>
        ) : (
          <Badge tone="red">
            Colour &amp; size total {num(grand)} ≠ Cutting Quantity {num(want)}
          </Badge>
        )}
      </div>
    </div>
  )
}

/** Read-only colour × size table */
export function PackedGridView({ grid }: { grid?: PackedCell[] }) {
  if (!grid?.length) return <p className="text-sm text-slate-500">No colour &amp; size entered.</p>
  const colours = [...new Set(grid.map((c) => c.colour))]
  const sizes = sortSizes([...new Set(grid.map((c) => c.size))])
  const at = (c: string, s: string) => grid.filter((x) => x.colour === c && x.size === s).reduce((t, x) => t + x.pcs, 0)
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max text-sm">
        <thead className="text-xs uppercase tracking-wide text-slate-500">
          <tr className="border-b border-slate-200">
            <th className="py-1.5 pr-3 text-left font-semibold">Colour</th>
            {sizes.map((s) => (
              <th key={s} className="px-2 py-1.5 text-right font-semibold">
                {s}
              </th>
            ))}
            <th className="py-1.5 pl-2 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {colours.map((c) => (
            <tr key={c}>
              <td className="py-1.5 pr-3 font-medium">{c}</td>
              {sizes.map((s) => (
                <td key={s} className="px-2 py-1.5 text-right">
                  {num(at(c, s))}
                </td>
              ))}
              <td className="py-1.5 pl-2 text-right font-semibold">{num(sizes.reduce((t, s) => t + at(c, s), 0))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-200 font-bold">
            <td className="py-1.5 pr-3">Total</td>
            {sizes.map((s) => (
              <td key={s} className="px-2 py-1.5 text-right">
                {num(colours.reduce((t, c) => t + at(c, s), 0))}
              </td>
            ))}
            <td className="py-1.5 pl-2 text-right">{num(gridTotal(grid))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

/** Extra details of a stage for the owner/unit views: job work line, receipts, packed grid, pending reason */
export function StageExtras({ step }: { step: Step }) {
  return (
    <>
      {isJobWork(step) && (
        <div className="mt-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <JobWorkerTag step={step} />
          </div>
          <JobWorkLine step={step} className="mb-2" />
          <ReceiptsTable step={step} />
          {step.pendingReason && (
            <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
              <b>Confirmed with pieces pending:</b> {step.pendingReason}
            </p>
          )}
        </div>
      )}
      {step.unit === 'packing' && step.packedGrid && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold text-slate-800">Packed pieces by colour &amp; size</p>
          <PackedGridView grid={step.packedGrid} />
        </div>
      )}
    </>
  )
}
