import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, Field, Input, NumInput } from '../../components/ui'
import { COMPANY } from '../../data/constants'
import { cuttingSizes, gridBySize, stepOf } from '../../data/derived'
import { useData } from '../../data/store'
import type { Production, SlipSettings } from '../../data/types'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** 2026-02 → Feb/2026 */
const mfdLabel = (ym: string) => {
  const [y, m] = ym.split('-')
  return y && m ? `${MONTHS[Number(m) - 1]}/${y}` : ''
}


function defaults(p: Production): SlipSettings {
  const sizes = cuttingSizes(p)
  return {
    brand: COMPANY.brand,
    mrp: '',
    mfd: p.createdAt.slice(0, 7),
    netQty: '1N',
    sizes: (sizes.length ? sizes : ['']).map((size) => ({ size, pcs: '' })),
  }
}

export default function ProductionSlips() {
  const { id } = useParams()
  const { db, saveSlip } = useData()
  const p = db.productions.find((x) => x.id === id)
  const [s, setS] = useState<SlipSettings | null>(() => (p ? (p.slip ? structuredClone(p.slip) : defaults(p)) : null))
  const [saved, setSaved] = useState(false)

  if (!p || !s)
    return (
      <div className="p-6">
        <Link to="/productions" className="font-semibold text-indigo-700">
          ‹ Productions
        </Link>
        <p className="mt-4">Production not found.</p>
      </div>
    )

  const edit = (patch: Partial<SlipSettings>) => {
    setS({ ...s, ...patch })
    setSaved(false)
  }
  const setRow = (i: number, patch: Partial<SlipSettings['sizes'][number]>) =>
    edit({ sizes: s.sizes.map((r, j) => (j === i ? { ...r, ...patch } : r)) })
  const save = () => {
    saveSlip(p.id, s)
    setSaved(true)
  }
  const print = () => {
    save()
    setTimeout(() => window.print(), 50)
  }

  const slips = s.sizes.filter((r) => r.size.trim())
  const fromCutting = cuttingSizes(p)
  const fromPacking = gridBySize(stepOf(p, 'packing')?.packedGrid)

  return (
    <div className="min-h-dvh bg-slate-100 print:bg-white">
      {/* Controls – not printed */}
      <div className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto max-w-5xl px-4 py-4">
          <Link to={`/productions/${p.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo-700">
            ‹ {p.no}
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Size slips</h1>
          <p className="text-sm text-slate-600">
            {p.no} · {p.miId} · {p.style.styleName} / {p.style.styleId} · {p.style.product} · {p.style.fabric}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Brand">
              <Input value={s.brand} onChange={(e) => edit({ brand: e.target.value })} />
            </Field>
            <Field label="MRP (₹)">
              <NumInput value={s.mrp} onValue={(v) => edit({ mrp: v })} placeholder="e.g. 400" />
            </Field>
            <Field label="MFD (month)">
              <Input type="month" value={s.mfd} onChange={(e) => edit({ mfd: e.target.value })} />
            </Field>
            <Field label="Net Qty">
              <Input value={s.netQty} onChange={(e) => edit({ netQty: e.target.value })} />
            </Field>
          </div>

          <div className="mt-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-700">Sizes · one slip each</p>
              <span className="flex flex-wrap gap-3">
              {fromPacking.length > 0 && (
                <button
                  type="button"
                  className="text-sm font-semibold text-indigo-700 hover:underline"
                  onClick={() => edit({ sizes: fromPacking.map((r) => ({ size: r.size, pcs: String(r.pcs) })) })}
                >
                  Use packed sizes ({fromPacking.map((r) => `${r.size}: ${r.pcs}`).join(', ')})
                </button>
              )}
              {fromCutting.length > 0 && (
                <button
                  type="button"
                  className="text-sm font-semibold text-indigo-700 hover:underline"
                  onClick={() => edit({ sizes: fromCutting.map((size) => ({ size, pcs: s.sizes.find((r) => r.size === size)?.pcs ?? '' })) })}
                >
                  Use cutting sizes ({fromCutting.join(', ')})
                </button>
              )}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {s.sizes.map((r, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input aria-label={`Size ${i + 1}`} value={r.size} onChange={(e) => setRow(i, { size: e.target.value })} placeholder="Size e.g. M or 70" />
                  <NumInput aria-label={`Pieces for size ${i + 1}`} inputMode="numeric" value={r.pcs} onValue={(v) => setRow(i, { pcs: v.replace('.', '') })} placeholder="Pcs" />
                  <button
                    type="button"
                    aria-label="Remove size"
                    className="grid size-11 shrink-0 place-items-center rounded-lg text-xl text-slate-400 hover:bg-slate-100"
                    onClick={() => edit({ sizes: s.sizes.filter((_, j) => j !== i) })}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="mt-2 min-h-11 w-full rounded-lg border border-dashed border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              onClick={() => edit({ sizes: [...s.sizes, { size: '', pcs: '' }] })}
            >
              + Add size
            </button>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={save}>
              {saved ? 'Saved ✓' : 'Save'}
            </Button>
            <Button disabled={slips.length === 0} onClick={print}>
              🖨 Print {slips.length} slip{slips.length === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      </div>

      {/* Slips – what gets printed */}
      <div className="mx-auto max-w-5xl p-4 print:max-w-none print:p-0">
        {slips.length === 0 ? (
          <p className="py-10 text-center text-slate-500 print:hidden">Add a size to see the slips.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 bg-white p-3 sm:grid-cols-3 print:grid-cols-3 print:gap-2 print:p-0">
            {slips.map((r, i) => (
              <Slip key={i} p={p} s={s} size={r.size} pcs={r.pcs} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function Slip({ p, s, size, pcs }: { p: Production; s: SlipSettings; size: string; pcs: string }) {
  const rows: [string, string][] = [
    ['SIZE', size],
    ['PRODUCT', p.style.product],
    ['STYLE NAME', p.style.styleName],
    ['STYLE NO', p.style.styleId],
    ['FABRIC', p.style.fabric],
    ['NET QTY', s.netQty],
    ['MFD', mfdLabel(s.mfd)],
  ]
  return (
    <div className="break-inside-avoid">
      <table className="w-full border-collapse border border-black text-[11px] leading-tight text-black">
        <tbody>
          <tr>
            <td colSpan={2} className="border border-black py-0.5 text-center font-bold tracking-wide">
              {s.brand}
            </td>
          </tr>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td className="w-[42%] border border-black px-1 py-0.5 font-semibold">{k}</td>
              <td
                className={
                  k === 'SIZE'
                    ? 'border border-black px-1 py-0.5 text-center text-sm font-bold'
                    : k === 'MFD' || k === 'NET QTY'
                      ? 'border border-black px-1 py-0.5'
                      : 'border border-black px-1 py-0.5 uppercase'
                }
              >
                {v}
              </td>
            </tr>
          ))}
          <tr>
            <td colSpan={2} className="border border-black px-1 py-0.5">
              Manufactured &amp; marketed by
              <br />
              {COMPANY.name}
              {COMPANY.address.map((a) => (
                <span key={a} className="block">
                  {a}
                </span>
              ))}
            </td>
          </tr>
          <tr>
            <td colSpan={2} className="border border-black px-1 py-0.5">
              For customer complaints write to
              <br />
              customer care incharge
              <br />
              Addresses same as above
            </td>
          </tr>
          <tr>
            {COMPANY.phones.map((ph) => (
              <td key={ph} className="border border-black px-1 py-0.5">
                {ph}
              </td>
            ))}
          </tr>
          <tr>
            <td colSpan={2} className="border border-black px-1 py-0.5 text-center underline">
              {COMPANY.website}
            </td>
          </tr>
          <tr>
            <td colSpan={2} className="border border-black px-1 pt-0.5 text-center text-[8px] font-semibold">
              MAX RETAIL PRICE (INCLUSIVE OF ALL TAXES)
              <span className="block pb-0.5 text-base font-bold">RS {s.mrp ? Number(s.mrp).toFixed(2) : '______'}</span>
            </td>
          </tr>
        </tbody>
      </table>
      {pcs && <p className="mt-0.5 text-right text-xs font-semibold text-slate-700">{Number(pcs).toLocaleString('en-IN')} pcs</p>}
    </div>
  )
}
