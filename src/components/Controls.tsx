// Shared pieces for the 5 controls: charges, job work, packed grid, fabric return.
import { useEffect, useState } from 'react'
import { CHARGE_ROWS, COLOURS } from '../data/constants'
import { chargeTotal, gridTotal, isJobWork, jobWorkPending, rawMaterial, sortSizes, stepOf } from '../data/derived'
import { fmtDate, money, num, qty, round2, toNum, todayISO } from '../data/format'
import { useData } from '../data/store'
import type { ChargeKey, ChargeMode, Charges, PackedCell, PieceType, Step, UnitId } from '../data/types'
import { Badge, Button, Combo, cx, Field, Input, Modal, NumInput, Segmented, useRun } from './ui'

/* ---------------- Charges (owner only) ---------------- */

export type ChargesDraft = Record<ChargeKey, { mode: ChargeMode; amount: string }>

export const toChargesDraft = (c: Charges): ChargesDraft =>
  Object.fromEntries(CHARGE_ROWS.map(({ key }) => [key, { mode: c[key].mode, amount: c[key].amount ? String(c[key].amount) : '' }])) as ChargesDraft

export const fromChargesDraft = (d: ChargesDraft): Charges =>
  Object.fromEntries(CHARGE_ROWS.map(({ key }) => [key, { mode: d[key].mode, amount: toNum(d[key].amount) }])) as Charges

/** The 4 charge rows: ₹ per piece or ₹ total. `pieces` is what "per piece" is multiplied by. */
export function ChargesEditor({
  value,
  onChange,
  pieces,
  piecesLabel,
  disabled,
}: {
  value: ChargesDraft
  onChange: (v: ChargesDraft) => void
  pieces: number
  piecesLabel?: string
  disabled?: boolean
}) {
  const set = (k: ChargeKey, patch: Partial<ChargesDraft[ChargeKey]>) => onChange({ ...value, [k]: { ...value[k], ...patch } })
  return (
    <div className="space-y-3">
      {CHARGE_ROWS.map(({ key, label, hint }) => {
        const row = value[key]
        const total = chargeTotal({ mode: row.mode, amount: toNum(row.amount) }, pieces)
        return (
          <div key={key} className="border-b border-slate-100 pb-3 last:border-0">
            <p className="text-sm font-medium text-slate-800">
              {label}
              {hint && <span className="ml-1 text-xs font-normal text-slate-500">· {hint}</span>}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {disabled ? (
                <p className="text-sm text-slate-600">{row.mode === 'perPiece' ? `${money(toNum(row.amount))} per piece` : `${money(toNum(row.amount))} total`}</p>
              ) : (
                <>
                  <Segmented
                    value={row.mode}
                    onChange={(mode) => set(key, { mode })}
                    options={[
                      { value: 'perPiece', label: '₹ per piece' },
                      { value: 'total', label: '₹ total' },
                    ]}
                  />
                  <NumInput aria-label={`${label} amount`} className="!w-28" value={row.amount} onValue={(amount) => set(key, { amount })} placeholder="0" />
                </>
              )}
              <p className="ml-auto text-right text-sm font-semibold whitespace-nowrap text-slate-900">= {money(total)}</p>
            </div>
          </div>
        )
      })}
      <p className="text-xs text-slate-500">“₹ per piece” is multiplied by {num(pieces)} pieces ({piecesLabel ?? 'the order qty'}).</p>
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
    if (run(() => returnBalance(p.id, n, type), `${qty(n, p.measure)} returned to Stock ✓`)) onClose()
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
      <p className="mt-3 text-sm text-slate-500">It goes back into Stock as an Available piece, at this production’s average rate, marked “Balance from {p.no}”.</p>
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
