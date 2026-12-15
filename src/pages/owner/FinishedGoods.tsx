import { useState } from 'react'
import { Link } from 'react-router'
import { Button, EmptyState, Field, Modal, PageTitle, Segmented, Select } from '../../components/ui'
import { finishedGoods, NOT_SPLIT, sortSizes, sumOf, type FinishedRow } from '../../data/derived'
import { fmtDate, num } from '../../data/format'
import { useData } from '../../data/store'

export default function FinishedGoods() {
  const { db } = useData()
  const all = finishedGoods(db)
  const [style, setStyle] = useState('All')
  const [colour, setColour] = useState('All')
  const [open, setOpen] = useState<FinishedRow | null>(null)
  const [show, setShow] = useState<'inHand' | 'all'>('inHand')
  const [list, setList] = useState<'packed' | 'dispatched' | null>(null)

  const styles = [...new Set(all.map((r) => r.style))]
  const colours = [...new Set(all.filter((r) => style === 'All' || r.style === style).map((r) => r.colour))]
  const picked = all.filter((r) => (style === 'All' || r.style === style) && (colour === 'All' || r.colour === colour))
  // By default only rows that still have stock; fully dispatched rows only with "All".
  const rows = show === 'all' ? picked : picked.filter((r) => sumOf(r.inHand) > 0)
  const sizes = sortSizes([...new Set(rows.flatMap((r) => Object.keys(r.packed)))])
  const sizeTotal = (s: string) => rows.reduce((t, r) => t + (r.inHand[s] ?? 0), 0)
  const inHand = picked.reduce((t, r) => t + sumOf(r.inHand), 0)
  const packed = picked.reduce((t, r) => t + sumOf(r.packed), 0)
  const dispatched = picked.reduce((t, r) => t + sumOf(r.dispatched), 0)
  const hidden = picked.length - rows.length
  const sizeLabel = (s: string) => (s === NOT_SPLIT ? 'No size' : s)

  // One line per production for the Packed / Dispatched popups (within the Style / Colour filter)
  const byProduction = new Map<string, { m: FinishedRow['moves'][number]; colours: string[]; packed: number; dispatched: number }>()
  for (const r of picked)
    for (const m of r.moves) {
      const e = byProduction.get(m.production.id) ?? { m, colours: [], packed: 0, dispatched: 0 }
      if (!e.colours.includes(r.colour)) e.colours.push(r.colour)
      e.packed += sumOf(m.packed)
      e.dispatched += sumOf(m.dispatched)
      byProduction.set(m.production.id, e)
    }
  const listRows = [...byProduction.values()]
    .filter((e) => (list === 'dispatched' ? e.dispatched > 0 : e.packed > 0))
    .sort((a, b) => ((list === 'dispatched' ? b.m.dispatchedAt : b.m.packedAt) ?? '').localeCompare((list === 'dispatched' ? a.m.dispatchedAt : a.m.packedAt) ?? ''))
  const tile = 'rounded-xl border p-3 text-center transition hover:shadow-sm active:scale-[0.98] cursor-pointer'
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

          <div className="mb-4 sm:max-w-xs">
            <Segmented
              value={show}
              onChange={setShow}
              options={[
                { value: 'inHand', label: 'In hand' },
                { value: 'all', label: 'All (incl. dispatched)' },
              ]}
            />
          </div>

          <div className="mb-4 grid grid-cols-3 gap-2 text-center sm:max-w-xl sm:gap-4">
            <button type="button" onClick={() => setShow('inHand')} title="Show stock in hand" className={`${tile} border-emerald-200 bg-emerald-50 hover:border-emerald-400`}>
              <p className="text-xs text-emerald-700">In hand</p>
              <p className="mt-1 text-xl font-bold text-emerald-700">{num(inHand)}</p>
              <p className="mt-0.5 text-[11px] text-emerald-700/80">Show stock ›</p>
            </button>
            <button type="button" onClick={() => setList('packed')} title="See which productions were packed" className={`${tile} border-slate-200 bg-white hover:border-indigo-300`}>
              <p className="text-xs text-slate-500">Packed</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{num(packed)}</p>
              <p className="mt-0.5 text-[11px] text-indigo-600">See productions ›</p>
            </button>
            <button type="button" onClick={() => setList('dispatched')} title="See which productions were dispatched" className={`${tile} border-slate-200 bg-white hover:border-indigo-300`}>
              <p className="text-xs text-slate-500">Dispatched</p>
              <p className="mt-1 text-xl font-bold text-slate-700">{num(dispatched)}</p>
              <p className="mt-0.5 text-[11px] text-indigo-600">See productions ›</p>
            </button>
          </div>

          {rows.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
              <p className="font-semibold text-slate-900">Nothing in hand</p>
              <p className="mt-1 text-sm text-slate-500">
                All {num(packed)} packed pieces{style !== 'All' || colour !== 'All' ? ' for this filter' : ''} have been dispatched to the customer.
              </p>
              <Button variant="secondary" className="mt-3" onClick={() => setShow('all')}>
                Show dispatched ({hidden})
              </Button>
            </div>
          )}

          {/* Phone: one card per style + colour */}
          <div className={rows.length ? 'space-y-3 md:hidden' : 'hidden'}>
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
                      {sizeLabel(s)}: <b>{num(r.inHand[s] ?? 0)}</b>
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>

          {/* Desktop: table, a column per size */}
          <div className={rows.length ? 'hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm md:block' : 'hidden'}>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Style</th>
                  <th className="px-4 py-3 font-semibold">Colour</th>
                  {sizes.map((s) => (
                    <th key={s} className="px-3 py-3 text-right font-semibold">
                      {sizeLabel(s)}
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
          <p className="mt-3 text-xs text-slate-500">
            Note: Dispatched = sent to the customer (leaves stock). Tap a row to see it by production.
            {show === 'inHand' && hidden > 0 && rows.length > 0 && ` ${hidden} fully dispatched row${hidden === 1 ? '' : 's'} hidden — pick “All” to see ${hidden === 1 ? 'it' : 'them'}.`}
            {all.some((r) => r.colour === NOT_SPLIT) && ' “Not split” = packed before the colour & size grid existed.'}
          </p>
        </>
      )}

      <Modal
        open={!!list}
        onClose={() => setList(null)}
        title={list === 'dispatched' ? `Dispatched · ${num(dispatched)} pcs` : `Packed · ${num(packed)} pcs`}
      >
        {listRows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">{list === 'dispatched' ? 'Nothing dispatched yet.' : 'Nothing packed yet.'}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {listRows.map(({ m, colours, packed: pk, dispatched: dp }) => (
              <li key={m.production.id} className="py-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <Link to={`/productions/${m.production.id}`} className="font-semibold text-indigo-700 hover:underline">
                    {m.production.no} · {m.production.miId}
                  </Link>
                  <span className="text-xs text-slate-500">{list === 'dispatched' ? `Dispatched ${fmtDate(m.dispatchedAt)}` : `Packed ${fmtDate(m.packedAt)}`}</span>
                </div>
                <p className="mt-1 text-slate-700">
                  {[m.production.style.styleName, m.production.style.styleId].filter((x) => x?.trim()).join(' / ')} · {colours.join(', ')}
                </p>
                <p className="mt-1">
                  {list === 'dispatched' ? (
                    <>
                      Dispatched <b>{num(dp)}</b> pcs
                    </>
                  ) : (
                    <>
                      Packed <b>{num(pk)}</b> · Dispatched <b>{num(dp)}</b> · In hand <b className="text-emerald-700">{num(pk - dp)}</b>
                    </>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Modal>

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
                    .map((s) => `${sizeLabel(s)}: ${num(m.packed[s])}`)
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
