import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { draftFromGrid, emptyGrid, gridFromDraft, JobWorkerTag, JobWorkLine, PackedGridEditor, ReceiptModal, ReceiptsTable, StageExtras, type GridDraft } from '../../components/Controls'
import { BomList } from '../../components/ProductionParts'
import { BackLink, ProductionTypeTag, WorkFormView } from '../../components/shared'
import { ActionBar, Badge, Button, Card, cx, EmptyState, Field, Info, Input, NumInput, UnitTag, useRun, useToast } from '../../components/ui'
import { uid } from '../../data/api'
import { EMPTY_FORM, WORK_FIELDS } from '../../data/constants'
import { cuttingSizes, defaultIssuedQty, gridTotal, isJobWork, jobWorkPending, piecesOf, stepOf } from '../../data/derived'
import { loadDraft, loadGridDraft, saveDraft, saveGridDraft } from '../../data/drafts'
import { fmtDate, num, qty, round2, todayISO, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { CuttingBatch, UnitId, WorkForm } from '../../data/types'

export default function UnitProduction() {
  const { id = '' } = useParams()
  const { db, user, receive, submitWork } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const toast = useToast()
  const unit = user!.role as UnitId

  const p = db.productions.find((x) => x.id === id)
  const step = p && stepOf(p, unit)

  const [form, setForm] = useState<WorkForm>(() => {
    const saved = loadDraft(id, unit) ?? step?.form
    if (saved) return saved
    const initReceived = p && unit !== 'cutting' ? String(step?.issuedQty ?? defaultIssuedQty(p) ?? '') : ''
    return {
      ...EMPTY_FORM,
      ...(initReceived && initReceived !== '0' ? { receivedQty: initReceived } : {}),
      processDate: todayISO(),
      ...(unit === 'dispatch'
        ? {
            dispatchInfo: {
              dispatchNo: `DSP-${p?.no ?? '001'}`,
              customer: '',
              dispatchDate: todayISO(),
            },
          }
        : {}),
    }
  })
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
  const totalQty = pieces.reduce((s, r) => s + r.takenQty, 0)
  const earlier = p.steps.filter((s) => s.unit !== unit && s.status === 'confirmed')
  const lumps = pieces.filter((r) => r.piece.type === 'Lump').length
  const job = isJobWork(step)
  const pending = job ? jobWorkPending(step).pending : 0

  const isCutting = unit === 'cutting'
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const batches = form.cuttingBatches ?? []

  const addBatch = () => {
    const nextNo = `B-${batches.length + 1}`
    setForm((x) => ({
      ...x,
      cuttingBatches: [
        ...(x.cuttingBatches ?? []),
        { id: uid(), batchNo: nextNo, sizeGroup: '', sizes: '', pieces: 0, consumed: 0, scrapWastage: 0, reusableLeftover: 0 },
      ],
    }))
  }

  const updateBatch = (batchId: string, patch: Partial<CuttingBatch>) => {
    setForm((x) => ({
      ...x,
      cuttingBatches: (x.cuttingBatches ?? []).map((b) => (b.id === batchId ? { ...b, ...patch } : b)),
    }))
  }

  const applyBatchesToTotals = () => {
    if (!batches.length) return
    const totPcs = batches.reduce((s, b) => s + (b.pieces || 0), 0)
    const totCons = round2(batches.reduce((s, b) => s + (b.consumed || 0), 0))
    const totScrap = round2(batches.reduce((s, b) => s + (b.scrapWastage || 0), 0))
    const totReus = round2(batches.reduce((s, b) => s + (b.reusableLeftover || 0), 0))
    const allSizes = batches
      .map((b) => b.sizes?.trim() || b.sizeGroup?.trim())
      .filter(Boolean)
      .join(', ')
    setForm((x) => ({
      ...x,
      ...(allSizes ? { laySize: allSizes } : {}),
      prodQty: totPcs > 0 ? String(totPcs) : x.prodQty,
      consumed: totCons > 0 ? String(totCons) : x.consumed,
      scrapWastage: String(totScrap),
      wastage: String(totScrap),
      reusableLeftover: String(totReus),
    }))
  }

  const doReceive = () => {
    if (run(() => receive(p.id, unit), `${p.no} received ✓`)) navigate('/u/working')
  }
  const doSubmit = () => {
    if (!form.prodQty.trim()) {
      setError('Production QTY is required')
      document.getElementById('f-prodQty')?.focus()
      return
    }
    const goodQty = toNum(form.prodQty)
    const rejQty = toNum(form.rejectedQty ?? '')
    const recQty = toNum(form.receivedQty ?? '') || step.issuedQty || 0
    if (!isCutting && recQty > 0 && goodQty + rejQty > recQty) {
      setError(`Completed (${num(goodQty)}) + Rejected (${num(rejQty)}) cannot exceed Received (${num(recQty)})`)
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
            <ProductionTypeTag p={p} />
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

        {/* Department Work Form */}
        {step.status === 'received' && !p.closedAt && (
          <Card title={isCutting ? 'Cutting entry & reconciliation' : 'Department work & reconciliation'} action={<span className="text-xs text-slate-500">Draft saved automatically</span>}>
            {isCutting ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {WORK_FIELDS.filter((f) => f.key !== 'wastage').map((f, i) => (
                    <Field
                      key={f.key}
                      label={
                        f.key === 'prodQty'
                          ? `${i + 1}. Good Cut QTY (pcs)`
                          : f.key === 'consumed'
                            ? `${i + 1}. Net Consumed (${u})`
                            : `${i + 1}. ${f.label}`
                      }
                      required={f.required}
                      error={f.required ? error : undefined}
                    >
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
                  <Field label={`7. Scrap Wastage (${u})`}>
                    <NumInput
                      id="f-scrapWastage"
                      value={form.scrapWastage ?? form.wastage ?? ''}
                      onValue={(v) => setForm((x) => ({ ...x, scrapWastage: v, wastage: v }))}
                      placeholder="0"
                    />
                  </Field>
                  <Field label={`8. Reusable Leftover (${u})`}>
                    <NumInput
                      id="f-reusableLeftover"
                      value={form.reusableLeftover ?? ''}
                      onValue={(v) => setForm((x) => ({ ...x, reusableLeftover: v }))}
                      placeholder="0"
                    />
                  </Field>
                  <Field label="Process Date">
                    <Input type="date" value={form.processDate ?? ''} onChange={(e) => setForm((x) => ({ ...x, processDate: e.target.value }))} />
                  </Field>
                  <Field label="Cutting Master / Responsible">
                    <Input value={form.responsible ?? ''} onChange={(e) => setForm((x) => ({ ...x, responsible: e.target.value }))} placeholder="Name" />
                  </Field>
                  <Field label="Remarks" className="sm:col-span-2">
                    <Input value={form.remarks ?? ''} onChange={(e) => setForm((x) => ({ ...x, remarks: e.target.value }))} placeholder="Optional notes" />
                  </Field>
                </div>

                {/* Live Cutting Calculation & Reconciliation */}
                {(() => {
                  const cons = toNum(form.consumed)
                  const scrap = toNum(form.scrapWastage ?? form.wastage ?? '')
                  const reusable = toNum(form.reusableLeftover ?? '')
                  const pcs = toNum(form.prodQty)
                  const avgCons = cons > 0 && pcs > 0 ? Math.round((cons / pcs) * 1000) / 1000 : 0
                  const wastePct = totalQty > 0 ? round2((scrap / totalQty) * 100) : 0
                  const otherBal = round2(totalQty - cons - scrap - reusable)
                  return (
                    <dl className="grid grid-cols-2 gap-3 rounded-lg bg-indigo-50 p-3 text-sm sm:grid-cols-4">
                      <div>
                        <dt className="text-xs font-medium text-indigo-900/70">Issued Fabric</dt>
                        <dd className="font-bold text-indigo-950">{qty(totalQty, p.measure)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-indigo-900/70">Avg Consumption / pc</dt>
                        <dd className="font-bold text-indigo-950">{avgCons > 0 ? `${num(avgCons)} ${u}/pc` : '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-indigo-900/70">Scrap Wastage %</dt>
                        <dd className="font-bold text-red-700">{num(wastePct)}%</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-indigo-900/70">Other / Unreconciled Balance</dt>
                        <dd className={cx('font-bold', otherBal < -0.01 ? 'text-red-700' : 'text-emerald-700')}>{qty(otherBal, p.measure)}</dd>
                      </div>
                    </dl>
                  )
                })()}

                {/* Optional Cutting Batches */}
                <div className="border-t border-slate-100 pt-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cutting batches (optional · by size group)</span>
                    <div className="flex gap-2">
                      {batches.length > 0 && (
                        <>
                          <span className="text-xs text-slate-600">
                            Batches sum: <b>{num(batches.reduce((s, b) => s + (b.pieces || 0), 0))} pcs</b>
                            {toNum(form.prodQty) > 0 && batches.reduce((s, b) => s + (b.pieces || 0), 0) !== toNum(form.prodQty) && (
                              <span className="ml-1 font-semibold text-amber-700">(≠ {num(toNum(form.prodQty))})</span>
                            )}
                          </span>
                          <Button variant="secondary" className="min-h-8 px-2.5 text-xs" onClick={applyBatchesToTotals}>
                            Sum batches into totals
                          </Button>
                        </>
                      )}
                      <Button variant="secondary" className="min-h-8 px-2.5 text-xs" onClick={addBatch}>
                        + Add batch
                      </Button>
                    </div>
                  </div>
                  {batches.length > 0 && (
                    <div className="space-y-2">
                      {batches.map((b) => (
                        <div key={b.id} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50/50 p-2 sm:grid-cols-[5.5rem_1fr_5rem_5.5rem_5.5rem_5.5rem_2.25rem] sm:items-end">
                          <Field label="Batch">
                            <Input value={b.batchNo} onChange={(e) => updateBatch(b.id, { batchNo: e.target.value })} />
                          </Field>
                          <Field label="Size / Group">
                            <Input value={b.sizes ?? ''} placeholder="e.g. S, M, L" onChange={(e) => updateBatch(b.id, { sizes: e.target.value, sizeGroup: e.target.value })} />
                          </Field>
                          <Field label="Pieces">
                            <NumInput value={b.pieces ? String(b.pieces) : ''} onValue={(v) => updateBatch(b.id, { pieces: Math.round(toNum(v)) })} />
                          </Field>
                          <Field label={`Cons (${u})`}>
                            <NumInput value={b.consumed ? String(b.consumed) : ''} onValue={(v) => updateBatch(b.id, { consumed: toNum(v) })} />
                          </Field>
                          <Field label={`Scrap (${u})`}>
                            <NumInput value={b.scrapWastage ? String(b.scrapWastage) : ''} onValue={(v) => updateBatch(b.id, { scrapWastage: toNum(v) })} />
                          </Field>
                          <Field label={`Reus (${u})`}>
                            <NumInput value={b.reusableLeftover ? String(b.reusableLeftover) : ''} onValue={(v) => updateBatch(b.id, { reusableLeftover: toNum(v) })} />
                          </Field>
                          <button
                            type="button"
                            aria-label="Remove batch"
                            onClick={() => setForm((x) => ({ ...x, cuttingBatches: batches.filter((r) => r.id !== b.id) }))}
                            className="grid size-9 place-items-center rounded text-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Received QTY (pcs)">
                    <NumInput
                      id="f-receivedQty"
                      value={form.receivedQty ?? (step.issuedQty != null ? String(step.issuedQty) : '')}
                      onValue={(v) => setForm((x) => ({ ...x, receivedQty: v }))}
                      placeholder={step.issuedQty != null ? String(step.issuedQty) : '0'}
                    />
                  </Field>
                  <Field label="Completed / Good QTY (pcs)" required error={error}>
                    <NumInput
                      id="f-prodQty"
                      value={form.prodQty}
                      onValue={(v) => {
                        setForm((x) => ({ ...x, prodQty: v }))
                        setError('')
                      }}
                    />
                  </Field>
                  <Field label="Rejected QTY (pcs)">
                    <NumInput
                      id="f-rejectedQty"
                      value={form.rejectedQty ?? ''}
                      onValue={(v) => setForm((x) => ({ ...x, rejectedQty: v }))}
                      placeholder="0"
                    />
                  </Field>
                  <Field label="Process Date">
                    <Input type="date" value={form.processDate ?? ''} onChange={(e) => setForm((x) => ({ ...x, processDate: e.target.value }))} />
                  </Field>
                  <Field label="Responsible Person">
                    <Input value={form.responsible ?? ''} onChange={(e) => setForm((x) => ({ ...x, responsible: e.target.value }))} placeholder="Supervisor / Vendor" />
                  </Field>
                  <Field label="Remarks">
                    <Input value={form.remarks ?? ''} onChange={(e) => setForm((x) => ({ ...x, remarks: e.target.value }))} placeholder="Optional notes" />
                  </Field>
                </div>
                {(() => {
                  const rec = toNum(form.receivedQty ?? '') || step.issuedQty || 0
                  const good = toNum(form.prodQty)
                  const rej = toNum(form.rejectedQty ?? '')
                  const pend = round2(rec - good - rej)
                  if (!(rec > 0)) return null
                  return (
                    <div className={cx('flex flex-wrap items-center justify-between gap-2 rounded-lg p-3 text-sm', pend < 0 ? 'bg-red-50 text-red-800' : 'bg-slate-50 text-slate-700')}>
                      <span>
                        Received <b>{num(rec)}</b> · Good <b>{num(good)}</b> · Rejected <b>{num(rej)}</b>
                      </span>
                      <span>
                        Pending: <b className={pend < 0 ? 'text-red-700' : 'text-indigo-700'}>{num(pend)} pcs</b>
                      </span>
                    </div>
                  )
                })()}
                {unit === 'dispatch' && (
                  <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-3">
                    <Field label="Dispatch Number">
                      <Input
                        value={form.dispatchInfo?.dispatchNo ?? `DSP-${p.no}`}
                        onChange={(e) =>
                          setForm((x) => ({
                            ...x,
                            dispatchInfo: {
                              dispatchNo: e.target.value,
                              customer: x.dispatchInfo?.customer ?? '',
                              dispatchDate: x.dispatchInfo?.dispatchDate ?? todayISO(),
                              cartons: x.dispatchInfo?.cartons,
                              vehicleNo: x.dispatchInfo?.vehicleNo,
                              invoiceNo: x.dispatchInfo?.invoiceNo,
                            },
                          }))
                        }
                      />
                    </Field>
                    <Field label="Customer">
                      <Input
                        value={form.dispatchInfo?.customer ?? ''}
                        placeholder="e.g. ABC Garments Wholesale"
                        onChange={(e) =>
                          setForm((x) => ({
                            ...x,
                            dispatchInfo: {
                              dispatchNo: x.dispatchInfo?.dispatchNo ?? `DSP-${p.no}`,
                              customer: e.target.value,
                              dispatchDate: x.dispatchInfo?.dispatchDate ?? todayISO(),
                              cartons: x.dispatchInfo?.cartons,
                              vehicleNo: x.dispatchInfo?.vehicleNo,
                              invoiceNo: x.dispatchInfo?.invoiceNo,
                            },
                          }))
                        }
                      />
                    </Field>
                    <Field label="Cartons">
                      <NumInput
                        inputMode="numeric"
                        value={form.dispatchInfo?.cartons ? String(form.dispatchInfo.cartons) : ''}
                        placeholder="e.g. 10"
                        onValue={(v) =>
                          setForm((x) => ({
                            ...x,
                            dispatchInfo: {
                              dispatchNo: x.dispatchInfo?.dispatchNo ?? `DSP-${p.no}`,
                              customer: x.dispatchInfo?.customer ?? '',
                              dispatchDate: x.dispatchInfo?.dispatchDate ?? todayISO(),
                              cartons: v.trim() ? Math.round(toNum(v)) : undefined,
                              vehicleNo: x.dispatchInfo?.vehicleNo,
                              invoiceNo: x.dispatchInfo?.invoiceNo,
                            },
                          }))
                        }
                      />
                    </Field>
                    <Field label="Dispatch Date">
                      <Input
                        type="date"
                        value={form.dispatchInfo?.dispatchDate ?? todayISO()}
                        onChange={(e) =>
                          setForm((x) => ({
                            ...x,
                            dispatchInfo: {
                              dispatchNo: x.dispatchInfo?.dispatchNo ?? `DSP-${p.no}`,
                              customer: x.dispatchInfo?.customer ?? '',
                              dispatchDate: e.target.value,
                              cartons: x.dispatchInfo?.cartons,
                              vehicleNo: x.dispatchInfo?.vehicleNo,
                              invoiceNo: x.dispatchInfo?.invoiceNo,
                            },
                          }))
                        }
                      />
                    </Field>
                    <Field label="Vehicle / Transport">
                      <Input
                        value={form.dispatchInfo?.vehicleNo ?? ''}
                        placeholder="e.g. TS09-1234"
                        onChange={(e) =>
                          setForm((x) => ({
                            ...x,
                            dispatchInfo: {
                              dispatchNo: x.dispatchInfo?.dispatchNo ?? `DSP-${p.no}`,
                              customer: x.dispatchInfo?.customer ?? '',
                              dispatchDate: x.dispatchInfo?.dispatchDate ?? todayISO(),
                              cartons: x.dispatchInfo?.cartons,
                              vehicleNo: e.target.value,
                              invoiceNo: x.dispatchInfo?.invoiceNo,
                            },
                          }))
                        }
                      />
                    </Field>
                    <Field label="Invoice Reference">
                      <Input
                        value={form.dispatchInfo?.invoiceNo ?? ''}
                        placeholder="e.g. INV-001"
                        onChange={(e) =>
                          setForm((x) => ({
                            ...x,
                            dispatchInfo: {
                              dispatchNo: x.dispatchInfo?.dispatchNo ?? `DSP-${p.no}`,
                              customer: x.dispatchInfo?.customer ?? '',
                              dispatchDate: x.dispatchInfo?.dispatchDate ?? todayISO(),
                              cartons: x.dispatchInfo?.cartons,
                              vehicleNo: x.dispatchInfo?.vehicleNo,
                              invoiceNo: e.target.value,
                            },
                          }))
                        }
                      />
                    </Field>
                  </div>
                )}
              </div>
            )}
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
                  <span className="text-slate-400">{i + 1}.</span> {r.piece.type} · <b>{num(r.takenQty)} {p.measure}</b>
                  <span className="block text-[11px] text-slate-500">
                    {r.inward.no}
                    {r.piece.parcelNo ? ` · Parcel ${r.piece.parcelNo}` : ''}
                  </span>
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
