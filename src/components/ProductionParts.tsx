import type { ReactNode } from 'react'
import { bomTotal, totals, type PieceRow } from '../data/derived'
import { money, num, qty } from '../data/format'
import type { BomRow, Measure } from '../data/types'

/** Owner view of the pieces used, with money. */
export function MaterialsTable({ rows, measure }: { rows: PieceRow[]; measure: Measure }) {
  const t = totals(rows.map((r) => r.piece))
  const u = measure === 'kg' ? 'kg' : 'm'
  return (
    <>
      <ul className="divide-y divide-slate-100 md:hidden">
        {rows.map(({ piece, inward }) => (
          <li key={piece.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
            <div className="min-w-0">
              <div className="font-semibold text-slate-900">{inward.supplier}</div>
              <div className="text-slate-500">
                {inward.no} · {piece.type}
              </div>
            </div>
            <div className="text-right">
              <div>
                <b>{num(piece.qty)}</b> {u} × {money(piece.rate)}
              </div>
              <div className="font-semibold text-slate-900">{money(piece.qty * piece.rate)}</div>
            </div>
          </li>
        ))}
      </ul>
      <table className="hidden w-full text-left text-sm md:table">
        <thead className="text-xs uppercase tracking-wide text-slate-500">
          <tr className="border-b border-slate-200">
            <th className="py-2 pr-3 font-semibold">Supplier</th>
            <th className="py-2 pr-3 font-semibold">Inward</th>
            <th className="py-2 pr-3 font-semibold">Type</th>
            <th className="py-2 pr-3 text-right font-semibold">Qty</th>
            <th className="py-2 pr-3 text-right font-semibold">Rate</th>
            <th className="py-2 text-right font-semibold">Cost</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map(({ piece, inward }) => (
            <tr key={piece.id}>
              <td className="py-2 pr-3 font-medium">{inward.supplier}</td>
              <td className="py-2 pr-3 text-slate-600">{inward.no}</td>
              <td className="py-2 pr-3">{piece.type}</td>
              <td className="py-2 pr-3 text-right">{qty(piece.qty, measure)}</td>
              <td className="py-2 pr-3 text-right">{money(piece.rate)}</td>
              <td className="py-2 text-right font-medium">{money(piece.qty * piece.rate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <TotalsStrip
        items={[
          ['Total Qty', qty(t.qty, measure)],
          ['Average Rate', `${money(t.avg)}/${u}`],
          ['Fabric Cost', money(t.cost)],
        ]}
      />
    </>
  )
}

export function TotalsStrip({ items, highlight }: { items: [string, ReactNode][]; highlight?: number }) {
  return (
    <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-indigo-50 p-3">
      {items.map(([label, value], i) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs font-medium text-indigo-900/70">{label}</dt>
          <dd className={`font-bold whitespace-nowrap text-indigo-950 ${i === highlight ? 'text-base sm:text-lg' : 'text-base'}`}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** BOM list; money is shown only when showMoney is true (owner). */
export function BomList({ bom, showMoney }: { bom: BomRow[]; showMoney: boolean }) {
  if (bom.length === 0) return <p className="text-sm text-slate-500">No BOM items.</p>
  return (
    <>
      <ul className="divide-y divide-slate-100">
        {bom.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="font-medium text-slate-900">{b.item}</span>
            <span className="flex gap-4">
              <span>
                {num(b.qty)} {b.unit}
              </span>
              {showMoney && <span className="w-24 text-right font-medium">{money(b.amount)}</span>}
            </span>
          </li>
        ))}
      </ul>
      {showMoney && (
        <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-sm font-bold">
          <span>BOM Total</span>
          <span>{money(bomTotal({ bom }))}</span>
        </div>
      )}
    </>
  )
}
