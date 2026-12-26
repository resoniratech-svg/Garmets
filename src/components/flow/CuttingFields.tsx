import { useMemo } from 'react'
import { CHARGE_ROWS, COLOURS } from '../../data/constants'
import { bomRowAmount, piecesPerLay, styleCode, withUsed } from '../../data/derived'
import { blankStyle, snapshotOf, type CuttingInput } from '../../data/flowApi'
import { money, num, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { Cutting, Measure, StyleMaster } from '../../data/types'
import { uid } from '../../data/api'
import { Button, Combo, cx, Field, inputCls, NumInput, Select } from '../ui'

/* ---------- Draft ---------- */

export interface GridCol {
  id: string
  size: string
  value: string
  group: string
}

export interface BomLineDraft {
  id: string
  item: string
  qty: string
  unit: string
  rate: string
}

export interface CuttingDraft {
  colour: string
  styleId: string
  snapshot: Cutting['styleSnapshot']
  grid: GridCol[]
  useGroups: boolean
  layMarkingAvg: string
  fabricToUse: string
  bom: BomLineDraft[]
  charges: Record<string, string>
  personId: string
  isEndBits?: boolean
}

const s = (n: number | undefined) => (n ? String(n) : '')

export function toCuttingDraft(c?: Cutting): CuttingDraft {
  const groupOf = (size: string) => c?.sizeGroups?.find((g) => g.sizes.includes(size))?.name ?? ''
  return {
    colour: c?.colour ?? '',
    styleId: c?.styleId ?? '',
    snapshot: c?.styleSnapshot ?? blankStyle(),
    grid: c?.sizeGrid.length ? c.sizeGrid.map((g) => ({ id: uid(), size: g.size, value: String(g.value), group: groupOf(g.size) })) : [],
    useGroups: !!c?.sizeGroups?.length,
    layMarkingAvg: s(c?.layMarkingAvg),
    fabricToUse: s(c?.fabricToUse),
    bom: (c?.bom ?? []).map((b) => ({ id: b.id, item: b.item, qty: s(b.qtyPerPiece), unit: b.unit, rate: s(b.rate) })),
    charges: Object.fromEntries(CHARGE_ROWS.map(({ key }) => [key, s(c?.charges[key])])),
    personId: c?.personId ?? '',
    ...(c?.isEndBits ? { isEndBits: true } : {}),
  }
}

export function fromCuttingDraft(d: CuttingDraft): CuttingInput {
  const grid = d.grid.filter((g) => g.size.trim()).map((g) => ({ size: g.size.trim(), value: Math.round(toNum(g.value)) }))
  const groups = new Map<string, string[]>()
  if (d.useGroups)
    for (const g of d.grid) {
      if (!g.size.trim() || !g.group.trim()) continue
      groups.set(g.group.trim(), [...(groups.get(g.group.trim()) ?? []), g.size.trim()])
    }
  return {
    colour: d.colour,
    styleId: d.styleId,
    styleSnapshot: d.snapshot,
    sizeGrid: grid,
    sizeGroups: [...groups.entries()].map(([name, sizes]) => ({ name, sizes })),
    layMarkingAvg: toNum(d.layMarkingAvg),
    fabricToUse: toNum(d.fabricToUse) || undefined,
    bom: d.bom.filter((b) => b.item.trim()).map((b) => ({ id: b.id, item: b.item.trim(), qtyPerPiece: toNum(b.qty), unit: b.unit.trim() || 'pcs', rate: toNum(b.rate) })),
    charges: Object.fromEntries(CHARGE_ROWS.map(({ key }) => [key, toNum(d.charges[key] ?? '')])) as CuttingInput['charges'],
    personId: d.personId,
    ...(d.isEndBits ? { isEndBits: true } : {}),
  }
}

/* ---------- Size box grid ---------- */

export const QUICK_SIZES: { label: string; sizes: string[]; group?: string }[] = [
  { label: 'S–XL', sizes: ['S', 'M', 'L', 'XL'] },
  { label: 'M–2XL', sizes: ['M', 'L', 'XL', '2XL'] },
  { label: '28–36', sizes: ['28', '30', '32', '34', '36'] },
  { label: '20–36 (Boys)', sizes: ['20', '22', '24', '26', '28', '30', '32', '34', '36'], group: 'Boys' },
  { label: 'S–6XL (Men)', sizes: ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL'], group: 'Men' },
]

const cellCls = 'h-12 w-full min-w-16 rounded-md border border-slate-300 bg-white px-1 text-center text-base font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200'

/** Top row: size (text). Bottom row: value (whole number). Scrolls sideways inside its own box. */
export function SizeBoxGrid({
  value,
  onChange,
  useGroups,
  onUseGroups,
}: {
  value: GridCol[]
  onChange: (cols: GridCol[]) => void
  useGroups: boolean
  onUseGroups: (v: boolean) => void
}) {
  const patch = (id: string, p: Partial<GridCol>) => onChange(value.map((c) => (c.id === id ? { ...c, ...p } : c)))
  const quick = (q: (typeof QUICK_SIZES)[number]) => {
    onChange(q.sizes.map((size, i) => ({ id: value[i]?.id ?? uid(), size, value: value[i]?.value ?? '', group: q.group ?? value[i]?.group ?? '' })))
    if (q.group) onUseGroups(true)
  }
  const perLay = piecesPerLay(value.map((c) => ({ size: c.size, value: toNum(c.value) })))
  const groupNames = withUsed(['Boys', 'Men'], value.map((c) => c.group))
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {QUICK_SIZES.map((q) => (
          <button key={q.label} type="button" onClick={() => quick(q)} className="min-h-9 rounded-full border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            {q.label}
          </button>
        ))}
      </div>
      <div className="max-w-full overflow-x-auto overscroll-x-contain rounded-lg border border-slate-300 bg-slate-50 p-2" data-testid="size-grid">
        <table className="border-separate border-spacing-1">
          <tbody>
            <tr>
              <th scope="row" className="sticky left-0 z-10 bg-slate-50 pr-1 text-left text-xs font-semibold text-slate-500">Size</th>
              {value.map((c, i) => (
                <td key={c.id} className="relative">
                  <input aria-label={`Size ${i + 1}`} className={cellCls} value={c.size} onChange={(e) => patch(c.id, { size: e.target.value.toUpperCase() })} />
                  <button
                    type="button"
                    aria-label={`Remove size ${c.size || i + 1}`}
                    onClick={() => onChange(value.filter((x) => x.id !== c.id))}
                    className="absolute -top-1 -right-1 grid size-6 place-items-center rounded-full border border-slate-300 bg-white text-sm leading-none text-slate-500 hover:text-red-600"
                  >
                    ×
                  </button>
                </td>
              ))}
              <td rowSpan={useGroups ? 3 : 2} className="align-middle">
                <button type="button" onClick={() => onChange([...value, { id: uid(), size: '', value: '', group: '' }])} className="h-12 min-w-24 rounded-md border border-dashed border-indigo-400 px-2 text-sm font-semibold whitespace-nowrap text-indigo-700 hover:bg-indigo-50">
                  + add size
                </button>
              </td>
            </tr>
            <tr>
              <th scope="row" className="sticky left-0 z-10 bg-slate-50 pr-1 text-left text-xs font-semibold text-slate-500">Value</th>
              {value.map((c, i) => (
                <td key={c.id}>
                  <input
                    aria-label={`Value ${c.size || i + 1}`}
                    inputMode="numeric"
                    className={cellCls}
                    value={c.value}
                    onChange={(e) => patch(c.id, { value: e.target.value.replace(/[^0-9]/g, '') })}
                  />
                </td>
              ))}
            </tr>
            {useGroups && (
              <tr>
                <th scope="row" className="sticky left-0 z-10 bg-slate-50 pr-1 text-left text-xs font-semibold text-slate-500">Group</th>
                {value.map((c, i) => (
                  <td key={c.id}>
                    <select aria-label={`Group of ${c.size || i + 1}`} className={cx(cellCls, 'text-sm font-medium')} value={c.group} onChange={(e) => patch(c.id, { group: e.target.value })}>
                      <option value="">—</option>
                      {groupNames.map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                    </select>
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-base font-semibold text-slate-900" data-testid="pieces-per-lay">
          Pieces per lay = {perLay}
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" className="size-5 accent-indigo-600" checked={useGroups} onChange={(e) => onUseGroups(e.target.checked)} />
          Size groups (Boys / Men)
        </label>
      </div>
    </div>
  )
}

/** Read-only size grid (cutting master, prints) */
export function SizeGridView({ grid, groups }: { grid: { size: string; value: number }[]; groups?: { name: string; sizes: string[] }[] }) {
  if (!grid.length) return <span className="text-sm text-slate-400">No sizes yet</span>
  return (
    <div className="min-w-0">
      <div className="max-w-full overflow-x-auto rounded-lg border border-slate-300">
        <table className="text-center text-sm">
          <tbody>
            <tr className="bg-slate-50">
              {grid.map((g) => (
                <th key={g.size} className="min-w-14 border-r border-slate-200 px-3 py-2 font-bold text-slate-900 last:border-r-0">
                  {g.size}
                </th>
              ))}
            </tr>
            <tr>
              {grid.map((g) => (
                <td key={g.size} className="border-t border-r border-slate-200 px-3 py-2 font-semibold text-slate-800 last:border-r-0">
                  {g.value}
                </td>
              ))}
            </tr>
            {!!groups?.length && (
              <tr>
                {grid.map((g) => (
                  <td key={g.size} className="border-t border-r border-slate-200 px-2 py-1 text-xs text-slate-500 last:border-r-0">
                    {groups.find((x) => x.sizes.includes(g.size))?.name ?? '—'}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-1 text-sm font-semibold text-slate-700">Pieces per lay = {piecesPerLay(grid)}</div>
    </div>
  )
}

/* ---------- All owner fields of a cutting ---------- */

export function CuttingFields({
  value,
  onChange,
  fabric,
  measure,
  label,
}: {
  value: CuttingDraft
  onChange: (d: CuttingDraft) => void
  /** this production's fabric, its styles are listed first */
  fabric: string
  measure: Measure
  label: string
}) {
  const { db } = useData()
  const set = (p: Partial<CuttingDraft>) => onChange({ ...value, ...p })
  const u = measure === 'kg' ? 'kg' : 'm'

  const { mine, others } = useMemo(() => {
    const f = fabric.trim().toLowerCase()
    const list = [...db.styles].sort((a, b) => styleCode(a).localeCompare(styleCode(b)))
    return { mine: list.filter((x) => x.fabric.trim().toLowerCase() === f), others: list.filter((x) => x.fabric.trim().toLowerCase() !== f) }
  }, [db.styles, fabric])

  const pickStyle = (id: string) => {
    const st = db.styles.find((x) => x.id === id)
    if (!st) return set({ styleId: '', snapshot: blankStyle() })
    set({
      styleId: st.id,
      snapshot: snapshotOf(st, value.colour || undefined),
      bom: (st.bom ?? []).map((b) => ({ id: uid(), item: b.item, qty: s(b.qtyPerPiece), unit: b.unit, rate: s(b.rate) })),
      charges: Object.fromEntries(CHARGE_ROWS.map(({ key }) => [key, s(st.charges?.[key])])),
    })
  }

  const cutters = (db.people ?? []).filter((x) => x.sections.includes('cutting') && (x.active || x.id === value.personId))
  const colours = withUsed(COLOURS, db.productions.flatMap((p) => (p.cuttings ?? []).map((c) => c.colour)))
  const bomPc = value.bom.reduce((sum, b) => sum + bomRowAmount({ qtyPerPiece: toNum(b.qty), rate: toNum(b.rate), unit: b.unit }), 0)
  const chargesPc = CHARGE_ROWS.reduce((sum, { key }) => sum + toNum(value.charges[key] ?? ''), 0)
  const styleOpt = (st: StyleMaster) => (
    <option key={st.id} value={st.id}>
      {st.styleName} ({st.styleNo || st.styleNoRevised}) · {st.product}
    </option>
  )

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Cutting No">
          <div className={cx(inputCls, 'flex items-center bg-slate-50 font-semibold')}>{label}</div>
        </Field>
        <Field label="Colour" required>
          <Combo value={value.colour} onValue={(v) => set({ colour: v, snapshot: { ...value.snapshot, colour: v } })} options={colours} placeholder="e.g. Black" />
        </Field>
        <Field label="Style" required>
          <Select value={value.styleId} onChange={(e) => pickStyle(e.target.value)}>
            <option value="">Choose a style…</option>
            {mine.length > 0 && <optgroup label={`${fabric} styles`}>{mine.map(styleOpt)}</optgroup>}
            {others.length > 0 && <optgroup label="Other styles">{others.map(styleOpt)}</optgroup>}
          </Select>
          {value.styleId && <span className="mt-1 block text-xs text-slate-500">Picking a style fills this cutting's BOM and job charges.</span>}
        </Field>
        <Field label="Cutting person" required>
          <Select value={value.personId} onChange={(e) => set({ personId: e.target.value })}>
            <option value="">Choose who cuts…</option>
            {cutters.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({x.type === 'inhouse' ? 'in-house' : 'outside'})
              </option>
            ))}
          </Select>
          {!cutters.length && <span className="mt-1 block text-xs text-amber-700">Add a person with the Cutting section on the People page.</span>}
        </Field>
      </div>

      <Field label="Lay Marking Sizes" required>
        <SizeBoxGrid value={value.grid} onChange={(grid) => set({ grid })} useGroups={value.useGroups} onUseGroups={(useGroups) => set({ useGroups })} />
      </Field>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={`Lay Marking AVG (${u} per lay · owner only)`} required>
          <NumInput value={value.layMarkingAvg} onValue={(v) => set({ layMarkingAvg: v })} placeholder="e.g. 2.90" />
        </Field>
        <Field label={`Fabric to use (${u}, optional guide)`}>
          <NumInput value={value.fabricToUse} onValue={(v) => set({ fabricToUse: v })} placeholder="e.g. 120" />
        </Field>
      </div>

      <details className="rounded-lg border border-slate-200 p-3" open={value.bom.length > 0 && !value.styleId}>
        <summary className="cursor-pointer text-sm font-semibold text-slate-800">
          BOM · {money(bomPc)}/pc <span className="font-normal text-slate-500">(this cutting only)</span>
        </summary>
        <div className="mt-3 space-y-2">
          {value.bom.map((b) => {
            const pb = (p: Partial<BomLineDraft>) => set({ bom: value.bom.map((x) => (x.id === b.id ? { ...x, ...p } : x)) })
            return (
              <div key={b.id} className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2 md:grid-cols-[2fr_1fr_1fr_1fr_auto_auto] md:items-center md:bg-transparent md:p-0">
                <input aria-label="Item" className={cx(inputCls, 'col-span-2 md:col-span-1')} value={b.item} onChange={(e) => pb({ item: e.target.value })} placeholder="Item" />
                <NumInput aria-label="Qty per piece" value={b.qty} onValue={(v) => pb({ qty: v })} placeholder="Qty/pc" />
                <input aria-label="Unit" className={inputCls} value={b.unit} onChange={(e) => pb({ unit: e.target.value })} placeholder="Unit" />
                <NumInput aria-label="Rate" value={b.rate} onValue={(v) => pb({ rate: v })} placeholder="Rate ₹" />
                <span className="self-center text-sm font-semibold text-slate-700">{money(bomRowAmount({ qtyPerPiece: toNum(b.qty), rate: toNum(b.rate), unit: b.unit }))}/pc</span>
                <button type="button" aria-label={`Remove ${b.item || 'row'}`} onClick={() => set({ bom: value.bom.filter((x) => x.id !== b.id) })} className="grid size-11 place-items-center justify-self-end rounded-lg text-xl text-slate-500 hover:bg-red-50 hover:text-red-600">
                  ×
                </button>
              </div>
            )
          })}
          <Button variant="secondary" onClick={() => set({ bom: [...value.bom, { id: uid(), item: '', qty: '1', unit: 'pcs', rate: '' }] })}>
            + BOM item
          </Button>
        </div>
      </details>

      <details className="rounded-lg border border-slate-200 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-800">
          Job charges · {money(chargesPc)}/pc <span className="font-normal text-slate-500">(this cutting only)</span>
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {CHARGE_ROWS.map(({ key, label: l }) => (
            <Field key={key} label={`${l.replace(' Charges', '')} ₹/pc`}>
              <NumInput value={value.charges[key] ?? ''} onValue={(v) => set({ charges: { ...value.charges, [key]: v } })} />
            </Field>
          ))}
        </div>
      </details>
      <p className="text-xs text-slate-500">
        {num(piecesPerLay(value.grid.map((c) => ({ size: c.size, value: toNum(c.value) }))))} pieces per lay · BOM {money(bomPc)}/pc · charges {money(chargesPc)}/pc
      </p>
    </div>
  )
}
