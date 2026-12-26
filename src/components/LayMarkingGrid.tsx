import { uid } from '../data/api'
import type { LayMarkingGridItem } from '../data/types'
import { Button } from './ui'

export function formatLayMarkingGrid(grid?: LayMarkingGridItem[]): string {
  if (!grid || grid.length === 0) return ''
  return grid
    .filter((g) => g.size.trim())
    .map((g) => `${g.size.trim()}/${g.qty || 0}`)
    .join(', ')
}

export function totalLayMarkingGridQty(grid?: LayMarkingGridItem[]): number {
  if (!grid || grid.length === 0) return 0
  return grid.reduce((s, g) => s + (g.size.trim() ? Number(g.qty) || 0 : 0), 0)
}

/**
 * Editable two-row Lay Marking Size box/grid:
 * - Top row: Size name (owner enters freely — never hardcoded)
 * - Bottom row: Quantity / value for that size
 * Pass `readOnly` in the Cutting Master Portal to display owner-entered values locked.
 */
export function LayMarkingGrid({
  value,
  onChange,
  readOnly = false,
  compact = false,
}: {
  value: LayMarkingGridItem[]
  onChange?: (next: LayMarkingGridItem[]) => void
  readOnly?: boolean
  compact?: boolean
}) {
  const total = totalLayMarkingGridQty(value)

  const addCol = () => {
    if (!onChange) return
    onChange([...value, { id: uid(), size: '', qty: 0 }])
  }

  const updateCol = (id: string, patch: Partial<LayMarkingGridItem>) => {
    if (!onChange) return
    onChange(value.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  }

  const removeCol = (id: string) => {
    if (!onChange) return
    onChange(value.filter((c) => c.id !== id))
  }

  if (value.length === 0 && readOnly) {
    return <span className="text-xs text-slate-400">No lay marking sizes configured by owner</span>
  }

  return (
    <div className="space-y-1.5">
      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
        <table className="w-auto min-w-full border-collapse text-center text-xs">
          <thead>
            <tr className="border-b border-slate-300 bg-slate-50">
              <th className="w-20 whitespace-nowrap border-r border-slate-300 px-2 py-1.5 text-left text-[10px] font-bold uppercase tracking-wide text-slate-600">
                Size
              </th>
              {value.map((col) => (
                <th key={col.id} className="min-w-16 border-r border-slate-200 p-0 align-middle">
                  {readOnly ? (
                    <div className={compact ? 'px-2 py-1 font-bold text-slate-900' : 'px-3 py-1.5 font-bold text-slate-900'}>
                      {col.size || '—'}
                    </div>
                  ) : (
                    <div className="flex items-center">
                      <input
                        type="text"
                        value={col.size}
                        placeholder="Size"
                        onChange={(e) => updateCol(col.id, { size: e.target.value })}
                        className="h-8 w-16 flex-1 border-0 bg-transparent px-2 text-center text-xs font-bold text-slate-900 outline-none focus:bg-indigo-50/50"
                      />
                      <button
                        type="button"
                        onClick={() => removeCol(col.id)}
                        title="Remove size column"
                        className="px-1 text-xs font-bold text-slate-400 hover:text-red-600"
                      >
                        ×
                      </button>
                    </div>
                  )}
                </th>
              ))}
              <th className="w-16 whitespace-nowrap bg-indigo-50/60 px-2 py-1.5 text-[10px] font-bold uppercase text-indigo-800">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="whitespace-nowrap border-r border-slate-300 bg-slate-50 px-2 py-1.5 text-left text-[10px] font-bold uppercase tracking-wide text-slate-600">
                Qty
              </td>
              {value.map((col) => (
                <td key={col.id} className="border-r border-slate-200 p-0">
                  {readOnly ? (
                    <div className={compact ? 'px-2 py-1 font-semibold tabular-nums text-indigo-800' : 'px-3 py-1.5 font-semibold tabular-nums text-indigo-800'}>
                      {col.qty}
                    </div>
                  ) : (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={col.qty === 0 ? '' : String(col.qty)}
                      placeholder="0"
                      onChange={(e) => {
                        const clean = e.target.value.replace(/[^0-9.]/g, '')
                        updateCol(col.id, { qty: clean === '' ? 0 : Math.max(0, Number(clean) || 0) })
                      }}
                      className="h-8 w-full border-0 bg-transparent px-2 text-center text-xs font-semibold tabular-nums text-indigo-800 outline-none focus:bg-indigo-50/50"
                    />
                  )}
                </td>
              ))}
              <td className="bg-indigo-50/60 px-2 py-1.5 font-bold tabular-nums text-indigo-900">
                {total}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="secondary" className="!min-h-7 !px-2.5 text-[11px]" onClick={addCol}>
            + Add Size Column
          </Button>
          {value.length > 0 && (
            <span className="text-[11px] text-slate-500">
              Preview: <b className="text-slate-800">{formatLayMarkingGrid(value) || '—'}</b> ({total} pcs/lay)
            </span>
          )}
        </div>
      )}
    </div>
  )
}
