// Shared pieces for the 5 controls: charges, job work, packed grid, fabric return.
import { useEffect, useState } from 'react'
import { BOM_ITEMS, BOM_UNIT_CONVERSIONS, BOM_UNITS, CHARGE_BASES, CHARGE_ROWS, COLOURS, emptyProcessCharges, SIZE_GROUP_TEMPLATES } from '../data/constants'
import { bomPerPiece, bomRowAmount, chargesPerPiece, gridTotal, isJobWork, jobWorkPending, processChargesSummary, rawMaterial, sortSizes, stepOf, withUsed } from '../data/derived'
import { fmtDate, money, num, qty, round2, toNum, todayISO } from '../data/format'
import { useData } from '../data/store'
import type { BomRow, ChargeBasis, ChargeKey, Charges, Measure, PackedCell, PieceType, ProcessChargeConfig, SizeGroup, Step, UnitId } from '../data/types'
import { Badge, Button, Combo, cx, Field, Input, Modal, NumInput, Segmented, Select, useRun } from './ui'

/* ---------------- Per-piece BOM editor (Style page, New Production, Production detail) ---------------- */

export interface BomDraft {
  id: string
  item: string
  qtyPerPiece: string
  unit: string
  rate: string
  consumeUnit: string
  conversionFactor: string
  availableStock: string
}

export const toBomDraft = (rows: BomRow[] = []): BomDraft[] =>
  rows.map((b) => ({
    id: b.id,
    item: b.item,
    qtyPerPiece: b.qtyPerPiece ? String(b.qtyPerPiece) : '',
    unit: b.unit || 'pcs',
    rate: b.rate ? String(b.rate) : '',
    consumeUnit: b.consumeUnit ?? b.unit ?? 'pcs',
    conversionFactor: b.conversionFactor ? String(b.conversionFactor) : '',
    availableStock: b.availableStock != null ? String(b.availableStock) : '',
  }))

export const fromBomDraft = (rows: BomDraft[]): BomRow[] =>
  rows
    .filter((b) => b.item.trim())
    .map((b) => {
      const unit = b.unit.trim() || 'pcs'
      const consumeUnit = b.consumeUnit.trim() || unit
      const factor = toNum(b.conversionFactor)
      const avail = b.availableStock.trim() === '' ? undefined : toNum(b.availableStock)
      return {
        id: b.id,
        item: b.item.trim(),
        qtyPerPiece: toNum(b.qtyPerPiece),
        unit,
        rate: toNum(b.rate),
        ...(consumeUnit !== unit ? { consumeUnit } : {}),
        ...(factor > 0 && factor !== 1 ? { conversionFactor: factor } : {}),
        ...(avail != null ? { availableStock: avail } : {}),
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
  const parsedRows = value.map((r) => ({
    qtyPerPiece: toNum(r.qtyPerPiece),
    rate: toNum(r.rate),
    unit: r.unit.trim() || 'pcs',
    consumeUnit: r.consumeUnit.trim() || r.unit.trim() || 'pcs',
    conversionFactor: toNum(r.conversionFactor) || undefined,
  }))
  const perPc = bomPerPiece(parsedRows)

  const upd = (id: string, patch: Partial<BomDraft>) => onChange(value.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  const calcFactor = (consumeUnit: string, rateUnit: string) => {
    const cu = consumeUnit.trim().toLowerCase()
    const ru = rateUnit.trim().toLowerCase()
    if (cu === ru) return ''
    if ((cu === 'pcs' || cu === 'piece' || cu === 'pieces') && BOM_UNIT_CONVERSIONS[ru]) {
      return String(BOM_UNIT_CONVERSIONS[ru])
    }
    if ((cu === 'g' || cu === 'gram' || cu === 'grams') && ru === 'kg') return '1000'
    return undefined
  }

  const handleUnitChange = (row: BomDraft, nextRateUnit: string, nextConsumeUnit = row.consumeUnit) => {
    const f = calcFactor(nextConsumeUnit, nextRateUnit)
    upd(row.id, { unit: nextRateUnit, consumeUnit: nextConsumeUnit, conversionFactor: f !== undefined ? f : row.conversionFactor })
  }

  const handleItemChange = (row: BomDraft, itemName: string) => {
    const mat = materials.find((m) => m.name.toLowerCase() === itemName.trim().toLowerCase())
    if (!mat) return upd(row.id, { item: itemName })
    const f = calcFactor(row.consumeUnit || mat.unit, mat.unit)
    upd(row.id, {
      item: itemName,
      unit: mat.unit,
      rate: String(mat.rate),
      ...(row.consumeUnit ? {} : { consumeUnit: mat.unit }),
      ...(f !== undefined ? { conversionFactor: f } : {}),
      ...(mat.stockQty != null ? { availableStock: String(mat.stockQty) } : {}),
    })
  }

  if (disabled) {
    return value.length === 0 ? (
      <p className="text-sm text-slate-500">No BOM items.</p>
    ) : (
      <div>
        <ul className="divide-y divide-slate-100">
          {value.map((b) => {
            const amt = bomRowAmount({
              qtyPerPiece: toNum(b.qtyPerPiece),
              rate: toNum(b.rate),
              unit: b.unit || 'pcs',
              consumeUnit: b.consumeUnit || b.unit || 'pcs',
              conversionFactor: toNum(b.conversionFactor) || undefined,
            })
            const cu = b.consumeUnit || b.unit || 'pcs'
            return (
              <li key={b.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>
                  <b>{b.item}</b> · {num(toNum(b.qtyPerPiece))} {cu}/pc × {money(toNum(b.rate))}/{b.unit || 'pcs'}
                  {cu !== (b.unit || 'pcs') && toNum(b.conversionFactor) > 1 && (
                    <span className="ml-1 text-xs text-slate-500">({num(toNum(b.conversionFactor))} {cu}/{b.unit})</span>
                  )}
                </span>
                <span className="text-right font-semibold whitespace-nowrap">
                  {money(amt)}/pc
                  {pieces > 0 && <span className="block text-xs font-normal text-slate-500">{money(round2(amt * pieces))} total</span>}
                </span>
              </li>
            )
          })}
        </ul>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-indigo-50 px-3 py-2.5">
          <span className="text-sm font-medium text-indigo-900">BOM total per piece</span>
          <span className="text-base font-bold text-indigo-950">
            {money(perPc)}/pc
            {pieces > 0 && <span className="ml-2 text-sm font-semibold text-indigo-800">({money(round2(perPc * pieces))} total)</span>}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div>
      {value.length === 0 && <p className="mb-3 text-sm text-slate-500">No items yet. Add buttons, thread, collar fusing, labels…</p>}
      <div className="space-y-3">
        {value.map((b, i) => {
          const cu = b.consumeUnit.trim() || b.unit.trim() || 'pcs'
          const ru = b.unit.trim() || 'pcs'
          const factorNum = toNum(b.conversionFactor) || (cu.toLowerCase() === 'pcs' ? (BOM_UNIT_CONVERSIONS[ru.toLowerCase()] ?? 1) : 1)
          const amtPc = bomRowAmount({
            qtyPerPiece: toNum(b.qtyPerPiece),
            rate: toNum(b.rate),
            unit: ru,
            consumeUnit: cu,
            conversionFactor: factorNum,
          })
          const showConv = cu.toLowerCase() !== ru.toLowerCase()
          const needStock = pieces > 0 ? round2((toNum(b.qtyPerPiece) / (factorNum || 1)) * pieces) : 0
          const avail = b.availableStock.trim() !== '' ? toNum(b.availableStock) : null
          return (
            <div key={b.id} className="rounded-lg border border-slate-200 p-3 md:border-slate-200/80 md:bg-slate-50/40">
              <div className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(10rem,2fr)_5.5rem_6rem_6rem_6rem_6rem_2.5rem] md:items-end">
                <Field label="Item" className="col-span-2 md:col-span-1">
                  <Combo value={b.item} options={bomItems} onValue={(v) => handleItemChange(b, v)} placeholder={`Item ${i + 1}`} />
                </Field>
                <Field label="Qty / pc">
                  <NumInput value={b.qtyPerPiece} onValue={(v) => upd(b.id, { qtyPerPiece: v })} placeholder="0" />
                </Field>
                <Field label="Use Unit">
                  <Combo value={b.consumeUnit} options={bomUnits} onValue={(v) => handleUnitChange(b, b.unit, v)} />
                </Field>
                <Field label="Rate Unit">
                  <Combo value={b.unit} options={bomUnits} onValue={(v) => handleUnitChange(b, v, b.consumeUnit)} />
                </Field>
                <Field label={`Rate (₹/${ru})`}>
                  <NumInput value={b.rate} onValue={(v) => upd(b.id, { rate: v })} placeholder="0" />
                </Field>
                <div className="flex flex-col justify-center md:items-end md:pb-2">
                  <span className="text-xs font-medium text-slate-500 md:hidden">Amount / pc</span>
                  <span className="text-sm font-bold whitespace-nowrap text-slate-900">{money(amtPc)}/pc</span>
                  {pieces > 0 && <span className="text-xs text-slate-500">{money(round2(amtPc * pieces))}</span>}
                </div>
                <div className="flex items-end justify-end">
                  <Button
                    variant="danger"
                    aria-label={`Remove item ${i + 1}`}
                    className="w-full md:w-11 md:px-0"
                    onClick={() => onChange(value.filter((r) => r.id !== b.id))}
                  >
                    <span className="md:hidden">Remove</span>
                    <span className="hidden text-xl md:inline">×</span>
                  </Button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                {showConv && (
                  <label className="inline-flex items-center gap-1.5">
                    <span>1 {ru} =</span>
                    <NumInput
                      aria-label={`Conversion factor for ${b.item || 'item'}`}
                      className="!min-h-7 !w-16 bg-white px-1.5 text-center text-xs font-semibold"
                      value={b.conversionFactor || (factorNum > 1 ? String(factorNum) : '')}
                      placeholder={String(factorNum)}
                      onValue={(v) => upd(b.id, { conversionFactor: v })}
                    />
                    <span>{cu}</span>
                  </label>
                )}
                <label className="inline-flex items-center gap-1.5">
                  <span>Stock ({ru}):</span>
                  <NumInput
                    aria-label={`Stock available for ${b.item || 'item'}`}
                    className="!min-h-7 !w-20 bg-white px-1.5 text-right text-xs"
                    value={b.availableStock}
                    placeholder="opt."
                    onValue={(v) => upd(b.id, { availableStock: v })}
                  />
                </label>
                {pieces > 0 && (
                  <span className={cx(avail != null && avail < needStock ? 'font-semibold text-red-700' : 'text-slate-500')}>
                    Required: <b>{num(needStock)} {ru}</b>
                    {avail != null && avail < needStock && ` (short by ${num(round2(needStock - avail))})`}
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <Button
        variant="secondary"
        full
        className="mt-3 border-dashed"
        onClick={() =>
          onChange([
            ...value,
            { id: newId(), item: '', qtyPerPiece: '', unit: 'pcs', consumeUnit: 'pcs', conversionFactor: '', availableStock: '', rate: '' },
          ])
        }
      >
        + Add item
      </Button>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-indigo-50 px-3 py-2.5">
        <span className="text-sm font-medium text-indigo-900">BOM total per piece</span>
        <span className="text-base font-bold text-indigo-950">
          {money(perPc)}/pc
          {pieces > 0 && <span className="ml-2 text-sm font-semibold text-indigo-800">({money(round2(perPc * pieces))} total)</span>}
        </span>
      </div>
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
  disabled,
}: {
  value: ChargesDraft
  onChange: (v: ChargesDraft) => void
  processCharges?: ProcessChargeConfig[]
  onProcessChange?: (v: ProcessChargeConfig[]) => void
  measure?: Measure
  fabricQty?: number
  pieces?: number
  disabled?: boolean
}) {
  const flatCharges = fromChargesDraft(value)
  const procs = processCharges?.length ? processCharges : emptyProcessCharges(flatCharges)
  const set = (k: ChargeKey, v: string) => {
    onChange({ ...value, [k]: v })
    if (onProcessChange) {
      const rate = round2(toNum(v))
      onProcessChange(procs.map((p) => (p.key === k ? { ...p, rate } : p)))
    }
  }
  const updProc = (k: ChargeKey, patch: Partial<ProcessChargeConfig>) => {
    if (!onProcessChange) return
    const next = procs.map((p) => (p.key === k ? { ...p, ...patch } : p))
    onProcessChange(next)
    if (patch.basis === 'per_piece' || patch.enabled !== undefined) {
      const item = next.find((x) => x.key === k)!
      onChange({ ...value, [k]: item.enabled && item.basis === 'per_piece' && item.rate > 0 ? String(item.rate) : '' })
    }
  }

  const summary = processChargesSummary({ charges: flatCharges, processCharges, measure }, pieces, fabricQty)
  const perPcTotal = processCharges?.length ? summary.perPiece : chargesPerPiece(flatCharges)
  const grandTotal = processCharges?.length ? summary.total : round2(perPcTotal * pieces)

  return (
    <div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {CHARGE_ROWS.map(({ key, label }) => {
          const proc = procs.find((x) => x.key === key)!
          const calc = summary.byKey[key]
          const val = processCharges?.length ? (proc.rate ? String(proc.rate) : '') : (value[key] ?? '')
          const basisShort = CHARGE_BASES.find((b) => b.value === proc.basis)?.short ?? '/pc'
          const rowTotal = processCharges?.length ? calc.total : pieces > 0 ? round2(toNum(val) * pieces) : 0
          return (
            <div
              key={key}
              className={cx(
                'flex flex-col justify-between gap-2 rounded-lg border p-3',
                proc.enabled ? 'border-slate-200/80 bg-slate-50/60' : 'border-slate-200/50 bg-slate-100/60 opacity-60',
              )}
            >
              <div className="flex items-start justify-between gap-1.5">
                <label className="text-xs font-semibold leading-snug text-slate-800 sm:text-sm" htmlFor={`charge-${key}`}>
                  {label}
                </label>
                {onProcessChange && !disabled && (
                  <input
                    type="checkbox"
                    aria-label={`Enable ${label}`}
                    className="mt-0.5 size-4 shrink-0"
                    checked={proc.enabled}
                    onChange={(e) => updProc(key, { enabled: e.target.checked })}
                  />
                )}
              </div>
              <div className="space-y-1.5">
                {disabled ? (
                  <div className="text-sm font-semibold whitespace-nowrap text-slate-900">
                    {proc.enabled ? `${money(proc.rate)}${basisShort}` : 'Skipped'}
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-1">
                      <span className="shrink-0 text-xs font-medium text-slate-400">₹</span>
                      <NumInput
                        id={`charge-${key}`}
                        aria-label={label}
                        disabled={!proc.enabled}
                        className="!min-h-9 min-w-0 flex-1 bg-white px-2 text-right text-sm font-semibold"
                        value={val}
                        onValue={(v) => set(key, v)}
                        placeholder="0"
                      />
                      {onProcessChange ? (
                        <Select
                          aria-label={`${label} basis`}
                          disabled={!proc.enabled}
                          value={proc.basis}
                          onChange={(e) => updProc(key, { basis: e.target.value as ChargeBasis })}
                          className="!min-h-9 !w-auto shrink-0 px-1.5 text-xs font-semibold"
                        >
                          {CHARGE_BASES.map((b) => (
                            <option key={b.value} value={b.value}>
                              {b.short}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <span className="shrink-0 text-xs text-slate-500">/pc</span>
                      )}
                    </div>
                    {onProcessChange && proc.enabled && (
                      <div className="flex items-center justify-between gap-1 text-[11px] text-slate-600">
                        <button
                          type="button"
                          onClick={() => updProc(key, { doneBy: proc.doneBy === 'own' ? 'jobWorker' : 'own' })}
                          className={cx(
                            'rounded px-1.5 py-0.5 font-semibold',
                            proc.doneBy === 'jobWorker' ? 'bg-amber-100 text-amber-800' : 'bg-slate-200/70 text-slate-700',
                          )}
                        >
                          {proc.doneBy === 'jobWorker' ? 'Outside' : 'In-house'}
                        </button>
                        {proc.doneBy === 'jobWorker' && (
                          <input
                            type="text"
                            aria-label={`${label} vendor`}
                            value={proc.vendor ?? ''}
                            onChange={(e) => updProc(key, { vendor: e.target.value })}
                            placeholder="Vendor"
                            className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px]"
                          />
                        )}
                      </div>
                    )}
                  </>
                )}
                {calc.unitMismatch && (
                  <p className="text-[11px] font-medium text-red-700">⚠ {proc.basis === 'per_kg' ? 'KG' : 'Meter'} basis doesn’t match {measure}</p>
                )}
                {(pieces > 0 || (proc.basis !== 'per_piece' && proc.rate > 0 && proc.enabled)) && (
                  <div className="flex items-center justify-between gap-1 border-t border-slate-200/70 pt-1.5 text-xs text-slate-500">
                    <span>
                      {proc.basis === 'per_piece'
                        ? `× ${num(pieces)} pcs`
                        : proc.basis === 'per_kg'
                          ? `${num(fabricQty)} kg`
                          : proc.basis === 'per_m'
                            ? `${num(fabricQty)} m`
                            : proc.basis === 'per_design'
                              ? 'Per design'
                              : 'Per batch'}
                    </span>
                    <b className="whitespace-nowrap text-slate-800">{money(rowTotal)}</b>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-indigo-50 px-3 py-2.5">
        <span className="text-sm font-medium text-indigo-900">Charges total per piece</span>
        <span className="text-base font-bold text-indigo-950">
          {money(perPcTotal)}/pc
          {pieces > 0 && <span className="ml-2 text-sm font-semibold text-indigo-800">({money(grandTotal)} total)</span>}
        </span>
      </div>
    </div>
  )
}

/* ---------------- Configurable Size Groups Editor (Style Master & New Production) ---------------- */

export function SizeGroupsEditor({
  value,
  onChange,
  measure,
  newId,
}: {
  value: SizeGroup[]
  onChange: (groups: SizeGroup[]) => void
  measure: Measure
  newId: () => string
}) {
  const u = measure === 'kg' ? 'kg' : 'm'
  const addTemplate = (tpl: { label: string; sizes: string[] }) => {
    if (value.some((g) => g.label.toLowerCase() === tpl.label.toLowerCase())) return
    onChange([...value, { id: newId(), label: tpl.label, sizes: tpl.sizes, fabricPerPiece: 0 }])
  }
  const addCustom = () => onChange([...value, { id: newId(), label: '', sizes: [], fabricPerPiece: 0 }])
  const upd = (id: string, patch: Partial<SizeGroup>) => onChange(value.map((g) => (g.id === id ? { ...g, ...patch } : g)))

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-slate-500">Quick add:</span>
        {SIZE_GROUP_TEMPLATES.map((tpl) => {
          const added = value.some((g) => g.label.toLowerCase() === tpl.label.toLowerCase())
          return (
            <button
              key={tpl.label}
              type="button"
              disabled={added}
              onClick={() => addTemplate(tpl)}
              className={cx(
                'rounded-full border px-2.5 py-1 text-xs font-semibold transition',
                added ? 'border-indigo-200 bg-indigo-50 text-indigo-400' : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400 hover:text-indigo-700',
              )}
            >
              + {tpl.label}
            </button>
          )
        })}
        <button
          type="button"
          onClick={addCustom}
          className="rounded-full border border-dashed border-indigo-400 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
        >
          + Custom group
        </button>
      </div>

      {value.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-500">
          No size groups configured yet. Tap a preset above (e.g. 20/22/24, S, M, L, XL, 2XL-5XL) or add a custom size group.
        </p>
      ) : (
        <div className="space-y-2">
          {value.map((g, idx) => (
            <div key={g.id} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 sm:grid-cols-[1fr_1.4fr_8rem_7rem_2.5rem] sm:items-end">
              <Field label="Group Label">
                <Input value={g.label} placeholder={`Group ${idx + 1}`} onChange={(e) => upd(g.id, { label: e.target.value })} />
              </Field>
              <Field label="Sizes (comma or / separated)">
                <Input
                  value={g.sizes.join(', ')}
                  placeholder="e.g. 20, 22, 24"
                  onChange={(e) =>
                    upd(g.id, {
                      sizes: e.target.value
                        .split(/[,/]+/)
                        .map((x) => x.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </Field>
              <Field label={`Fabric / pc (${u})`}>
                <NumInput
                  value={g.fabricPerPiece ? String(g.fabricPerPiece) : ''}
                  placeholder="e.g. 1.25"
                  onValue={(v) => upd(g.id, { fabricPerPiece: toNum(v) })}
                />
              </Field>
              <Field label="Group Rate ₹">
                <NumInput
                  value={g.makingRate ? String(g.makingRate) : ''}
                  placeholder="opt."
                  onValue={(v) => upd(g.id, { makingRate: v.trim() === '' ? undefined : toNum(v) })}
                />
              </Field>
              <button
                type="button"
                aria-label="Remove size group"
                onClick={() => onChange(value.filter((x) => x.id !== g.id))}
                className="grid size-11 place-items-center rounded-lg text-xl text-slate-400 hover:bg-red-50 hover:text-red-600"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------------- Job work ---------------- */

export function JobWorkerTag({ step, className }: { step?: Step; className?: string }) {
  if (!step || !isJobWork(step)) return null
  return (
    <Badge tone="red" className={className}>
      Job worker: {step.jobWorker}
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

export function ReturnModal({ productionId, onClose }: { productionId: string | null; onClose: () => void }) {
  const { db, returnBalance } = useData()
  const run = useRun()
  const p = db.productions.find((x) => x.id === productionId)
  const bal = p ? rawMaterial(db, p).balance : 0
  const [q, setQ] = useState('')
  const [type, setType] = useState<PieceType>('Lump')
  const [error, setError] = useState('')
  useEffect(() => {
    setQ(bal > 0 ? String(bal) : '')
    setType('Lump')
    setError('')
  }, [productionId, bal])

  if (!p) return null
  const save = () => {
    const n = toNum(q)
    if (!(n > 0)) return setError('Enter the qty to return')
    if (n > bal) return setError(`Only ${qty(bal, p.measure)} left to return`)
    if (run(() => returnBalance(p.id, n, type), `${qty(n, p.measure)} returned to Fabric Master (Stock) ✓`)) onClose()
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
          <Button onClick={save}>Return to stock</Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">
        {p.no} · {p.style.styleName} / {p.style.styleId} · balance <b>{qty(bal, p.measure)}</b>
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={`Qty (${p.measure})`} required error={error}>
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
      <p className="mt-3 text-sm text-slate-500">It goes back into Fabric Master (Stock) as an Available piece, at this production’s average rate, marked “Balance from {p.no}”.</p>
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
          <Badge tone="grey">Enter Production QTY above</Badge>
        ) : round2(grand) === round2(want) ? (
          <Badge tone="green">✓ Total {num(grand)} = Production QTY</Badge>
        ) : (
          <Badge tone="red">
            Colour &amp; size total {num(grand)} ≠ Production QTY {num(want)}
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
