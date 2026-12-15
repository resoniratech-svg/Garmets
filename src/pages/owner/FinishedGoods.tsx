import { useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, Field, Modal, PageTitle, Select } from '../../components/ui'
import { finishedGoods, sortSizes, sumOf, type FinishedRow } from '../../data/derived'
import { fmtDate, num } from '../../data/format'
import { useData } from '../../data/store'

export default function FinishedGoods() {
  const { db } = useData()
  const all = finishedGoods(db)
  const [style, setStyle] = useState('All')
  const [colour, setColour] = useState('All')
  const [open, setOpen] = useState<FinishedRow | null>(null)

  const styles = [...new Set(all.map((r) => r.style))]
  const colours = [...new Set(all.filter((r) => style === 'All' || r.style === style).map((r) => r.colour))]
  const rows = all.filter((r) => (style === 'All' || r.style === style) && (colour === 'All' || r.colour === colour))
  const sizes = sortSizes([...new Set(rows.flatMap((r) => Object.keys(r.packed)))])
  const sizeTotal = (s: string) => rows.reduce((t, r) => t + (r.inHand[s] ?? 0), 0)
  const inHand = rows.reduce((t, r) => t + sumOf(r.inHand), 0)
  const packed = rows.reduce((t, r) => t + sumOf(r.packed), 0)
  const dispatched = rows.reduce((t, r) => t + sumOf(r.dispatched), 0)
  const cellCls = (n: number | undefined) => (n == null ? 'text-slate-300' : n > 0 ? 'font-semibold text-slate-900' : 'text-slate-400')

  return (
    <>
      <PageTitle title="Finished Goods" sub="Packed pieces by style, colour and size · In hand = packed − dispatched" />

      {all.length === 0 ? (
        <EmptyState title="No finished goods yet" text="Stock comes in when you confirm a Packing stage with its colour & size grid." />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-md">
            <Field label="Style">
              <Select
                value={style}
                onChange={(e) => {
                  setStyle(e.target.value)
                  setColour('All')
                }}
              >
                <option>All</option>
                {styles.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </Field>
            <Field label="Colour">
              <Select value={colour} onChange={(e) => setColour(e.target.value)}>
                <option>All</option>
                {colours.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="mb-4 grid grid-cols-3 gap-2 text-center sm:max-w-xl sm:gap-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-xs text-emerald-700">In hand</p>
              <p className="mt-1 text-xl font-bold text-emerald-700">{num(inHand)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">Packed</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{num(packed)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">Dispatched</p>
              <p className="mt-1 text-xl font-bold text-slate-700">{num(dispatched)}</p>
            </div>
          </div>

          {/* Phone: one card per style + colour */}
          <div className="space-y-3 md:hidden">
            {rows.map((r) => (
              <button key={r.key} type="button" onClick={() => setOpen(r)} className="block w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm active:bg-slate-50">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{r.style}</p>
                    <p className="text-sm text-slate-600">{r.colour}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-bold text-emerald-700">{num(sumOf(r.inHand))}</p>
                    <p className="text-xs text-slate-500">in hand</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {sortSizes(Object.keys(r.packed)).map((s) => (
                    <span key={s} className="rounded-md border border-slate-200 px-2 py-0.5 text-xs">
                      {s}: <b>{num(r.inHand[s] ?? 0)}</b>
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>

          {/* Desktop: table, a column per size */}
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Style</th>
                  <th className="px-4 py-3 font-semibold">Colour</th>
                  {sizes.map((s) => (
                    <th key={s} className="px-3 py-3 text-right font-semibold">
                      {s}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right font-semibold">In hand</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.key} onClick={() => setOpen(r)} className="cursor-pointer hover:bg-indigo-50/40">
                    <td className="px-4 py-3 font-medium text-slate-900">{r.style}</td>
                    <td className="px-4 py-3">{r.colour}</td>
                    {sizes.map((s) => (
                      <td key={s} className={`px-3 py-3 text-right ${cellCls(r.inHand[s])}`}>
                        {r.inHand[s] == null ? '—' : num(r.inHand[s])}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-right font-bold text-emerald-700">{num(sumOf(r.inHand))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50 font-bold">
                <tr>
                  <td className="px-4 py-3" colSpan={2}>
                    Total
                  </td>
                  {sizes.map((s) => (
                    <td key={s} className="px-3 py-3 text-right">
                      {num(sizeTotal(s))}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right text-emerald-700">{num(inHand)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">Note: Dispatched = sent to the customer (leaves stock). Tap a row to see it by production.</p>
        </>
      )}

      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `${open.style} · ${open.colour}` : ''}>
        {open && (
          <ul className="divide-y divide-slate-100">
            {open.moves.map((m) => (
              <li key={m.production.id} className="py-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <Link to={`/productions/${m.production.id}`} className="font-semibold text-indigo-700 hover:underline">
                    {m.production.no} · {m.production.miId}
                  </Link>
                  <span className="text-xs text-slate-500">
                    Packed {fmtDate(m.packedAt)}
                    {m.dispatchedAt && ` · Dispatched ${fmtDate(m.dispatchedAt)}`}
                  </span>
                </div>
                <p className="mt-1">
                  Packed <b>{num(sumOf(m.packed))}</b> · Dispatched <b>{num(sumOf(m.dispatched))}</b> · In hand{' '}
                  <b className="text-emerald-700">{num(sumOf(m.packed) - sumOf(m.dispatched))}</b>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {sortSizes(Object.keys(m.packed))
                    .map((s) => `${s}: ${num(m.packed[s])}`)
                    .join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  )
}
