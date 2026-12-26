import { useMemo, useState } from 'react'
import { uid } from '../data/api'
import { calcCuttingColourSummary, parseLaySizeRatios, summarizeColourCuttings, type PieceRow } from '../data/derived'
import { num } from '../data/format'
import type { CuttingColourEntry, CuttingColourRow, LayMarkingGridItem, PieceType } from '../data/types'
import { formatLayMarkingGrid } from './LayMarkingGrid'
import { FabricSwatch } from './shared'
import { Badge, Button, Input } from './ui'

const cleanDecimal = (raw: string) => {
  const s = raw.replace(/[^0-9.]/g, '')
  const dot = s.indexOf('.')
  return dot === -1 ? s : s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '')
}

const BISCUIT_LAY_SIZE = 'M/3, L/3, XL/3, 2XL/3'

function pieceColourOf(r: PieceRow): string {
  const fab = r.inward.fabrics.find((f) => f.id === r.piece.fabricId)
  return (r.piece.colour || fab?.colour || '').trim()
}

function pieceFabricNameOf(r: PieceRow): string {
  return r.inward.fabrics.find((f) => f.id === r.piece.fabricId)?.name ?? ''
}

function makeRollRow(
  weightKg = 0,
  laySize = '',
  layAvgKg = '',
  layQty = '',
  extra: Partial<CuttingColourRow> = {},
): CuttingColourRow {
  return {
    id: uid(),
    weightKg,
    pieceType: 'Roll',
    laySize,
    layAvgKg,
    layQty,
    ...extra,
  }
}

function makeColourGroup(colour: string, rows: CuttingColourRow[]): CuttingColourEntry {
  const first = rows[0]
  return {
    id: uid(),
    colour,
    rows,
    rolls: rows.map((r) => ({ id: r.id, weightKg: r.weightKg ?? 0, layQty: Number(r.layQty) || 0 })),
    laySize: first?.laySize ?? '',
    layAvgKg: first?.layAvgKg ?? '',
    layQtyOverride: String(rows.reduce((s, r) => s + (Number(r.layQty) || 0), 0) || ''),
    balanceDisposition: 'wastage',
  }
}

export function buildSampleFourColours(): CuttingColourEntry[] {
  return [
    makeColourGroup('Biscuit', [
      makeRollRow(25.02, BISCUIT_LAY_SIZE, '3.20', '6'),
      makeRollRow(25.6, BISCUIT_LAY_SIZE, '3.20', '8'),
      makeRollRow(25.4, BISCUIT_LAY_SIZE, '3.20', '8'),
      makeRollRow(25.4, BISCUIT_LAY_SIZE, '3.20', '8'),
      makeRollRow(26.2, BISCUIT_LAY_SIZE, '3.20', '9'),
    ]),
    makeColourGroup('Black', [
      makeRollRow(26.0),
      makeRollRow(25.2),
      makeRollRow(26.2),
      makeRollRow(25.5),
      makeRollRow(25.4),
    ]),
    makeColourGroup('Airforce', [
      makeRollRow(26.4),
      makeRollRow(26.0),
      makeRollRow(24.8),
      makeRollRow(24.4),
      makeRollRow(25.9),
    ]),
    makeColourGroup('Mehendi', [
      makeRollRow(25.8),
      makeRollRow(24.4),
      makeRollRow(26.6),
      makeRollRow(29.5),
      makeRollRow(26.7),
      makeRollRow(28.9),
      makeRollRow(26.8),
      makeRollRow(24.8),
    ]),
  ]
}

export function stripEmptyCuttingRows(entries: CuttingColourEntry[]): CuttingColourEntry[] {
  return entries.map((e) => {
    if (!e.rows || e.rows.length <= 1) return e
    const filled = e.rows.filter(
      (r) => (r.weightKg ?? 0) > 0 || r.layAvgKg.trim() !== '' || r.layQty.trim() !== '',
    )
    const rows = filled.length > 0 ? filled : [e.rows[0]]
    return {
      ...e,
      rows,
      rolls: rows.map((r) => ({ id: r.id, weightKg: r.weightKg ?? 0, layQty: Number(r.layQty) || 0 })),
    }
  })
}

export function buildColourCuttingsFromPieces(
  pieces: PieceRow[],
  assignedColour = '',
  unitLaySize = '',
): CuttingColourEntry[] {
  const byColour = new Map<string, { colour: string; rows: CuttingColourRow[] }>()
  for (const r of pieces) {
    const col = pieceColourOf(r) || assignedColour.trim() || 'Default'
    const key = col.toLowerCase()
    const row = makeRollRow(r.takenQty, unitLaySize, '', '', {
      pieceId: r.piece.id,
      fabricName: pieceFabricNameOf(r),
      pieceType: r.piece.type,
      unit: r.piece.unit,
      rate: r.rate,
      inwardNo: r.inward.no,
      parcelNo: r.piece.parcelNo,
      remarks: r.piece.remarks,
    })
    const existing = byColour.get(key)
    if (existing) existing.rows.push(row)
    else byColour.set(key, { colour: col, rows: [row] })
  }
  return [...byColour.values()].map((g) => makeColourGroup(g.colour, g.rows))
}

function getEntryRows(entry: CuttingColourEntry): CuttingColourRow[] {
  if (entry.rows && entry.rows.length > 0) return entry.rows
  if (entry.rolls.length > 0) {
    return entry.rolls.map((roll) => ({
      id: roll.id,
      weightKg: roll.weightKg,
      pieceType: 'Roll' as PieceType,
      laySize: entry.laySize,
      layAvgKg: entry.layAvgKg,
      layQty: roll.layQty ? String(roll.layQty) : '',
    }))
  }
  return [
    {
      id: `${entry.id}_r1`,
      weightKg: entry.totalFabricWeightKg ?? 0,
      pieceType: 'Roll',
      laySize: entry.laySize,
      layAvgKg: entry.layAvgKg,
      layQty: entry.layQtyOverride ?? '',
    },
  ]
}

export function ColourCuttingPanel({
  entries,
  pieces,
  colourImages,
  assignedColour = '',
  unitLaySize = '',
  unitMeasure = 'kg',
  readOnlyOwnerValues = false,
  ownerLayGrid,
  ownerColourLayAvgs,
  onUnitLaySizeChange,
  onChange,
  onSaveColourImage,
}: {
  entries: CuttingColourEntry[]
  pieces: PieceRow[]
  colourImages: Record<string, string>
  assignedColour?: string
  unitLaySize?: string
  unitMeasure?: 'kg' | 'm'
  readOnlyOwnerValues?: boolean
  ownerLayGrid?: LayMarkingGridItem[]
  ownerColourLayAvgs?: Record<string, string>
  onUnitLaySizeChange: (nextSize: string) => void
  onChange: (next: CuttingColourEntry[]) => void
  onSaveColourImage: (colour: string, url: string) => void
}) {
  const [editingColourId, setEditingColourId] = useState<string | null>(null)
  const unitLower = unitMeasure === 'm' ? 'm' : 'kg'
  const unitUpper = unitMeasure === 'm' ? 'M' : 'KG'
  const ownerGridStr = formatLayMarkingGrid(ownerLayGrid)
  const effectiveUnitLaySize = useMemo(() => {
    if (ownerGridStr) return ownerGridStr
    if (unitLaySize.trim()) return unitLaySize
    for (const e of entries) {
      const firstRowSize = e.rows?.find((r) => r.laySize.trim())?.laySize.trim()
      if (firstRowSize) return firstRowSize
      if (e.laySize.trim()) return e.laySize.trim()
    }
    return ''
  }, [ownerGridStr, unitLaySize, entries])

  const unitPiecesPerLay = useMemo(
    () => parseLaySizeRatios(effectiveUnitLaySize).reduce((s, r) => s + r.perLay, 0),
    [effectiveUnitLaySize],
  )

  const resolveOwnerAvg = (colour: string): string => {
    if (!ownerColourLayAvgs) return ''
    const k = colour.trim().toLowerCase()
    return ownerColourLayAvgs[k] || ownerColourLayAvgs.default || ''
  }

  /** Returns entry with owner-configured lay size / lay avg injected so live math & submit always use them. */
  const withOwnerDefaults = (entry: CuttingColourEntry): CuttingColourEntry => {
    const ownerAvg = resolveOwnerAvg(entry.colour)
    const sizeVal = ownerGridStr || effectiveUnitLaySize || entry.laySize
    const rows = getEntryRows(entry).map((r) => ({
      ...r,
      laySize: ownerGridStr || r.laySize || sizeVal,
      layAvgKg: (readOnlyOwnerValues && ownerAvg) ? ownerAvg : (r.layAvgKg || ownerAvg || entry.layAvgKg),
    }))
    return {
      ...entry,
      rows,
      laySize: sizeVal,
      layAvgKg: (readOnlyOwnerValues && ownerAvg) ? ownerAvg : (entry.layAvgKg || ownerAvg),
    }
  }

  const effectiveEntries = useMemo(
    () => entries.map((e) => withOwnerDefaults(e)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, ownerGridStr, effectiveUnitLaySize, ownerColourLayAvgs, readOnlyOwnerValues],
  )

  const combined = useMemo(() => summarizeColourCuttings(effectiveEntries), [effectiveEntries])
  const totalRollCount = useMemo(
    () =>
      entries.reduce((s, e) => {
        const rows = getEntryRows(e)
        const nonEmpty = rows.filter(
          (r) => (r.weightKg ?? 0) > 0 || r.layAvgKg.trim() !== '' || r.layQty.trim() !== '',
        )
        return s + (nonEmpty.length > 0 ? nonEmpty.length : rows.length)
      }, 0),
    [entries],
  )

  const syncLegacyFields = (
    entry: CuttingColourEntry,
    rows: CuttingColourRow[],
    sizeOverride?: string,
    avgOverride?: string,
  ): CuttingColourEntry => {
    const sizeVal = sizeOverride !== undefined ? sizeOverride : effectiveUnitLaySize
    const avgVal = avgOverride !== undefined ? avgOverride : entry.layAvgKg || rows.find((r) => r.layAvgKg.trim())?.layAvgKg || ''
    const nextRows = rows.map((r) => ({
      ...r,
      laySize: sizeOverride !== undefined ? sizeVal : r.laySize || sizeVal,
      layAvgKg: avgOverride !== undefined ? avgVal : r.layAvgKg || avgVal,
    }))
    return {
      ...entry,
      rows: nextRows,
      rolls: nextRows.map((r) => ({ id: r.id, weightKg: r.weightKg ?? 0, layQty: Number(r.layQty) || 0 })),
      laySize: sizeVal || nextRows.map((r) => r.laySize.trim()).filter(Boolean).join(', '),
      layAvgKg: avgVal,
      layQtyOverride: String(nextRows.reduce((s, r) => s + (Number(r.layQty) || 0), 0) || ''),
    }
  }

  const emitEntries = (next: CuttingColourEntry[]) => {
    onChange(next.map((e) => withOwnerDefaults(e)))
  }

  const handleUnitSizeInput = (nextSize: string) => {
    onUnitLaySizeChange(nextSize)
    if (entries.length > 0) {
      emitEntries(entries.map((e) => syncLegacyFields(e, getEntryRows(e), nextSize)))
    }
  }

  const addColour = () => {
    const defaultCol = entries.length === 0 && assignedColour.trim() ? assignedColour.trim() : `Colour ${entries.length + 1}`
    emitEntries([...entries, makeColourGroup(defaultCol, [makeRollRow(0, effectiveUnitLaySize)])])
  }

  const deleteColour = (id: string) => {
    emitEntries(entries.filter((e) => e.id !== id))
  }

  const updateColourName = (id: string, colour: string) => {
    emitEntries(entries.map((e) => (e.id === id ? { ...e, colour } : e)))
  }

  const addRollRow = (colourId: string) => {
    let newRowId = ''
    emitEntries(
      entries.map((e) => {
        if (e.id !== colourId) return e
        const colAvg = resolveOwnerAvg(e.colour) || e.layAvgKg || getEntryRows(e).find((r) => r.layAvgKg.trim())?.layAvgKg || ''
        const newRow = makeRollRow(0, effectiveUnitLaySize, colAvg)
        newRowId = newRow.id
        return syncLegacyFields(e, [...getEntryRows(e), newRow])
      }),
    )
    setTimeout(() => newRowId && document.getElementById(`roll-wt-${newRowId}`)?.focus(), 0)
  }

  const updateRow = (
    colourId: string,
    rowId: string,
    patch: Partial<Pick<CuttingColourRow, 'weightKg' | 'pieceType' | 'laySize' | 'layAvgKg' | 'layQty'>>,
  ) => {
    emitEntries(
      entries.map((e) => {
        if (e.id !== colourId) return e
        const colAvg = resolveOwnerAvg(e.colour) || e.layAvgKg || getEntryRows(e).find((r) => r.layAvgKg.trim())?.layAvgKg || ''
        const rows = getEntryRows(e).map((r) =>
          r.id === rowId ? { ...r, laySize: r.laySize || effectiveUnitLaySize, layAvgKg: r.layAvgKg || colAvg, ...patch } : r,
        )
        return syncLegacyFields(e, rows)
      }),
    )
  }

  const updateColourLayAvg = (colourId: string, rawVal: string) => {
    const nextAvg = cleanDecimal(rawVal)
    emitEntries(
      entries.map((e) => (e.id === colourId ? syncLegacyFields(e, getEntryRows(e), undefined, nextAvg) : e)),
    )
  }

  const deleteRow = (colourId: string, rowId: string) => {
    emitEntries(
      entries.map((e) => {
        if (e.id !== colourId) return e
        const filtered = getEntryRows(e).filter((r) => r.id !== rowId)
        return syncLegacyFields(e, filtered.length > 0 ? filtered : [makeRollRow(0, effectiveUnitLaySize)])
      }),
    )
  }

  const loadSample = () => {
    const sample = buildSampleFourColours().map((e) => ({
      ...e,
      laySize: BISCUIT_LAY_SIZE,
      rows: (e.rows ?? []).map((r) => ({ ...r, laySize: BISCUIT_LAY_SIZE })),
    }))
    onUnitLaySizeChange(BISCUIT_LAY_SIZE)
    onChange(sample)
  }

  return (
    <div className="space-y-3">
      {/* Top Unit-Level Lay Marking Size + Actions Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-900">Fabric Roll Details ({totalRollCount})</span>
          <span className="text-slate-300">|</span>
          <label htmlFor="unit-lay-size" className="text-xs font-semibold text-slate-600">
            Lay Marking QTY (Owner):
          </label>
          {readOnlyOwnerValues && ownerGridStr ? (
            <span className="rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-bold text-indigo-800">
              {ownerGridStr} 🔒
            </span>
          ) : (
            <input
              id="unit-lay-size"
              type="text"
              readOnly={readOnlyOwnerValues}
              value={effectiveUnitLaySize}
              onChange={(e) => handleUnitSizeInput(e.target.value)}
              placeholder="e.g. M/3, L/3, XL/3"
              className="h-7 w-52 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 read-only:bg-slate-100 read-only:text-slate-700"
            />
          )}
          {unitPiecesPerLay > 0 && (
            <Badge tone="indigo">{unitPiecesPerLay} pcs/lay</Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {pieces.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              className="!min-h-7 !px-2.5 text-[11px]"
              onClick={() => onChange(buildColourCuttingsFromPieces(pieces, assignedColour, effectiveUnitLaySize))}
            >
              Reset from Allocated Rolls
            </Button>
          )}
          <Button type="button" variant="secondary" className="!min-h-7 !px-2.5 text-[11px]" onClick={addColour}>
            + Add Colour
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="!min-h-7 !px-2.5 text-[11px]"
            onClick={loadSample}
          >
            Load 4 Sample Colours
          </Button>
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-4 text-center">
          <p className="text-xs font-medium text-slate-700">No fabric roll groups loaded yet.</p>
          <div className="mt-2.5 flex flex-wrap justify-center gap-2">
            {pieces.length > 0 && (
              <Button type="button" className="!min-h-7 !px-2.5 text-xs" onClick={() => onChange(buildColourCuttingsFromPieces(pieces, assignedColour, effectiveUnitLaySize))}>
                Load Allocated Rolls ({pieces.length})
              </Button>
            )}
            <Button type="button" variant="secondary" className="!min-h-7 !px-2.5 text-xs" onClick={addColour}>
              + Add Colour
            </Button>
            <Button type="button" variant="secondary" className="!min-h-7 !px-2.5 text-xs" onClick={loadSample}>
              Load 4 Sample Colours
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {effectiveEntries.map((entry, gIdx) => {
            const sum = calcCuttingColourSummary(entry)
            const rawRows = getEntryRows(entry)
            const imgKey = entry.colour.trim().toLowerCase()
            const img = colourImages[imgKey]

            return (
              <div key={entry.id} className="rounded-lg border border-slate-200 bg-slate-50/40 p-2">
                {/* Compact Colour Header */}
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 pb-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <FabricSwatch
                      colour={entry.colour}
                      image={img}
                      size="sm"
                      showLabel={false}
                      onUpload={(url) => onSaveColourImage(entry.colour, url)}
                      onClear={img ? () => onSaveColourImage(entry.colour, '') : undefined}
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900">{gIdx + 1}.</span>
                      {editingColourId === entry.id ? (
                        <div className="flex items-center gap-1">
                          <div className="w-32">
                            <Input
                              value={entry.colour}
                              placeholder="Colour"
                              className="!min-h-7 !px-2 !text-xs font-bold"
                              autoFocus
                              onBlur={() => setEditingColourId(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') setEditingColourId(null)
                              }}
                              onChange={(e) => updateColourName(entry.id, e.target.value)}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditingColourId(null)}
                            className="text-[11px] font-semibold text-indigo-700 hover:underline"
                          >
                            Done
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-bold text-slate-900">
                            {entry.colour.trim() || assignedColour.trim() || `Colour ${gIdx + 1}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingColourId(entry.id)}
                            title="Rename colour"
                            className="rounded px-1 py-0.5 text-[10px] font-medium text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                          >
                            Edit
                          </button>
                        </div>
                      )}
                      <span className="text-[11px] font-semibold text-slate-500">
                        · {(() => {
                          const active = rawRows.filter(
                            (r) => (r.weightKg ?? 0) > 0 || r.layAvgKg.trim() !== '' || r.layQty.trim() !== '',
                          )
                          const cnt = active.length > 0 ? active.length : rawRows.length
                          return `${cnt} ${cnt === 1 ? 'Roll' : 'Rolls'}`
                        })()}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(() => {
                      const colKey = entry.colour.trim().toLowerCase()
                      const ownerAvg = ownerColourLayAvgs?.[colKey] || ownerColourLayAvgs?.default || ''
                      const avgLocked = readOnlyOwnerValues && Boolean(ownerAvg)
                      const shownAvg = avgLocked ? ownerAvg : (entry.layAvgKg || rawRows.find((r) => r.layAvgKg.trim())?.layAvgKg || '')
                      return (
                        <>
                          <label htmlFor={`col-avg-${entry.id}`} className="text-[11px] font-semibold text-slate-600">
                            Lay Marking AVG ({unitLower}){avgLocked ? ' 🔒' : ''}:
                          </label>
                          <input
                            id={`col-avg-${entry.id}`}
                            type="text"
                            inputMode="decimal"
                            readOnly={avgLocked}
                            value={shownAvg}
                            placeholder="0.00"
                            className="h-7 w-20 rounded border border-slate-300 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 read-only:border-indigo-200 read-only:bg-indigo-50 read-only:text-indigo-800"
                            onChange={(e) => !avgLocked && updateColourLayAvg(entry.id, e.target.value)}
                          />
                        </>
                      )
                    })()}
                    <div
                      className="inline-flex rounded border border-slate-200 bg-white p-0.5 text-[10px] font-semibold"
                      title="Treat remaining fabric after cutting as Reusable End Bits (returnable / reusable) or Scrap Wastage"
                    >
                      {(
                        [
                          ['balance', 'End Bits'],
                          ['wastage', 'Scrap'],
                        ] as const
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() =>
                            emitEntries(entries.map((e) => (e.id === entry.id ? { ...e, balanceDisposition: mode } : e)))
                          }
                          className={`rounded px-1.5 py-0.5 transition ${
                            (entry.balanceDisposition ?? 'wastage') === mode
                              ? mode === 'wastage'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold tabular-nums text-emerald-700">
                      {sum.totalFabricWeight.toFixed(3)} {unitUpper}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      className="!min-h-7 !px-2 text-[11px]"
                      onClick={() => addRollRow(entry.id)}
                    >
                      + Add Roll
                    </Button>
                    {entries.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteColour(entry.id)}
                        className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {sum.exceedsFabric && (
                  <div className="mb-1.5 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">
                    Validation warning: {sum.colour} consumed ({sum.consumedQty.toFixed(3)} kg) exceeds available {sum.totalFabricWeight.toFixed(3)} kg by {Math.abs(sum.rawBalanceDiff).toFixed(3)} kg.
                  </div>
                )}

                {/* 8 Required Columns in Exact Order:
                    1. Roll Weight | 2. Lay Marking QTY | 3. Lay Marking AVG | 4. 1 Pc Avg
                    5. Lay QTY | 6. Cutting Quantity | 7. Consumed Fabric | 8. Balance */}
                <div className="overflow-x-auto rounded border border-slate-300 bg-white">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-600">
                      <tr className="border-b border-slate-300">
                        <th className="min-w-36 whitespace-nowrap border-r border-slate-300 px-2 py-1.5 text-right font-semibold">Roll Weight ({unitLower})</th>
                        <th className="min-w-28 whitespace-nowrap border-r border-slate-200 px-2 py-1.5 font-semibold">Lay Marking QTY</th>
                        <th className="w-24 whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right font-semibold">Lay Marking AVG</th>
                        <th className="w-20 whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right font-semibold">1 Pc Avg</th>
                        <th className="w-20 whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right font-semibold">Lay QTY</th>
                        <th className="w-24 whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right font-semibold">Cutting Quantity</th>
                        <th className="w-24 whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right font-semibold">Consumed Fabric</th>
                        <th className="w-28 whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right font-semibold">Balance</th>
                        <th className="w-6 px-0.5 py-1.5 text-center" aria-label="Delete" />
                      </tr>
                    </thead>
                    <tbody>
                      {rawRows.map((row, rIdx) => {
                        const calc = sum.rows[rIdx]
                        const colKey = entry.colour.trim().toLowerCase()
                        const ownerAvg = ownerColourLayAvgs?.[colKey] || ownerColourLayAvgs?.default || ''
                        const rowAvgDisplay = ownerAvg || row.layAvgKg || entry.layAvgKg || '—'
                        const rowLayMarkDisplay = ownerGridStr || row.laySize || effectiveUnitLaySize || '—'
                        const onEnterLast = (e: React.KeyboardEvent<HTMLInputElement>) => {
                          if (e.key === 'Enter' && rIdx === rawRows.length - 1 && ((row.weightKg ?? 0) > 0 || row.layQty.trim() !== '')) {
                            e.preventDefault()
                            addRollRow(entry.id)
                          }
                        }
                        const balMode = (entry.balanceDisposition ?? 'wastage') === 'balance' ? 'End Bit' : 'Scrap'
                        return (
                          <tr key={row.id} className="border-b border-slate-200 hover:bg-slate-50/50">
                            <td className="border-r border-slate-300 p-0">
                              <div className="flex items-center justify-between gap-1 px-1.5">
                                <span className="truncate text-[10px] font-medium text-slate-500" title={row.fabricName ? `${row.fabricName} · ${row.inwardNo ?? ''}` : `Roll ${rIdx + 1}`}>
                                  R{rIdx + 1}{row.fabricName ? ` · ${row.pieceType || 'Roll'}` : ''}
                                </span>
                                <input
                                  id={`roll-wt-${row.id}`}
                                  type="text"
                                  inputMode="decimal"
                                  value={row.weightKg ? String(row.weightKg) : ''}
                                  placeholder="0.000"
                                  className="h-7 w-20 border-0 bg-transparent px-1 text-right text-[11px] font-bold tabular-nums text-slate-900 outline-none focus:bg-indigo-50/40 focus:ring-1 focus:ring-inset focus:ring-indigo-500"
                                  onChange={(e) => {
                                    const v = cleanDecimal(e.target.value)
                                    updateRow(entry.id, row.id, {
                                      weightKg: v.trim() === '' ? 0 : Math.max(0, Number(v) || 0),
                                    })
                                  }}
                                  onKeyDown={onEnterLast}
                                />
                              </div>
                            </td>
                            <td className="whitespace-nowrap border-r border-slate-200 bg-slate-50/40 px-2 py-0.5 text-[10px] font-semibold text-slate-700" title="Owner-configured lay marking size quantities">
                              {rowLayMarkDisplay}
                            </td>
                            <td className="whitespace-nowrap border-r border-slate-200 bg-slate-50/40 px-2 py-0.5 text-right font-semibold tabular-nums text-indigo-800" title="Owner-entered lay marking average">
                              {rowAvgDisplay}
                            </td>
                            <td className="whitespace-nowrap border-r border-slate-200 px-2 py-0.5 text-right font-semibold tabular-nums text-indigo-700">
                              {calc && calc.hasLayAvg && calc.prodQty > 0
                                ? unitMeasure === 'm'
                                  ? `${calc.onePieceAvgKg.toFixed(3)} m`
                                  : `${calc.onePieceAvgGrams.toFixed(2)} g`
                                : '—'}
                            </td>
                            <td className="border-r border-slate-200 p-0">
                              <input
                                id={`cut-qty-${row.id}`}
                                type="text"
                                inputMode="decimal"
                                value={row.layQty}
                                placeholder="0"
                                className="h-7 w-full border-0 bg-transparent px-2 text-right text-[11px] font-semibold tabular-nums text-slate-900 outline-none focus:bg-indigo-50/40 focus:ring-1 focus:ring-inset focus:ring-indigo-500"
                                onChange={(e) => updateRow(entry.id, row.id, { layQty: cleanDecimal(e.target.value) })}
                                onKeyDown={onEnterLast}
                              />
                            </td>
                            <td className="whitespace-nowrap border-r border-slate-200 px-2 py-0.5 text-right font-bold tabular-nums text-slate-900">
                              {calc && calc.prodQty > 0 ? `${num(calc.prodQty)} pcs` : '—'}
                            </td>
                            <td className="whitespace-nowrap border-r border-slate-200 px-2 py-0.5 text-right font-semibold tabular-nums text-slate-900">
                              {calc && calc.hasLayAvg && calc.consumedQty > 0 ? `${calc.consumedQty.toFixed(3)} ${unitLower}` : '—'}
                            </td>
                            <td
                              className={`whitespace-nowrap border-r border-slate-200 px-2 py-0.5 text-right font-semibold tabular-nums ${
                                !calc || !calc.hasLayAvg || !(calc.consumedQty > 0)
                                  ? 'text-slate-400'
                                  : calc.wastageKg < 0
                                    ? 'text-red-600'
                                    : (entry.balanceDisposition ?? 'wastage') === 'balance'
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                              }`}
                            >
                              {!calc || !calc.hasLayAvg || !(calc.consumedQty > 0)
                                ? '—'
                                : `${calc.wastageKg.toFixed(3)} ${unitLower} (${balMode})`}
                            </td>
                            <td className="px-1 py-0.5 text-center">
                              <button
                                type="button"
                                onClick={() => deleteRow(entry.id, row.id)}
                                title="Delete roll row"
                                className="inline-flex size-5 items-center justify-center rounded text-xs font-bold text-slate-400 hover:bg-red-50 hover:text-red-600"
                              >
                                ×
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                    <tfoot className="border-t border-slate-300 bg-slate-50 font-bold text-slate-900">
                      <tr>
                        <td className="whitespace-nowrap border-r border-slate-300 px-2 py-1.5 text-right tabular-nums text-emerald-700">
                          {sum.totalFabricWeight.toFixed(3)} {unitUpper}
                        </td>
                        <td className="border-r border-slate-200 px-2 py-1.5 text-[10px] font-medium text-slate-600">
                          {sum.colour}{sum.piecesPerLay > 0 ? ` · ${sum.piecesPerLay}/lay` : ''}
                        </td>
                        <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right tabular-nums text-indigo-800">
                          {sum.hasLayAvg ? sum.layAvgKg.toFixed(2) : '—'}
                        </td>
                        <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right tabular-nums text-indigo-700">
                          {sum.onePieceAvgGrams > 0
                            ? unitMeasure === 'm'
                              ? `${sum.onePieceAvgKg.toFixed(3)} m`
                              : `${sum.onePieceAvgGrams.toFixed(2)} g`
                            : '—'}
                        </td>
                        <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right tabular-nums">
                          {sum.layQty > 0 ? num(sum.layQty) : '—'}
                        </td>
                        <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right tabular-nums">
                          {sum.prodQty > 0 ? `${num(sum.prodQty)} pcs` : '—'}
                        </td>
                        <td className={`whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right tabular-nums ${sum.exceedsFabric ? 'text-red-600' : ''}`}>
                          {sum.consumedQty > 0 ? `${sum.consumedQty.toFixed(3)} ${unitLower}` : '—'}
                        </td>
                        <td className={`whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right tabular-nums ${sum.exceedsFabric ? 'text-red-600' : 'text-emerald-700'}`}>
                          {!(sum.consumedQty > 0)
                            ? '—'
                            : sum.exceedsFabric
                              ? `-${Math.abs(sum.rawBalanceDiff).toFixed(3)} ${unitLower}`
                              : `${sum.balanceOrWastage.toFixed(3)} ${unitLower}`}
                        </td>
                        <td className="px-1 py-1.5" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )
          })}

          {/* Compact Overall Footer Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-bold">
              <span>
                Overall {unitUpper}: <span className="text-emerald-700">{combined.totalFabricWeight.toFixed(3)} {unitUpper}</span>
              </span>
              <span className="text-slate-700">Lay QTY: {num(combined.totalLayQty)}</span>
              <span className="text-indigo-700">
                1-Pc Avg: {combined.overallOnePieceGrams > 0 ? (unitMeasure === 'm' ? `${combined.overallOnePieceKg.toFixed(3)} m` : `${combined.overallOnePieceGrams.toFixed(2)} g`) : '—'}
              </span>
              <span className="text-slate-900">Cutting Quantity: {num(combined.totalProdQty)} pieces</span>
              <span className="text-slate-900">Consumed: {combined.totalConsumedQty.toFixed(3)} {unitLower}</span>
              <span className="text-emerald-700">Balance (End Bits / Scrap): {combined.totalBalanceWastage.toFixed(3)} {unitLower}</span>
            </div>
            {combined.anyExceedsFabric && <Badge tone="red">Check over-consumption warning</Badge>}
          </div>
        </div>
      )}
    </div>
  )
}
