import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { draftFromGrid, emptyGrid, gridFromDraft, JobWorkerTag, JobWorkLine, PackedGridEditor, ReceiptModal, ReceiptsTable, StageExtras, type GridDraft } from '../../components/Controls'
import { BomList } from '../../components/ProductionParts'
import { BackLink, WorkFormView } from '../../components/shared'
import { ActionBar, Badge, Button, Card, EmptyState, Field, Info, Input, NumInput, UnitTag, useRun, useToast } from '../../components/ui'
import { EMPTY_FORM, WORK_FIELDS } from '../../data/constants'
import { cuttingSizes, gridTotal, isJobWork, jobWorkPending, piecesOf, stepOf } from '../../data/derived'
import { loadDraft, loadGridDraft, saveDraft, saveGridDraft } from '../../data/drafts'
import { fmtDate, num, qty, round2, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { UnitId, WorkForm } from '../../data/types'

export default function UnitProduction() {
  const { id = '' } = useParams()
  const { db, user, receive, submitWork } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const toast = useToast()
  const unit = user!.role as UnitId

  const p = db.productions.find((x) => x.id === id)
  const step = p && stepOf(p, unit)

  const [form, setForm] = useState<WorkForm>(() => loadDraft(id, unit) ?? step?.form ?? EMPTY_FORM)
  const [error, setError] = useState('')
  const [gridError, setGridError] = useState('')
  const [receiptOpen, setReceiptOpen] = useState(false)
  const packing = unit === 'packing'
  const [grid, setGrid] = useState<GridDraft>(
    () => loadGridDraft<GridDraft>(id, unit) ?? (step?.packedGrid?.length ? draftFromGrid(step.packedGrid) : emptyGrid(p ? cuttingSizes(p) : [])),
  )

  // Keep the draft on every change so a refresh does not lose it
  const working = !!p && !p.closedAt && step?.status === 'received'
  useEffect(() => {
    if (working) saveDraft(id, unit, form)
  }, [working, id, unit, form])
  useEffect(() => {
    if (working && packing) saveGridDraft(id, unit, grid)
  }, [working, packing, id, unit, grid])

  if (!p || !step || step.status === 'not_started')
    return (
      <>
        <BackLink to="/u/new" label="Back" />
        <EmptyState title="This production is not with your unit" />
      </>
    )

  const backTo = step.status === 'sent' ? '/u/new' : step.status === 'received' ? '/u/working' : '/u/done'
  const pieces = piecesOf(db, p)
  const totalQty = pieces.reduce((s, r) => s + r.piece.qty, 0)
  const earlier = p.steps.filter((s) => s.unit !== unit && s.status === 'confirmed')
  const lumps = pieces.filter((r) => r.piece.type === 'Lump').length
  const job = isJobWork(step)
  const pending = job ? jobWorkPending(step).pending : 0

  const doReceive = () => {
    if (run(() => receive(p.id, unit), `${p.no} received ✓`)) navigate('/u/working')
  }
  const doSubmit = () => {
    if (!form.prodQty.trim()) {
      setError('Production QTY is required')
      document.getElementById('f-prodQty')?.focus()
      return
    }
    const cells = packing ? gridFromDraft(grid) : undefined
    if (packing) {
      const total = gridTotal(cells)
      if (round2(total) !== round2(toNum(form.prodQty))) {
        toast.error(`Colour & size total ${num(total)} ≠ Production QTY ${num(toNum(form.prodQty))}`)
        return
      }
      if (cells!.some((c) => !c.colour || !c.size)) {
        setGridError('Every row needs a colour and every column a size')
        return
      }
    }
    if (run(() => submitWork(p.id, unit, form, cells), `${p.no} submitted ✓ · waiting for owner`)) navigate('/u/done')
  }

  return (
    <>
      <BackLink to={backTo} label={step.status === 'sent' ? 'New' : step.status === 'received' ? 'Working' : 'Done'} />

      <div className="space-y-4">
        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold">{p.no}</h1>
            {step.issueNo && <span className="rounded-lg bg-indigo-50 px-2 py-0.5 text-sm font-bold text-indigo-700">{step.issueNo}</span>}
            <UnitTag unit={unit} />
            <JobWorkerTag step={step} />
            {p.closedAt ? (
              <Badge tone="green">Closed</Badge>
            ) : step.status === 'submitted' ? (
              <Badge tone="amber">Waiting for owner</Badge>
            ) : step.status === 'confirmed' ? (
              <Badge tone="green">Confirmed ✓</Badge>
            ) : null}
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
            <Info label="Style">
              {p.style.styleName} / {p.style.styleId}
            </Info>
            <Info label="Product">{p.style.product}</Info>
            <Info label="Gender">{p.style.gender}</Info>
            <Info label="Model">{p.style.model}</Info>
            <Info label="Sleeves">{p.style.sleeves}</Info>
            <Info label="Fabric">{p.style.fabric}</Info>
            <Info label="Box Mode">{p.style.boxMode && `${p.style.boxMode} pcs / box`}</Info>
            <Info label="Sent on">{fmtDate(step.sentAt)}</Info>
            <Info label="Issued Qty">{step.issuedQty != null ? `${num(step.issuedQty)} pcs` : ''}</Info>
          </dl>
          <Link
            to={`/u/p/${p.id}/jobcard`}
            className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            🖨 Job Card
          </Link>
        </Card>

        {step.status === 'received' && step.note && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
            <p className="font-semibold">Sent back by the owner</p>
            <p className="mt-1">{step.note}</p>
            <p className="mt-2 text-sm">Fix the form below and submit again.</p>
          </div>
        )}

        {job && (
          <Card
            title={`Job worker · ${step.jobWorker}`}
            action={
              !p.closedAt &&
              (step.status === 'sent' || step.status === 'received') && (
                <Button variant="secondary" className="min-h-9 px-3 text-sm" onClick={() => setReceiptOpen(true)}>
                  Record receipt
                </Button>
              )
            }
          >
            <JobWorkLine step={step} className="mb-3" />
            <ReceiptsTable step={step} />
          </Card>
        )}

        {/* The 7-field form */}
        {step.status === 'received' && !p.closedAt && (
          <Card title="Your work" action={<span className="text-xs text-slate-500">Draft saved automatically</span>}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {WORK_FIELDS.map((f, i) => (
                <Field key={f.key} label={`${i + 1}. ${f.label}`} required={f.required} error={f.required ? error : undefined}>
                  {f.numeric ? (
                    <NumInput
                      id={`f-${f.key}`}
                      value={form[f.key]}
                      onValue={(v) => {
                        setForm((x) => ({ ...x, [f.key]: v }))
                        if (f.required) setError('')
                      }}
                    />
                  ) : (
                    <Input id={`f-${f.key}`} value={form[f.key]} onChange={(e) => setForm((x) => ({ ...x, [f.key]: e.target.value }))} />
                  )}
                </Field>
              ))}
            </div>
          </Card>
        )}

        {packing && step.status === 'received' && !p.closedAt && (
          <Card title="Packed pieces by colour & size" action={<span className="text-xs text-slate-500">Total must equal Production QTY</span>}>
            <PackedGridEditor
              value={grid}
              prodQty={form.prodQty}
              onChange={(g) => {
                setGrid(g)
                setGridError('')
              }}
            />
            {gridError && <p className="mt-2 text-sm font-medium text-red-600">{gridError}</p>}
          </Card>
        )}

        {(step.status === 'submitted' || step.status === 'confirmed') && (
          <Card title="What you submitted">
            <WorkFormView form={step.form} />
            {packing && <StageExtras step={step} />}
          </Card>
        )}

        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <Card title="Materials to check">
            <p className="mb-2 text-sm text-slate-600">
              {pieces.length} pieces · {lumps} lump{lumps === 1 ? '' : 's'} · {pieces.length - lumps} roll{pieces.length - lumps === 1 ? '' : 's'} · <b>{qty(totalQty, p.measure)}</b>
            </p>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {pieces.map((r, i) => (
                <li key={r.piece.id} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  <span className="text-slate-400">{i + 1}.</span> {r.piece.type} · <b>{num(r.piece.qty)} {p.measure}</b>
                </li>
              ))}
            </ul>
            <h3 className="mt-4 mb-1 text-sm font-semibold text-slate-900">BOM items</h3>
            <BomList bom={p.bom} showMoney={false} />
          </Card>

          <Card title="Earlier units">
            {earlier.length === 0 ? (
              <p className="text-sm text-slate-500">No earlier unit has finished yet.</p>
            ) : (
              <div className="space-y-4">
                {earlier.map((s) => (
                  <div key={s.unit}>
                    <div className="mb-2 flex items-center gap-2">
                      <UnitTag unit={s.unit} />
                      <span className="text-xs text-slate-500">
                        {s.issueNo} · {fmtDate(s.submittedAt)}
                      </span>
                    </div>
                    <WorkFormView form={s.form} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {!p.closedAt && step.status === 'sent' && (
        <ActionBar>
          <Button size="lg" variant="success" onClick={doReceive}>
            Received ✓
          </Button>
        </ActionBar>
      )}
      {!p.closedAt && step.status === 'received' && (
        <ActionBar>
          <Button size="lg" disabled={pending > 0} onClick={doSubmit}>
            {pending > 0 ? `${num(pending)} pcs still pending` : 'Submit'}
          </Button>
        </ActionBar>
      )}
      <ReceiptModal productionId={receiptOpen ? p.id : null} unit={receiptOpen ? unit : null} onClose={() => setReceiptOpen(false)} />
    </>
  )
}
