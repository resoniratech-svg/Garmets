import { useEffect, useState } from 'react'
import { productionTypeInfo, UNIT_IDS, unitInfo } from '../data/constants'
import { costBreakdown, currentIssueNo, currentStep, defaultIssuedQty, editableUnits, fabricWastage, fabricIssued, isJobWork, jobWorkerNames, jobWorkPending, neverSent, nextIssueNo, productionTypeOf, sendOptions, stepOf } from '../data/derived'
import { fmtDate, money, num, qty, round2, toNum } from '../data/format'
import { useData } from '../data/store'
import type { DoneBy, UnitId } from '../data/types'
import { JobWorkerTag, StageExtras } from './Controls'
import { ProductionTypeTag, WorkFormView } from './shared'
import { Button, Combo, cx, Field, Modal, NumInput, Segmented, TextArea, UnitTag, useRun } from './ui'

/** Owner checks a unit's submission: Confirm ✓ or Send back with a note. */
export function CheckModal({ productionId, onClose }: { productionId: string | null; onClose: () => void }) {
  const { db, confirmStep, sendBack } = useData()
  const run = useRun()
  const [mode, setMode] = useState<'view' | 'back'>('view')
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const p = db.productions.find((x) => x.id === productionId)
  const step = p && currentStep(p)

  useEffect(() => {
    setMode('view')
    setNote('')
    setReason('')
    setError('')
  }, [productionId])

  if (!p || !step || step.status !== 'submitted') return null

  const u = unitInfo(step.unit)
  const pending = isJobWork(step) ? jobWorkPending(step).pending : 0
  const cuttingCost = step.unit === 'cutting' ? costBreakdown(db, p) : null
  const doConfirm = () => {
    if (pending > 0 && !reason.trim()) {
      setError(`Write why you confirm with ${num(pending)} pcs pending`)
      return
    }
    const closes = step.unit === 'dispatch'
    let msg = 'Confirmed ✓'
    if (closes) {
      // include this last submission, which is about to be confirmed
      const issued = fabricIssued(db, p)
      const total = round2(fabricWastage(p) + toNum(step.form?.wastage ?? ''))
      const pct = issued > 0 ? round2((total / issued) * 100) : 0
      msg = `${p.no} – Production CLOSED ✓ · Wastage ${qty(total, p.measure)} (${num(pct)}%)`
    }
    if (run(() => confirmStep(p.id, reason), msg)) onClose()
  }
  const doSendBack = () => {
    if (!note.trim()) {
      setError('Write what the unit needs to fix')
      return
    }
    if (run(() => sendBack(p.id, note), `Sent back to ${u.name}`)) onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Check ${p.no}`}
      footer={
        mode === 'view' ? (
          <>
            <Button variant="danger" onClick={() => setMode('back')}>
              Send back
            </Button>
            <Button variant="success" onClick={doConfirm}>
              {step.unit === 'dispatch' ? 'Confirm & close ✓' : 'Confirm ✓'}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => setMode('view')}>
              Cancel
            </Button>
            <Button variant="danger" className="!bg-red-600 !text-white hover:!bg-red-700" onClick={doSendBack}>
              Send back
            </Button>
          </>
        )
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <UnitTag unit={step.unit} /> <JobWorkerTag step={step} /> <b>{currentIssueNo(p)}</b> · submitted on {fmtDate(step.submittedAt)}
        <span className="w-full font-medium text-slate-800">
          {p.style.styleName} / {p.style.styleId} · {p.style.product}
        </span>
      </div>
      <WorkFormView form={step.form} />
      <StageExtras step={step} />
      {cuttingCost && cuttingCost.pieces > 0 && (
        <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 p-3.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-indigo-800">
            One Piece Production Cost ({num(cuttingCost.pieces)} cut pcs)
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-lg bg-white px-3 py-2 shadow-sm">
              <span className="block text-xs text-slate-500">With wastage</span>
              <span className="text-xl font-bold text-indigo-700">{money(cuttingCost.perPiece)}/pc</span>
              <span className="block text-[11px] text-slate-500">Total {money(cuttingCost.total)}</span>
            </div>
            <div className="rounded-lg bg-white px-3 py-2 shadow-sm">
              <span className="block text-xs text-slate-500">Without wastage</span>
              <span className="text-xl font-bold text-emerald-700">{money(cuttingCost.perPieceWithoutWastage)}/pc</span>
              <span className="block text-[11px] text-slate-500">Total {money(cuttingCost.totalWithoutWastage)}</span>
            </div>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-indigo-200/70 pt-2 text-xs text-indigo-900 sm:grid-cols-4">
            <div>
              <span className="block text-indigo-700/80">Fabric / pc</span>
              <b>{money(cuttingCost.fabricPerPiece)}</b>
            </div>
            <div>
              <span className="block text-indigo-700/80">Wastage / pc</span>
              <b className="text-red-700">{money(cuttingCost.wastagePerPiece)}</b>
            </div>
            <div>
              <span className="block text-indigo-700/80">BOM / pc</span>
              <b>{money(cuttingCost.bomPerPiece)}</b>
            </div>
            <div>
              <span className="block text-indigo-700/80">Charges / pc</span>
              <b>{money(cuttingCost.chargesPerPiece)}</b>
            </div>
          </div>
        </div>
      )}
      {pending > 0 && mode === 'view' && (
        <div className="mt-4">
          <Field label={`${num(pending)} pcs still pending – reason to confirm anyway`} required error={error}>
            <TextArea
              value={reason}
              placeholder="e.g. Job worker will send the rest with the next lot"
              onChange={(e) => {
                setReason(e.target.value)
                setError('')
              }}
            />
          </Field>
        </div>
      )}
      {step.unit === 'dispatch' && mode === 'view' && (
        <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Confirming Dispatching will close this production. It can't be changed after that.</p>
      )}
      {mode === 'back' && (
        <div className="mt-4">
          <Field label={`Note for ${u.name}`} required error={error}>
            <TextArea
              autoFocus
              value={note}
              placeholder="What should they fix?"
              onChange={(e) => {
                setNote(e.target.value)
                setError('')
              }}
            />
          </Field>
        </div>
      )}
    </Modal>
  )
}

/** Pick the next unit (only ticked units not done yet; Dispatching last). */
export function SendModal({
  productionId,
  onClose,
  onSent,
}: {
  productionId: string | null
  onClose: () => void
  onSent?: () => void
}) {
  const { db, sendToUnit } = useData()
  const run = useRun()
  const [pick, setPick] = useState<UnitId | null>(null)
  const [editing, setEditing] = useState(false)
  const [issued, setIssued] = useState('')
  const [doneBy, setDoneBy] = useState<DoneBy>('own')
  const [worker, setWorker] = useState('')
  const [error, setError] = useState('')
  const p = db.productions.find((x) => x.id === productionId)
  const defIssued = p ? defaultIssuedQty(p) : 0

  useEffect(() => {
    if (p && neverSent(p) && sendOptions(p).some((o) => o.unit === 'cutting' && o.allowed)) {
      setPick('cutting')
    } else {
      setPick(null)
    }
    setEditing(false)
    setIssued(defIssued > 0 ? String(defIssued) : '')
    setDoneBy('own')
    setWorker('')
    setError('')
  }, [productionId, defIssued, p])

  if (!p || p.closedAt || p.current) return null
  if (editing) return <StagesModal productionId={p.id} onClose={() => setEditing(false)} />
  const options = sendOptions(p)
  const first = neverSent(p)
  const picked = options.find((o) => o.unit === pick)
  const qtyOptional = pick === 'cutting' && doneBy === 'own'

  const send = () => {
    if (!pick) return
    const n = toNum(issued)
    if (issued.trim() !== '' || !qtyOptional) {
      if (!(n > 0) || !Number.isInteger(n)) return setError('Enter the issued qty (whole pieces)')
    }
    if (doneBy === 'jobWorker' && !worker.trim()) return setError("Enter the job worker's name")
    const issue = nextIssueNo(p)
    const to = doneBy === 'jobWorker' ? `${worker.trim()} (${unitInfo(pick).short})` : unitInfo(pick).name
    if (run(() => sendToUnit(p.id, pick, { issuedQty: n > 0 ? n : undefined, doneBy, jobWorker: worker }), `Sent to ${to} ✓ · ${issue}`)) {
      onSent?.()
      onClose()
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={first ? 'Send to which unit first?' : 'Send to next unit'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Later
          </Button>
          <Button disabled={!pick} onClick={send}>
            Send
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">
        {p.no} · {p.style.styleName} / {p.style.styleId}
      </p>
      <p className="mb-3 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
        Material Issue for this stage: <b>{nextIssueNo(p)}</b>
      </p>
      <div className="space-y-2" role="radiogroup">
        {options.map((o) => (
          <label
            key={o.unit}
            className={cx(
              'flex min-h-14 items-center gap-3 rounded-xl border px-4 py-2',
              !o.allowed && 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-70',
              o.allowed && pick === o.unit && 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200',
              o.allowed && pick !== o.unit && 'cursor-pointer border-slate-200 hover:border-indigo-300',
            )}
          >
            <input
              type="radio"
              name="send-unit"
              className="size-5"
              disabled={!o.allowed}
              checked={pick === o.unit}
              onChange={() => setPick(o.unit)}
            />
            <span className="flex-1">
              <UnitTag unit={o.unit} />
              {o.reason && <span className="mt-1 block text-xs text-slate-500">{o.skips ? '⏭ ' : '🔒 '}{o.reason}</span>}
            </span>
          </label>
        ))}
      </div>
      {picked?.skips && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Going straight to Dispatching removes <b>{picked.skips.map((u) => unitInfo(u).name).join(', ')}</b> from this job card.
        </p>
      )}
      <button type="button" onClick={() => setEditing(true)} className="mt-3 text-sm font-semibold text-indigo-700 hover:underline">
        ✎ Add or remove stages
      </button>
      <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
        <Field label={qtyOptional ? 'Issued Qty (pcs, optional)' : 'Issued Qty (pcs)'} required={!qtyOptional}>
          <NumInput
            inputMode="numeric"
            value={issued}
            placeholder={qtyOptional ? 'From Cutting' : ''}
            onValue={(v) => {
              setIssued(v.replace('.', ''))
              setError('')
            }}
          />
        </Field>
        <Field label="Done by">
          <Segmented
            className="flex w-full"
            value={doneBy}
            onChange={(v) => {
              setDoneBy(v)
              setError('')
            }}
            options={[
              { value: 'own', label: 'Own unit' },
              { value: 'jobWorker', label: 'Job worker' },
            ]}
          />
        </Field>
        {doneBy === 'jobWorker' && (
          <Field label="Job worker name" required className="sm:col-span-2">
            <Combo
              value={worker}
              options={jobWorkerNames(db)}
              placeholder="e.g. SS Garment"
              onValue={(v) => {
                setWorker(v)
                setError('')
              }}
            />
          </Field>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </Modal>
  )
}

/** Owner adds a forgotten stage or removes one not needed. Sent stages and Dispatching are locked. */
export function StagesModal({ productionId, onClose }: { productionId: string | null; onClose: () => void }) {
  const { db, setStages } = useData()
  const run = useRun()
  const p = db.productions.find((x) => x.id === productionId)
  // null = not changed yet, so it shows the job card as it is now
  const [changed, setChanged] = useState<UnitId[] | null>(null)

  useEffect(() => setChanged(null), [productionId])

  if (!p || p.closedAt) return null
  const editable = editableUnits(p)
  const pt = productionTypeOf(p)
  const ptInfo = productionTypeInfo(pt)
  const ticked = changed ?? p.steps.map((s) => s.unit)
  const toggle = (u: UnitId) => setChanged(ticked.includes(u) ? ticked.filter((x) => x !== u) : [...ticked, u])
  const resetDefaults = () => {
    const locked = UNIT_IDS.filter((u) => !editable.includes(u))
    setChanged(UNIT_IDS.filter((u) => locked.includes(u) || ptInfo.defaultUnits.includes(u)))
  }
  const save = () => {
    if (run(() => setStages(p.id, ticked), 'Stages updated ✓')) onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit stages"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>Save stages</Button>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <span>
            {p.no} · {p.style.styleName} / {p.style.styleId}
          </span>
          <ProductionTypeTag p={p} />
        </p>
        <button type="button" onClick={resetDefaults} className="text-xs font-semibold text-indigo-700 hover:underline">
          Use {ptInfo.short} defaults
        </button>
      </div>
      <div className="space-y-2">
        {UNIT_IDS.map((u) => {
          const locked = !editable.includes(u)
          const step = stepOf(p, u)
          const isDefault = ptInfo.defaultUnits.includes(u)
          const why = u === 'dispatch' ? 'Always the last stage' : step?.issueNo ? `Already sent · ${step.issueNo}` : 'Already sent'
          return (
            <label
              key={u}
              className={cx(
                'flex min-h-14 items-center gap-3 rounded-xl border px-4 py-2',
                locked ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-70' : 'cursor-pointer border-slate-200 hover:border-indigo-300',
                !locked && ticked.includes(u) && 'border-indigo-500 bg-indigo-50',
              )}
            >
              <input type="checkbox" className="size-5" disabled={locked} checked={locked ? true : ticked.includes(u)} onChange={() => toggle(u)} />
              <span className="flex-1">
                <UnitTag unit={u} />
                {locked && <span className="mt-1 block text-xs text-slate-500">🔒 {why}</span>}
              </span>
              {!locked && isDefault && <span className="text-xs font-medium text-indigo-700">Default</span>}
            </label>
          )
        })}
      </div>
      <p className="mt-3 text-xs text-slate-500">Tick a stage to add it, untick to remove it. Stages already sent can’t be changed.</p>
    </Modal>
  )
}
