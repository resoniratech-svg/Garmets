import { useEffect, useState } from 'react'
import { allSectionOrder, CHARGE_BASES, productionTypeInfo, unitChargeKey, unitInfo } from '../data/constants'
import { costBreakdown, currentIssueNo, currentStep, defaultIssuedQty, editableUnits, fabricWastage, fabricIssued, isJobWork, jobWorkerNames, jobWorkPending, neverSent, nextIssueNo, productionTypeOf, resolveVendorRate, sendOptions, stepOf } from '../data/derived'
import { fmtDate, money, num, qty, round2, toNum } from '../data/format'
import { useData } from '../data/store'
import type { ChargeBasis, DoneBy, UnitId } from '../data/types'
import { JobWorkerTag, StageExtras } from './Controls'
import { ProductionTypeTag, WorkFormView } from './shared'
import { Button, Combo, cx, Field, Modal, NumInput, Segmented, Select, TextArea, UnitTag, useRun } from './ui'

/** Owner checks a unit's submission: Confirm ✓ or Send back with a note. */
export function CheckModal({
  productionId,
  onClose,
  inline = false,
}: {
  productionId: string | null
  onClose: () => void
  inline?: boolean
}) {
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

  const footerButtons =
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

  const body = (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <UnitTag unit={step.unit} /> <JobWorkerTag step={step} /> <b>{currentIssueNo(p)}</b> · submitted on {fmtDate(step.submittedAt)}
        <span className="w-full font-medium text-slate-800">
          {p.style.styleName} / {p.style.styleId} · {p.style.product}
        </span>
      </div>
      <WorkFormView form={step.form} colourImages={db.colourImages} />
      <StageExtras step={step} />
      {cuttingCost && cuttingCost.byCutting.length > 1 && (
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-700">
            Per-Cutting Cost Breakdown ({cuttingCost.byCutting.length} entries)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50/70 text-[10px] uppercase text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-2.5 py-1.5 font-semibold">Cutting</th>
                  <th className="px-2.5 py-1.5 font-semibold">Style</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Pcs</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Fabric</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">BOM+Chg</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Cost / pc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cuttingCost.byCutting.map((cb) => (
                  <tr key={cb.entryId}>
                    <td className="px-2.5 py-1.5 font-semibold text-slate-900">
                      {cb.name} <span className="text-[10px] font-normal text-slate-500">({cb.measure.toUpperCase()})</span>
                    </td>
                    <td className="px-2.5 py-1.5 text-slate-700">{cb.style.styleName}</td>
                    <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums">{num(cb.pieces)}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">{money(cb.fabric)}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">{money(round2(cb.bomTotal + cb.chargesTotal))}</td>
                    <td className="px-2.5 py-1.5 text-right font-bold tabular-nums text-indigo-700">
                      {cb.pieces > 0 ? money(cb.perPiece) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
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
              <span className="block text-[11px] font-medium text-red-700">
                {qty(cuttingCost.wastage, p.measure)} · {num(cuttingCost.wastagePct)}%
              </span>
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
    </>
  )

  if (inline) {
    return (
      <div className="rounded-xl border-2 border-indigo-300 bg-white p-4 shadow-sm md:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <h2 className="text-lg font-bold text-slate-900">Check {p.no}</h2>
          <Button variant="secondary" className="!min-h-9 !px-3 text-sm" onClick={onClose}>
            Close
          </Button>
        </div>
        {body}
        <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">{footerButtons}</div>
      </div>
    )
  }

  return (
    <Modal open onClose={onClose} title={`Check ${p.no}`} footer={footerButtons}>
      {body}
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
  const [rateStr, setRateStr] = useState('')
  const [rateBasis, setRateBasis] = useState<ChargeBasis>('per_piece')
  const [saveToRateCard, setSaveToRateCard] = useState(true)
  const [error, setError] = useState('')
  const p = db.productions.find((x) => x.id === productionId)
  const defIssued = p ? defaultIssuedQty(p) : 0

  const defaultForStageAndWorker = (unit: UnitId | null, nextWorker: string): { rate: string; basis: ChargeBasis; source: 'saved' | 'prod' | 'none' } => {
    if (!p || !unit) return { rate: '', basis: 'per_piece', source: 'none' }
    const ck = unitChargeKey(unit)
    if (!ck) return { rate: '', basis: 'per_piece', source: 'none' }
    const vr = nextWorker.trim() ? resolveVendorRate(db, nextWorker, ck, p.style) : undefined
    const vrCompat = vr && !((vr.basis === 'per_kg' && p.measure !== 'kg') || (vr.basis === 'per_m' && p.measure !== 'm'))
    if (vr && vrCompat) {
      return { rate: String(vr.rate), basis: vr.basis, source: 'saved' }
    }
    const cfg = p.processCharges?.find((c) => c.key === ck)
    const cfgRate = cfg ? (cfg.enabled ? cfg.rate : 0) : (p.charges?.[ck] ?? 0)
    const cfgBasis: ChargeBasis = cfg?.basis ?? 'per_piece'
    const safeBasis: ChargeBasis =
      (cfgBasis === 'per_kg' && p.measure !== 'kg') || (cfgBasis === 'per_m' && p.measure !== 'm') ? 'per_piece' : cfgBasis
    return { rate: cfgRate > 0 ? String(cfgRate) : '', basis: safeBasis, source: cfgRate > 0 ? 'prod' : 'none' }
  }

  useEffect(() => {
    const firstPick = p && neverSent(p) && sendOptions(p).some((o) => o.unit === 'cutting' && o.allowed) ? ('cutting' as UnitId) : null
    const ck = firstPick ? unitChargeKey(firstPick) : null
    const cfg = p && ck ? p.processCharges?.find((c) => c.key === ck) : undefined
    const initDoneBy: DoneBy = cfg?.doneBy === 'jobWorker' && cfg.vendor?.trim() ? 'jobWorker' : 'own'
    const initWorker = initDoneBy === 'jobWorker' ? cfg!.vendor!.trim() : ''
    setPick(firstPick)
    setEditing(false)
    setIssued(defIssued > 0 ? String(defIssued) : '')
    setDoneBy(initDoneBy)
    setWorker(initWorker)
    const def = defaultForStageAndWorker(firstPick, initWorker)
    setRateStr(def.rate)
    setRateBasis(def.basis)
    setSaveToRateCard(true)
    setError('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productionId, defIssued, p])

  if (!p || p.closedAt || p.current) return null
  if (editing) return <StagesModal productionId={p.id} onClose={() => setEditing(false)} />
  const options = sendOptions(p)
  const first = neverSent(p)
  const picked = options.find((o) => o.unit === pick)
  const qtyOptional = pick === 'cutting' && doneBy === 'own'
  const stageChargeKey = pick ? unitChargeKey(pick) : null
  const matchedVr = stageChargeKey && worker.trim() ? resolveVendorRate(db, worker, stageChargeKey, p.style) : undefined
  const allowedBases = CHARGE_BASES.filter((b) => !(b.value === 'per_kg' && p.measure !== 'kg') && !(b.value === 'per_m' && p.measure !== 'm'))

  const handlePickStage = (u: UnitId) => {
    setPick(u)
    const ck = unitChargeKey(u)
    const cfg = ck ? p.processCharges?.find((c) => c.key === ck) : undefined
    const nextWorker = cfg?.doneBy === 'jobWorker' && cfg.vendor?.trim() ? cfg.vendor.trim() : worker
    if (cfg) {
      setDoneBy(cfg.doneBy === 'jobWorker' && cfg.vendor?.trim() ? 'jobWorker' : 'own')
      setWorker(cfg.doneBy === 'jobWorker' && cfg.vendor?.trim() ? cfg.vendor.trim() : '')
    }
    const def = defaultForStageAndWorker(u, cfg ? (cfg.doneBy === 'jobWorker' ? nextWorker : '') : nextWorker)
    setRateStr(def.rate)
    setRateBasis(def.basis)
    setError('')
  }

  const handleWorkerChange = (nextWorker: string) => {
    setWorker(nextWorker)
    setError('')
    const def = defaultForStageAndWorker(pick, nextWorker)
    if (def.source === 'saved') {
      setRateStr(def.rate)
      setRateBasis(def.basis)
    } else if (!rateStr.trim() && def.rate) {
      setRateStr(def.rate)
      setRateBasis(def.basis)
    }
  }

  const send = () => {
    if (!pick) return
    const n = toNum(issued)
    if (issued.trim() !== '' || !qtyOptional) {
      if (!(n > 0) || !Number.isInteger(n)) return setError('Enter the issued qty (whole pieces)')
    }
    if (doneBy === 'jobWorker' && !worker.trim()) return setError("Enter the job worker's name")
    const rateNum = stageChargeKey ? (rateStr.trim() === '' ? undefined : round2(toNum(rateStr))) : undefined
    const issue = nextIssueNo(p)
    const to = doneBy === 'jobWorker' ? `${worker.trim()} (${unitInfo(pick).short})` : unitInfo(pick).name
    if (
      run(
        () =>
          sendToUnit(p.id, pick, {
            issuedQty: n > 0 ? n : undefined,
            doneBy,
            jobWorker: worker,
            ...(doneBy === 'jobWorker' && rateNum != null ? { rate: rateNum, rateBasis, saveRate: saveToRateCard } : {}),
          }),
        `Sent to ${to} ✓ · ${issue}`,
      )
    ) {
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
              onChange={() => handlePickStage(o.unit)}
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
          <>
            <Field label="Job worker / vendor name" required className="sm:col-span-2">
              <Combo
                value={worker}
                options={jobWorkerNames(db)}
                placeholder="e.g. Job Worker A"
                onValue={handleWorkerChange}
              />
            </Field>
            {stageChargeKey && (
              <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_8.5rem] sm:items-end">
                  <Field
                    label={
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span>{unitInfo(pick!).short} Charge Rate (₹)</span>
                        {matchedVr && (
                          <span className="text-[11px] font-medium text-emerald-700">
                            Saved rate: {money(matchedVr.rate)}
                            {CHARGE_BASES.find((b) => b.value === matchedVr.basis)?.short ?? '/pc'}
                          </span>
                        )}
                      </span>
                    }
                  >
                    <NumInput
                      value={rateStr}
                      placeholder="0"
                      onValue={(v) => {
                        setRateStr(v)
                        setError('')
                      }}
                    />
                  </Field>
                  <Field label="Basis">
                    <Select value={rateBasis} onChange={(e) => setRateBasis(e.target.value as ChargeBasis)}>
                      {allowedBases.map((b) => (
                        <option key={b.value} value={b.value}>
                          {b.label} ({b.short})
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={saveToRateCard}
                    onChange={(e) => setSaveToRateCard(e.target.checked)}
                  />
                  <span>Remember this rate for {worker.trim() || 'this job worker'}</span>
                </label>
              </div>
            )}
          </>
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
  const sectionIds = allSectionOrder(db)
  const resetDefaults = () => {
    const locked = sectionIds.filter((u) => !editable.includes(u))
    setChanged(sectionIds.filter((u) => locked.includes(u) || ptInfo.defaultUnits.includes(u)))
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
        {sectionIds.map((u) => {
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
