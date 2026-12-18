import type { ReactNode } from 'react'
import { bomPerPiece, bomRowAmount, inwardFabricOfPiece, totals, type PieceRow } from '../data/derived'
import { money, num, qty, round2 } from '../data/format'
import type { BomRow, Measure, StyleDetails } from '../data/types'

/** Owner view of the pieces used, with money. */
export function MaterialsTable({ rows, measure, style }: { rows: PieceRow[]; measure: Measure; style?: StyleDetails }) {
  const t = totals(rows.map((r) => ({ qty: r.takenQty, rate: r.rate })))
  const u = measure === 'kg' ? 'kg' : 'm'
  const styleLabel = [style?.styleName, style?.styleId].filter(Boolean).join(' / ')
  const fabricOf = (r: PieceRow) => inwardFabricOfPiece(r.inward, r.piece).name || style?.fabric || '—'
  return (
    <>
      <ul className="divide-y divide-slate-100 md:hidden">
        {rows.map((r) => {
          const { piece, inward, takenQty, rate } = r
          return (
            <li key={piece.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">{fabricOf(r)}</div>
                {styleLabel && <div className="text-xs text-slate-600">{styleLabel}</div>}
                <div className="text-slate-500">
                  {inward.no} · {piece.type}
                  {takenQty < piece.qty && ` (${num(takenQty)} of ${num(piece.qty)} ${u})`}
                </div>
              </div>
              <div className="text-right">
                <div>
                  <b>{num(takenQty)}</b> {u} × {money(rate)}
                </div>
                <div className="font-semibold text-slate-900">{money(takenQty * rate)}</div>
              </div>
            </li>
          )
        })}
      </ul>
      <table className="hidden w-full text-left text-sm md:table">
        <thead className="text-xs uppercase tracking-wide text-slate-500">
          <tr className="border-b border-slate-200">
            <th className="py-2 pr-3 font-semibold">Fabric · Style</th>
            <th className="py-2 pr-3 font-semibold">Inward</th>
            <th className="py-2 pr-3 font-semibold">Type</th>
            <th className="py-2 pr-3 text-right font-semibold">Taken</th>
            <th className="py-2 pr-3 text-right font-semibold">Rate</th>
            <th className="py-2 text-right font-semibold">Cost</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => {
            const { piece, inward, takenQty, rate } = r
            return (
              <tr key={piece.id}>
                <td className="py-2 pr-3">
                  <span className="font-medium text-slate-900">{fabricOf(r)}</span>
                  {styleLabel && <span className="block text-xs text-slate-500">{styleLabel}</span>}
                </td>
                <td className="py-2 pr-3 text-slate-600">{inward.no}</td>
                <td className="py-2 pr-3">{piece.type}</td>
                <td className="py-2 pr-3 text-right">
                  {qty(takenQty, measure)}
                  {takenQty < piece.qty && <span className="block text-xs text-slate-400">of {qty(piece.qty, measure)}</span>}
                </td>
                <td className="py-2 pr-3 text-right">{money(rate)}</td>
                <td className="py-2 text-right font-medium">{money(takenQty * rate)}</td>
              </tr>
            )
          })}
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

/** BOM list (per piece); money is shown only when showMoney is true (owner). */
export function BomList({ bom, showMoney, pieces = 0 }: { bom: BomRow[]; showMoney: boolean; pieces?: number }) {
  if (bom.length === 0) return <p className="text-sm text-slate-500">No BOM items.</p>
  const perPc = bomPerPiece(bom)
  return (
    <>
      <ul className="divide-y divide-slate-100">
        {bom.map((b) => {
          const amt = bomRowAmount(b)
          return (
            <li key={b.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <span className="font-medium text-slate-900">{b.item}</span>
                <span className="ml-2 text-xs text-slate-500">
                  {num(b.qtyPerPiece)} {b.unit}/pc
                  {showMoney && ` × ${money(b.rate)}`}
                </span>
              </div>
              {showMoney && (
                <div className="text-right whitespace-nowrap">
                  <span className="font-semibold text-slate-900">{money(amt)}/pc</span>
                  {pieces > 0 && <span className="block text-xs text-slate-500">{money(round2(amt * pieces))} total</span>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {showMoney && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-sm font-bold">
          <span>BOM per piece</span>
          <span>
            {money(perPc)}/pc
            {pieces > 0 && <span className="ml-2 font-semibold text-indigo-700">({money(round2(perPc * pieces))} total)</span>}
          </span>
        </div>
      )}
    </>
  )
}
