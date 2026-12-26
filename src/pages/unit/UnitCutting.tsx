import { useState } from 'react'
import { useParams } from 'react-router'
import { SizeGridView } from '../../components/flow/CuttingFields'
import { CuttingFormView, CuttingStatusBadge, Stat } from '../../components/flow/views'
import { BackLink } from '../../components/shared'
import { Button, Card, cx, EmptyState, inputCls, NumInput, TextArea, useRun } from '../../components/ui'
import { cutBySizeHint, cuttingFormError, cuttingFormHints, cuttingLabel, inwardFabricOfPiece, personName, piecesPerLay, pieceCode, sizePcsTotal } from '../../data/derived'
import { fmtDate, num, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { Cutting, CuttingForm, Production } from '../../data/types'

type FormDraft = Record<'rollWeight' | 'layMarkingQty' | 'onePcAvg' | 'layQty' | 'cuttingQty' | 'consumedFabric' | 'balance', string>

const str = (n: number | undefined) => (n ? String(n) : '')

export default function UnitCutting() {
  const { pid, cid } = useParams()
  const { db } = useData()
  const p = db.productions.find((x) => x.id === pid)
  const c = p?.cuttings?.find((x) => x.id === cid)
  if (!p || !c) return <EmptyState title="Cutting not found" />
  return <CuttingPage key={c.id} p={p} c={c} />
}

function CuttingPage({ p, c }: { p: Production; c: Cutting }) {
  const { db, flow } = useData()
  const run = useRun()
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const person = db.people?.find((x) => x.id === c.personId)
  const working = c.status === 'received' || c.status === 'sentBack'
  const [note, setNote] = useState('')

  return (
    <div className="space-y-4">
      <BackLink to={working ? '/u/working' : c.status === 'sent' ? '/u/new' : '/u/done'} label="Cuttings" />

      {/* A. Summary card */}
      <Card
        title={
          <span className="flex flex-wrap items-center gap-2">
            {p.no} · {cuttingLabel(c)} · {c.colour}
          </span>
        }
        action={<CuttingStatusBadge c={c} />}
      >
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Stat label="Style">
            {c.styleSnapshot.styleName} ({c.styleSnapshot.styleId})
          </Stat>
          <Stat label="Product">{c.styleSnapshot.product || '—'}</Stat>
          <Stat label="Person">
            {person ? `${person.name} (${person.type === 'inhouse' ? 'in-house' : 'outside'})` : personName(db.people, c.personId)}
          </Stat>
          <Stat label="Fabric to use (guide)">{c.fabricToUse ? `${num(c.fabricToUse)} ${u}` : '—'}</Stat>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_14rem]">
          <div className="min-w-0">
            <div className="mb-1 text-xs font-semibold text-slate-500">Lay Marking Sizes (from owner)</div>
            <SizeGridView grid={c.sizeGrid} groups={c.sizeGroups} />
          </div>
          <Stat label="Lay Marking AVG (from owner)" strong>
            {num(c.layMarkingAvg)} {u}
          </Stat>
        </div>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-indigo-700">Fabric pieces of {p.no}</summary>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {p.takes.map((t) => {
              const inw = db.inwards.find((i) => i.id === t.inwardId)
              const pc = inw?.pieces.find((x) => x.id === t.pieceId)
              return (
                <li key={t.pieceId} className="flex justify-between gap-2 py-1.5">
                  <span>
                    {inw && pc ? `${inwardFabricOfPiece(inw, pc).name} · ${pc.type} ${pieceCode(inw, pc)}` : t.pieceId}
                  </span>
                  <span className="font-semibold">
                    {num(t.qty)} {u}
                  </span>
                </li>
              )
            })}
          </ul>
        </details>
        {c.status === 'sentBack' && c.sendBackNote && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800"><b>Sent back by owner:</b> {c.sendBackNote}</p>}
        <div className="mt-4">
          <div className="mb-1 text-sm font-semibold text-slate-800">Notes</div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Write a note about this cutting…" aria-label="New note" />
            <Button variant="secondary" className="sm:self-start" onClick={() => run(() => flow.addCuttingNote(p.id, c.id, note), 'Note saved ✓') && setNote('')} disabled={!note.trim() || !!p.closedAt}>
              Save note
            </Button>
          </div>
          {c.notes.length > 0 && (
            <ul className="mt-2 space-y-1.5" data-testid="notes">
              {c.notes.map((n, i) => (
                <li key={i} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <span className="mr-2 text-xs font-semibold text-slate-500">
                    {fmtDate(n.at)} {n.at.slice(11, 16)}
                  </span>
                  {n.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {c.status === 'sent' && (
        <Card>
          <p className="mb-3 text-sm text-slate-600">Check the sizes and the fabric, then tap Received to start cutting.</p>
          <Button size="lg" full variant="success" onClick={() => run(() => flow.receiveCutting(p.id, c.id), 'Received ✓')}>
            Received ✓
          </Button>
        </Card>
      )}

      {working && <CuttingFormCard p={p} c={c} />}
      {(c.status === 'submitted' || c.status === 'confirmed') && (
        <Card title="Cutting form" action={<span className="text-sm text-slate-500">{c.status === 'submitted' ? 'Waiting for the owner' : 'Confirmed by the owner'}</span>}>
          <CuttingFormView c={c} unit={u} />
        </Card>
      )}
    </div>
  )
}

function CuttingFormCard({ p, c }: { p: Production; c: Cutting }) {
  const { flow } = useData()
  const run = useRun()
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const perLay = piecesPerLay(c.sizeGrid)
  const [f, setF] = useState<FormDraft>(() => ({
    rollWeight: str(c.form?.rollWeight),
    layMarkingQty: c.form ? str(c.form.layMarkingQty) : String(perLay),
    onePcAvg: str(c.form?.onePcAvg),
    layQty: str(c.form?.layQty),
    cuttingQty: str(c.form?.cuttingQty),
    consumedFabric: str(c.form?.consumedFabric),
    balance: str(c.form?.balance),
  }))
  const [bySize, setBySize] = useState<Record<string, string>>(() => Object.fromEntries((c.form?.cutBySize ?? []).map((x) => [x.size, String(x.pcs)])))
  const [sizesTouched, setSizesTouched] = useState(!!c.form?.cutBySize.length)
  const set = (k: keyof FormDraft, v: string) => setF((cur) => ({ ...cur, [k]: v }))

  const hintSizes = cutBySizeHint(c.sizeGrid, toNum(f.layQty))
  const sizeRows = c.sizeGrid.map((g) => ({ size: g.size, pcs: sizesTouched ? Math.round(toNum(bySize[g.size] ?? '')) : (hintSizes.find((h) => h.size === g.size)?.pcs ?? 0) }))
  const form: CuttingForm = {
    rollWeight: toNum(f.rollWeight),
    layMarkingQty: toNum(f.layMarkingQty),
    onePcAvg: toNum(f.onePcAvg),
    layQty: toNum(f.layQty),
    cuttingQty: toNum(f.cuttingQty),
    consumedFabric: toNum(f.consumedFabric),
    balance: toNum(f.balance),
    cutBySize: sizeRows,
  }
  const hints = cuttingFormHints({ ...form, layMarkingAvg: c.layMarkingAvg })
  const total = sizePcsTotal(sizeRows)
  const err = cuttingFormError(form)

  const field = (k: keyof FormDraft, n: number, label: string, unit?: string, hint?: number | null, required?: boolean) => (
    <div className="min-w-0">
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-700">
          <span className="mr-1 text-slate-400">{n}.</span>
          {label}
          {unit && <span className="text-slate-500"> ({unit})</span>}
          {required && <span className="text-red-600"> *</span>}
        </span>
        <NumInput value={f[k]} onValue={(v) => set(k, v)} />
      </label>
      {hint != null && num(hint) !== num(toNum(f[k])) && (
        <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
          Hint: {num(hint)}
          <button type="button" className="rounded px-2 py-1 font-semibold text-indigo-700 hover:bg-indigo-50" onClick={() => set(k, String(hint))}>
            Use
          </button>
        </div>
      )}
    </div>
  )

  return (
    <Card title="Cutting form">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="cutting-form">
        {field('rollWeight', 1, 'Roll Weight', u)}
        {field('layMarkingQty', 2, 'Lay Marking QTY')}
        <div className="min-w-0">
          <span className="mb-1 block text-sm font-medium text-slate-700">
            <span className="mr-1 text-slate-400">3.</span>Lay Marking AVG <span className="text-slate-500">(owner)</span>
          </span>
          <div className={cx(inputCls, 'flex items-center bg-slate-100 font-semibold text-slate-700')} aria-readonly="true" data-testid="lay-avg-readonly">
            {num(c.layMarkingAvg)} {u}
          </div>
        </div>
        {field('onePcAvg', 4, '1 Pc Avg', u, hints.onePcAvg)}
        {field('layQty', 5, 'Lay QTY')}
        {field('cuttingQty', 6, 'Cutting Quantity', 'pcs', hints.cuttingQty, true)}
        {field('consumedFabric', 7, 'Consumed Fabric', u)}
        {field('balance', 8, 'Balance', u, hints.balance)}
      </div>

      <div className="mt-5">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-slate-800">Cut pieces by size</span>
          <span className="text-xs text-slate-500">prefilled as value × Lay QTY · edit if needed</span>
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-slate-300 bg-slate-50 p-2">
          <div className="flex gap-2">
            {sizeRows.map((r) => (
              <label key={r.size} className="w-20 shrink-0 text-center">
                <span className="block text-sm font-bold text-slate-900">{r.size}</span>
                <input
                  inputMode="numeric"
                  className="mt-1 h-12 w-full rounded-md border border-slate-300 bg-white text-center text-base font-semibold"
                  value={sizesTouched ? (bySize[r.size] ?? '') : String(r.pcs || '')}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '')
                    if (!sizesTouched) {
                      setBySize({ ...Object.fromEntries(sizeRows.map((x) => [x.size, String(x.pcs || '')])), [r.size]: v })
                      setSizesTouched(true)
                    } else setBySize({ ...bySize, [r.size]: v })
                  }}
                  aria-label={`Cut pieces ${r.size}`}
                />
              </label>
            ))}
          </div>
        </div>
        <div className={cx('mt-2 text-sm font-semibold', total === form.cuttingQty && total > 0 ? 'text-emerald-700' : 'text-amber-700')}>
          Total {num(total)} / Cutting Quantity {num(form.cuttingQty)}
          {sizesTouched && (
            <button type="button" className="ml-3 text-xs font-semibold text-indigo-700 underline" onClick={() => setSizesTouched(false)}>
              Reset to value × Lay QTY
            </button>
          )}
        </div>
      </div>

      {err && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{err}</p>}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={() => run(() => flow.saveCuttingForm(p.id, c.id, form), 'Saved')}>
          Save
        </Button>
        <Button variant="success" size="lg" disabled={!!err} onClick={() => run(() => flow.submitCutting(p.id, c.id, form), 'Submitted to owner ✓')}>
          Submit
        </Button>
      </div>
    </Card>
  )
}
