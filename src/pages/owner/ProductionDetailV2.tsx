import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { BackLink } from '../../components/shared'
import { CuttingFields, fromCuttingDraft, toCuttingDraft, SizeGridView, type CuttingDraft } from '../../components/flow/CuttingFields'
import { SendNextModal } from '../../components/flow/SendNextModal'
import { CuttingFormView, CuttingStatusBadge, IssueStatusBadge, JobCardView, PanelsTable, ReceiptsList, Stat } from '../../components/flow/views'
import { Badge, Button, Card, cx, Field, Modal, NumInput, PageTitle, Segmented, TextArea, useRun } from '../../components/ui'
import {
  chargesByPerson,
  cuttingDisplayColour,
  cuttingLabel,
  cuttingSummary,
  cuttingsOf,
  inwardFabricOfPiece,
  issuePending,
  issuesOf,
  newFormatStatus,
  partsReadyForNext,
  personName,
  pieceCode,
  piecesPerLay,
  productionCost,
  sectionName,
  sizeStates,
  avgRateOf,
} from '../../data/derived'
import { describeParts } from '../../data/flowApi'
import { fmtDate, money, num, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { Cutting, Issue, PieceType, Production } from '../../data/types'

export default function ProductionDetailV2({ p }: { p: Production }) {
  const { db, flow } = useData()
  const run = useRun()
  const people = db.people ?? []
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const status = newFormatStatus(p)
  const closed = !!p.closedAt
  const fabricName = pieceFabric(p, db) || p.style?.fabric || 'Fabric'
  const [editing, setEditing] = useState<{ cutting?: Cutting; endBitsFrom?: { label: string; qty: number; colour: string } } | null>(null)
  const [checking, setChecking] = useState<Cutting | null>(null)
  const [viewIssue, setViewIssue] = useState<Issue | null>(null)
  const [sendOpen, setSendOpen] = useState(false)
  const [returnOpen, setReturnOpen] = useState(false)
  const ready = partsReadyForNext(p)
  const cs = cuttingsOf(p)
  const iss = issuesOf(p)

  const endBitsCutting = () => {
    let made: Cutting | undefined
    if (run(() => (made = flow.createEndBitsCutting(p.id)), 'End bits cutting added')) setEditing({ cutting: made })
  }

  return (
    <div className="space-y-5">
      <BackLink to="/production" label="Production" />
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-2">
            {p.no} <Badge tone={status.tone}>{status.label}</Badge>
          </span>
        }
        sub={`${p.miId} · ${fabricName} · ${num(cuttingSummary(p).fabricIssued)} ${u} · started ${fmtDate(p.createdAt)}`}
      />

      <FabricCard p={p} fabricName={fabricName} />

      <Card
        title={`Cuttings (${cs.length})`}
        action={
          !closed && (
            <Button onClick={() => setEditing({})} className="shrink-0">
              + Add cutting
            </Button>
          )
        }
      >
        {cs.length === 0 ? (
          <p className="text-sm text-slate-500">No cuttings yet. Add C1 to split this fabric.</p>
        ) : (
          <div className="space-y-3">
            {cs.map((c) => (
              <CuttingCard
                key={c.id}
                p={p}
                c={c}
                onEdit={() => setEditing({ cutting: c })}
                onCheck={() => setChecking(c)}
                onUseEndBits={(qty) =>
                  setEditing({
                    endBitsFrom: {
                      label: cuttingLabel(c),
                      qty,
                      colour: cuttingDisplayColour(db, p, c),
                    },
                  })
                }
              />
            ))}
          </div>
        )}
      </Card>

      <Card
        title="Ready for next section"
        action={
          !closed && (
            <Button onClick={() => setSendOpen(true)} disabled={!sizeStates(p).some((x) => x.state !== 'done')} className="shrink-0">
              Send to next section
            </Button>
          )
        }
      >
        {ready.length === 0 ? (
          <p className="text-sm text-slate-500">{closed ? 'Production closed: everything is dispatched.' : 'Nothing is ready. Confirmed cuttings and confirmed section work show up here.'}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {ready.map((r) => {
              const c = cs.find((x) => x.id === r.cuttingId)!
              return (
                <li key={r.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <b>{describeParts(p, [{ cuttingId: c.id, sizes: r.sizes }])}</b>
                    {cuttingDisplayColour(db, p, c) ? ` · ${cuttingDisplayColour(db, p, c)}` : ''} · {c.styleSnapshot.styleName}
                  </span>
                  <span className="text-slate-600">
                    {num(r.total)} pcs · from {r.from === 'cutting' ? 'Cutting' : sectionName(r.from)}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card title={`Work in sections (${iss.length})`}>
        {iss.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing sent after cutting yet.</p>
        ) : (
          <div className="space-y-2">
            {[...iss].reverse().map((i) => {
              const pend = issuePending(i)
              return (
                <button
                  key={i.id}
                  type="button"
                  onClick={() => setViewIssue(i)}
                  className={cx('block w-full rounded-lg border px-3 py-3 text-left hover:bg-slate-50', i.status === 'submitted' ? 'border-amber-300 bg-amber-50/50' : 'border-slate-200')}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {sectionName(i.section)} → {personName(people, i.personId)} <span className="font-normal text-slate-500">· {i.miStage}</span>
                    </span>
                    <IssueStatusBadge i={i} />
                  </div>
                  <div className="mt-1 text-sm text-slate-700">{describeParts(p, i.parts)}</div>
                  <div className="mt-1 flex flex-wrap gap-x-4 text-sm">
                    <span>Issued {num(pend.issued)}</span>
                    <span>Received {num(pend.received)}</span>
                    <span className={pend.pending > 0 ? 'font-semibold text-amber-700' : 'text-emerald-700'}>Pending {num(pend.pending)}</span>
                    <span className="text-slate-500">Sent {fmtDate(i.sentAt)}</span>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </Card>

      <SummaryCard p={p} onEndBits={endBitsCutting} onReturn={() => setReturnOpen(true)} />
      <CostingCard p={p} />

      {editing && (
        <CuttingEditModal
          p={p}
          cutting={editing.cutting}
          endBitsFrom={editing.endBitsFrom}
          onClose={() => setEditing(null)}
        />
      )}
      {checking && <CuttingCheckModal p={p} c={cs.find((x) => x.id === checking.id) ?? checking} onClose={() => setChecking(null)} />}
      {viewIssue && <IssueModal p={p} issue={iss.find((x) => x.id === viewIssue.id) ?? viewIssue} onClose={() => setViewIssue(null)} />}
      {sendOpen && <SendNextModal p={p} onClose={() => setSendOpen(false)} />}
      {returnOpen && <ReturnModal p={p} onClose={() => setReturnOpen(false)} />}
    </div>
  )
}

function pieceFabric(p: Production, db: ReturnType<typeof useData>['db']): string {
  const t = p.takes[0]
  const inw = t && db.inwards.find((i) => i.id === t.inwardId)
  const pc = inw?.pieces.find((x) => x.id === t.pieceId)
  return inw && pc ? inwardFabricOfPiece(inw, pc).name : ''
}

function FabricCard({ p, fabricName }: { p: Production; fabricName: string }) {
  const { db } = useData()
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const sum = cuttingSummary(p)
  const rows = p.takes.map((t) => {
    const inw = db.inwards.find((i) => i.id === t.inwardId)
    const pc = inw?.pieces.find((x) => x.id === t.pieceId)
    return { t, inw, pc }
  })
  return (
    <Card title="Fabric">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Fabric">{fabricName}</Stat>
        <Stat label="Taken">
          {num(sum.fabricIssued)} {u}
        </Stat>
        <Stat label="Average rate">{money(avgRateOf(p))}/{u}</Stat>
        <Stat label="Pieces">{rows.length}</Stat>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-indigo-700">Lumps & rolls taken</summary>
        <ul className="mt-2 divide-y divide-slate-100 text-sm">
          {rows.map(({ t, inw, pc }) => (
            <li key={t.pieceId} className="flex flex-wrap justify-between gap-2 py-1.5">
              <span>
                {inw && pc ? pieceCode(inw, pc) : t.pieceId} · {pc?.type} {pc && t.qty < pc.qty ? '(part)' : ''}
              </span>
              <span>
                {num(t.qty)} {u} × {money(t.rate)}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  )
}

function CuttingCard({
  p,
  c,
  onEdit,
  onCheck,
  onUseEndBits,
}: {
  p: Production
  c: Cutting
  onEdit: () => void
  onCheck: () => void
  onUseEndBits: (qty: number) => void
}) {
  const { db, flow } = useData()
  const run = useRun()
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const person = db.people?.find((x) => x.id === c.personId)
  const states = sizeStates(p).filter((s) => s.cuttingId === c.id)
  const where = [...new Set(states.map((s) => (s.state === 'active' && s.issue ? `${sectionName(s.issue.section)} (${personName(db.people, s.issue.personId)})` : s.state === 'done' ? 'Dispatched' : s.issue ? `back from ${sectionName(s.issue.section)}` : 'ready')))]
  const bal = c.form
    ? Math.round(((c.form.balance ?? ((c.fabricToUse ?? c.form.rollWeight) - c.form.consumedFabric)) + Number.EPSILON) * 1000) / 1000
    : null
  const isOver = bal != null && bal < -0.004
  const hasEndBits = bal != null && bal > 0.004
  const fmtBal = (n: number) => (n < -0.004 ? `−${num(Math.abs(n))}` : num(n))
  return (
    <article className={cx('rounded-xl border p-3 md:p-4', c.status === 'submitted' ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200')} data-testid={`cutting-${c.no}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-lg font-bold text-slate-900">
            {cuttingLabel(c)}
            {cuttingDisplayColour(db, p, c) && (
              <span className="font-semibold text-slate-600"> · {cuttingDisplayColour(db, p, c)}</span>
            )}
          </div>
          <div className="text-sm text-slate-700">
            {c.styleSnapshot.styleName || 'Style not chosen'} {c.styleSnapshot.styleId && `(${c.styleSnapshot.styleId})`} {c.styleSnapshot.product && `· ${c.styleSnapshot.product}`}
          </div>
          <div className="text-sm text-slate-600">
            Person: {person ? `${person.name} (${person.type === 'inhouse' ? 'in-house' : 'outside'})` : '—'}
          </div>
        </div>
        <CuttingStatusBadge c={c} />
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
        <SizeGridView grid={c.sizeGrid} groups={c.sizeGroups} />
        <div className="grid grid-cols-2 gap-2 self-start md:w-80">
          <Stat label="Lay Marking AVG">
            {num(c.layMarkingAvg)} {u}
          </Stat>
          <Stat label="Fabric to use">{c.fabricToUse ? `${num(c.fabricToUse)} ${u}` : '—'}</Stat>
          {c.form && (
            <>
              <Stat label="Cutting Quantity">{num(c.form.cuttingQty)}</Stat>
              <Stat label="Consumed Fabric">
                {num(c.form.consumedFabric)} {u}
              </Stat>
              {bal != null && (
                <div
                  className={cx(
                    'col-span-2 rounded-lg border px-3 py-2',
                    isOver
                      ? 'border-red-200 bg-red-50/70'
                      : hasEndBits
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : 'border-slate-200 bg-slate-50',
                  )}
                >
                  <div className={cx('text-xs font-medium', isOver ? 'text-red-700' : hasEndBits ? 'text-emerald-700' : 'text-slate-500')}>
                    {isOver ? 'Extra Fabric Taken' : 'Balance (End Bits)'}
                  </div>
                  <div className={cx('text-lg font-bold tabular-nums', isOver ? 'text-red-600' : hasEndBits ? 'text-emerald-700' : 'text-slate-900')}>
                    {fmtBal(bal)} {u}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {c.status === 'confirmed' && states.length > 0 && <div className="mt-2 text-sm text-slate-600">Now: {where.join(' · ')}</div>}
      {c.sendBackNote && c.status === 'sentBack' && <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Sent back: {c.sendBackNote}</div>}
      {c.notes.length > 0 && (
        <div className="mt-2 text-sm text-slate-600">
          Cutting master note ({fmtDate(c.notes[0].at)}): {c.notes[0].text}
        </div>
      )}
      {!p.closedAt && (
        <div className="mt-3 flex flex-wrap gap-2">
          {c.status === 'notSent' && <Button onClick={() => run(() => flow.sendCuttingToMaster(p.id, c.id), `${cuttingLabel(c)} sent to cutting ✓`)}>Send to cutting</Button>}
          {(c.status === 'notSent' || c.status === 'sent') && (
            <Button variant="secondary" onClick={onEdit}>
              Edit
            </Button>
          )}
          {c.status === 'sent' && (
            <Button variant="ghost" onClick={() => run(() => flow.recallCutting(p.id, c.id), 'Taken back')}>
              Take back
            </Button>
          )}
          {c.status === 'notSent' && (
            <Button variant="danger" onClick={() => run(() => flow.deleteCutting(p.id, c.id), `${cuttingLabel(c)} removed`)}>
              Remove
            </Button>
          )}
          {c.status === 'submitted' && <Button onClick={onCheck}>Check</Button>}
          {c.status === 'confirmed' && (
            <Button variant="ghost" onClick={onCheck}>
              View cutting
            </Button>
          )}
          {hasEndBits && bal != null && (
            <Button variant="secondary" className="border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" onClick={() => onUseEndBits(bal)}>
              Use End Bits ({num(bal)} {u}) →
            </Button>
          )}
        </div>
      )}
    </article>
  )
}

function CuttingEditModal({
  p,
  cutting,
  endBitsFrom,
  onClose,
}: {
  p: Production
  cutting?: Cutting
  endBitsFrom?: { label: string; qty: number; colour: string }
  onClose: () => void
}) {
  const { flow } = useData()
  const run = useRun()
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const [d, setD] = useState<CuttingDraft>(() => {
    if (cutting) return toCuttingDraft(cutting)
    const draft = toCuttingDraft()
    if (endBitsFrom) {
      draft.isEndBits = true
      draft.fabricToUse = String(endBitsFrom.qty)
      draft.colour = endBitsFrom.colour
    }
    return draft
  })
  const nextNo = Math.max(0, ...cuttingsOf(p).map((c) => c.no)) + 1
  const label = cutting ? cuttingLabel(cutting) : endBitsFrom ? `C${nextNo} · End bits` : `C${nextNo}`
  const save = () => {
    const input = fromCuttingDraft(d)
    if (!input.sizeGrid.length) return run(() => { throw new Error('Fill at least one size in the grid') })
    if (run(() => (cutting ? flow.updateCutting(p.id, cutting.id, input) : flow.addCutting(p.id, input)), `${label} saved ✓`)) onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`${cutting ? 'Edit' : endBitsFrom ? 'Use End Bits ·' : 'Add'} cutting ${label}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>Save {label}</Button>
        </>
      }
    >
      {endBitsFrom && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Using <b>{num(endBitsFrom.qty)} {u}</b> end bits balance from <b>{endBitsFrom.label}</b>
          {endBitsFrom.colour ? ` (${endBitsFrom.colour})` : ''}. Fabric is already selected — choose the style, sizes, Lay AVG &amp; cutting person below.
        </div>
      )}
      <CuttingFields value={d} onChange={setD} fabric={p.style?.fabric ?? ''} measure={p.measure} label={label} />
    </Modal>
  )
}

function CuttingCheckModal({ p, c, onClose }: { p: Production; c: Cutting; onClose: () => void }) {
  const { db, flow } = useData()
  const run = useRun()
  const [note, setNote] = useState('')
  const [back, setBack] = useState(false)
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const canCheck = c.status === 'submitted'
  return (
    <Modal
      open
      onClose={onClose}
      title={`${canCheck ? 'Check' : 'Cutting'} ${cuttingLabel(c)}${cuttingDisplayColour(db, p, c) ? ` · ${cuttingDisplayColour(db, p, c)}` : ''}`}
      footer={
        canCheck &&
        (back ? (
          <>
            <Button variant="secondary" onClick={() => setBack(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => run(() => flow.sendBackCutting(p.id, c.id, note), 'Sent back') && onClose()}>
              Send back
            </Button>
          </>
        ) : (
          <>
            <Button variant="danger" onClick={() => setBack(true)}>
              Send back
            </Button>
            <Button variant="success" onClick={() => run(() => flow.confirmCutting(p.id, c.id), `${cuttingLabel(c)} confirmed ✓`) && onClose()}>
              Confirm ✓
            </Button>
          </>
        ))
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          {c.styleSnapshot.styleName} ({c.styleSnapshot.styleId}) · {personName(db.people, c.personId)} · pieces per lay {piecesPerLay(c.sizeGrid)}
        </p>
        <CuttingFormView c={c} unit={u} />
        {c.notes.length > 0 && (
          <div>
            <div className="mb-1 text-xs font-semibold text-slate-500">Cutting master notes</div>
            <ul className="space-y-1 text-sm">
              {c.notes.map((n, i) => (
                <li key={i}>
                  <span className="text-slate-500">
                    {fmtDate(n.at)} {n.at.slice(11, 16)}
                  </span>{' '}
                  {n.text}
                </li>
              ))}
            </ul>
          </div>
        )}
        {back && (
          <Field label="What to fix" required>
            <TextArea rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
          </Field>
        )}
      </div>
    </Modal>
  )
}

function IssueModal({ p, issue, onClose }: { p: Production; issue: Issue; onClose: () => void }) {
  const { db, flow } = useData()
  const run = useRun()
  const [note, setNote] = useState('')
  const [back, setBack] = useState(false)
  const pend = issuePending(issue)
  const canCheck = issue.status === 'submitted' && !p.closedAt
  return (
    <Modal
      open
      onClose={onClose}
      title={`${sectionName(issue.section)} → ${personName(db.people, issue.personId)} · ${issue.miStage}`}
      footer={
        <>
          <Link to={`/production/${p.id}/issue/${issue.id}/jobcard`} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 font-semibold text-slate-800">
            Job card
          </Link>
          {issue.status === 'sent' && !p.closedAt && (
            <Button variant="danger" onClick={() => run(() => flow.cancelIssue(p.id, issue.id), 'Send cancelled') && onClose()}>
              Cancel send
            </Button>
          )}
          {canCheck &&
            (back ? (
              <Button variant="danger" onClick={() => run(() => flow.sendBackIssue(p.id, issue.id, note), 'Sent back') && onClose()}>
                Send back
              </Button>
            ) : (
              <>
                <Button variant="danger" onClick={() => setBack(true)}>
                  Send back
                </Button>
                <Button variant="success" onClick={() => run(() => flow.confirmIssue(p.id, issue.id), 'Confirmed ✓') && onClose()}>
                  Confirm ✓
                </Button>
              </>
            ))}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <IssueStatusBadge i={issue} />
          <span className="text-sm text-slate-600">{describeParts(p, issue.parts)}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Issued QTY">{num(pend.issued)}</Stat>
          <Stat label="Received QTY">{num(pend.received)}</Stat>
          <Stat label="Pending">{num(pend.pending)}</Stat>
        </div>
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Panels</h3>
          <PanelsTable p={p} issue={issue} received />
        </section>
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Job card</h3>
          <JobCardView issue={issue} owner />
        </section>
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Received entries</h3>
          <ReceiptsList p={p} issue={issue} />
        </section>
        {issue.sendBackNote && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Sent back: {issue.sendBackNote}</div>}
        {back && (
          <Field label="What to fix" required>
            <TextArea rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
          </Field>
        )}
      </div>
    </Modal>
  )
}

function SummaryCard({ p, onEndBits, onReturn }: { p: Production; onEndBits: () => void; onReturn: () => void }) {
  const { db } = useData()
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const s = cuttingSummary(p)
  const cs = cuttingsOf(p)
  const q = (n: number | undefined) => (n == null ? '—' : `${num(n)}`)
  return (
    <Card title="Cutting summary">
      <div className="max-w-full overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              {['Cutting', 'Colour', 'Style', 'Person', `Roll Weight (${u})`, 'Cutting Quantity', `Consumed Fabric (${u})`, `Balance (${u})`, 'Status'].map((h) => (
                <th key={h} className="px-3 py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {cs.map((c) => (
              <tr key={c.id}>
                <td className="px-3 py-2 font-semibold whitespace-nowrap">{cuttingLabel(c)}</td>
                <td className="px-3 py-2">{cuttingDisplayColour(db, p, c) || '—'}</td>
                <td className="px-3 py-2">{c.styleSnapshot.styleName || '—'}</td>
                <td className="px-3 py-2">{personName(db.people, c.personId)}</td>
                <td className="px-3 py-2 text-right">{q(c.form?.rollWeight)}</td>
                <td className="px-3 py-2 text-right">{q(c.form?.cuttingQty)}</td>
                <td className="px-3 py-2 text-right">{q(c.form?.consumedFabric)}</td>
                <td
                  className={cx(
                    'px-3 py-2 text-right font-semibold tabular-nums',
                    c.form?.balance != null && c.form.balance < -0.004
                      ? 'text-red-600'
                      : c.form?.balance != null && c.form.balance > 0.004
                        ? 'text-emerald-700'
                        : '',
                  )}
                >
                  {c.form?.balance != null ? (c.form.balance < -0.004 ? `−${num(Math.abs(c.form.balance))}` : num(c.form.balance)) : '—'}
                </td>
                <td className="px-3 py-2">
                  <CuttingStatusBadge c={c} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3" data-testid="cutting-totals">
        <Stat label="Fabric issued">
          {num(s.fabricIssued)} {u}
        </Stat>
        <Stat label="Σ Roll Weight">
          {num(s.sumRollWeight)} {u}
        </Stat>
        <Stat label="Not yet given to a cutting">
          {num(s.notGiven)} {u}
        </Stat>
        <Stat label="Σ Consumed Fabric">
          {num(s.sumConsumed)} {u}
        </Stat>
        <Stat label="Σ Balance">
          <span className={s.sumBalance < -0.004 ? 'text-red-600' : s.sumBalance > 0.004 ? 'text-emerald-700' : undefined}>
            {s.sumBalance < -0.004 ? `−${num(Math.abs(s.sumBalance))}` : num(s.sumBalance)} {u}
          </span>
        </Stat>
        <div className="min-w-0 rounded-lg bg-indigo-600 px-3 py-2 text-white">
          <div className="text-xs font-medium text-indigo-100">End bits = issued − Σ consumed</div>
          <div className="text-xl font-bold">
            {num(s.endBits)} {u}
          </div>
        </div>
      </div>
      {(s.returned > 0 || s.plannedEndBits > 0) && (
        <p className="mt-2 text-sm text-slate-600">
          {s.returned > 0 && `Returned to stock ${num(s.returned)} ${u}. `}
          {s.plannedEndBits > 0 && `Already given to an end-bits cutting ${num(s.plannedEndBits)} ${u}. `}
          Left: {num(s.endBitsAvailable)} {u}.
        </p>
      )}
      {!p.closedAt && s.openCuttings > 0 && (
        <p className="mt-2 text-sm text-slate-500">
          End bits are worked out after every cutting is submitted ({s.openCuttings} still open).
        </p>
      )}
      {!p.closedAt && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={onEndBits} disabled={!(s.endBitsAvailable > 0)}>
            Send end bits to cutting
          </Button>
          <Button variant="secondary" onClick={onReturn} disabled={!(s.endBitsAvailable > 0)}>
            Return balance to stock
          </Button>
        </div>
      )}
    </Card>
  )
}

function CostingCard({ p }: { p: Production }) {
  const { db } = useData()
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const cost = productionCost(p)
  const byPerson = useMemo(() => chargesByPerson([p], db.people ?? []), [p, db.people])
  const cs = cuttingsOf(p)
  return (
    <Card title="Costing (owner only)">
      {cost.rows.length === 0 ? (
        <p className="text-sm text-slate-500">Costing shows after a cutting is confirmed.</p>
      ) : (
        <div className="max-w-full overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                {['Cutting', 'Cutting Quantity', 'Fabric cost', 'Balance cost', 'BOM ₹/pc', 'Charges ₹/pc', 'Cost per piece', 'Total'].map((h) => (
                  <th key={h} className="px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cost.rows.map((r) => {
                const c = cs.find((x) => x.id === r.cuttingId)!
                return (
                  <tr key={r.cuttingId}>
                    <td className="px-3 py-2 font-semibold">
                      {cuttingLabel(c)} <span className="font-normal text-slate-500">{c.styleSnapshot.styleName}</span>
                    </td>
                    <td className="px-3 py-2 text-right">{num(r.pieces)}</td>
                    <td className="px-3 py-2 text-right">{money(r.fabricCost)}</td>
                    <td className="px-3 py-2 text-right text-slate-500">{money(r.balanceCost)}</td>
                    <td className="px-3 py-2 text-right">{money(r.bomPc)}</td>
                    <td className="px-3 py-2 text-right">{money(r.chargesPc)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{money(r.costPerPc)}</td>
                    <td className="px-3 py-2 text-right">{money(r.total)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Average rate">{money(cost.avgRate)}/{u}</Stat>
        <Stat label="Total (all cuttings)">{money(cost.total)}</Stat>
        <Stat label="End bits value">{money(cost.endBitsValue)}</Stat>
        <Stat label="Average cost per piece" strong>
          {money(cost.avgCostPerPc)}
        </Stat>
      </div>
      {byPerson.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Job charges by person</h3>
          <ul className="space-y-2">
            {byPerson.map((r) => (
              <li key={r.personId} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <div className="flex justify-between gap-2 font-semibold">
                  <span>{r.name}</span>
                  <span>{money(r.amount)}</span>
                </div>
                {r.lines.map((l) => (
                  <div key={l.issueId} className="flex justify-between gap-2 text-slate-600">
                    <span>
                      {l.miStage} · {sectionName(l.section)}
                    </span>
                    <span>
                      {num(l.pieces)} pcs × {money(l.rate)} = {money(l.amount)}
                    </span>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}

function ReturnModal({ p, onClose }: { p: Production; onClose: () => void }) {
  const { flow } = useData()
  const run = useRun()
  const s = cuttingSummary(p)
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const [qty, setQty] = useState(String(s.endBitsAvailable))
  const [type, setType] = useState<PieceType>('Lump')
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
          <Button onClick={() => run(() => flow.returnEndBitsToStock(p.id, toNum(qty), type), 'Returned to stock ✓') && onClose()}>Return</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Up to {num(s.endBitsAvailable)} {u} can go back to stock at the average rate {money(avgRateOf(p))}/{u}.
        </p>
        <Field label={`Qty (${u})`}>
          <NumInput value={qty} onValue={setQty} />
        </Field>
        <Field label="As a">
          <Segmented value={type} onChange={setType} options={[{ value: 'Lump', label: 'Lump' }, { value: 'Roll', label: 'Roll' }]} />
        </Field>
      </div>
    </Modal>
  )
}
