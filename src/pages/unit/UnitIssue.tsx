import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { IssueStatusBadge, JobCardView, PanelsTable, ReceiptsList } from '../../components/flow/views'
import { BackLink } from '../../components/shared'
import { Button, Card, cx, EmptyState, Input, useRun } from '../../components/ui'
import { cuttingLabel, issuePending, personName, sectionName, sortSizes } from '../../data/derived'
import { describeParts } from '../../data/flowApi'
import { fmtDate, num } from '../../data/format'
import { useData } from '../../data/store'
import type { Issue, Production } from '../../data/types'

export default function UnitIssue() {
  const { pid, iid } = useParams()
  const { db } = useData()
  const p = db.productions.find((x) => x.id === pid)
  const i = p?.issues?.find((x) => x.id === iid)
  if (!p || !i) return <EmptyState title="Work not found" />
  return <IssuePage key={i.id} p={p} issue={i} />
}

function IssuePage({ p, issue }: { p: Production; issue: Issue }) {
  const { db, flow } = useData()
  const run = useRun()
  const people = db.people ?? []
  const pend = issuePending(issue)
  const working = issue.status === 'accepted' || issue.status === 'sentBack'
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const key = (cid: string, size: string) => `${cid}|${size}`
  const draftTotal = Object.values(draft).reduce((s, v) => s + (parseInt(v, 10) || 0), 0)
  const cuttings = [...new Set(issue.panels.map((l) => l.cuttingId))].map((id) => p.cuttings!.find((c) => c.id === id)!)

  const addReceipt = () => {
    const lines = Object.entries(draft)
      .map(([k, v]) => {
        const [cuttingId, size] = k.split('|')
        return { cuttingId, size, pcs: parseInt(v, 10) || 0 }
      })
      .filter((l) => l.pcs > 0)
    if (run(() => flow.addIssueReceipt(p.id, issue.id, lines, note), `Received ${num(draftTotal)} pcs ✓`)) {
      setDraft({})
      setNote('')
    }
  }
  const fillPending = () => setDraft(Object.fromEntries(pend.rows.filter((r) => r.pending > 0).map((r) => [key(r.cuttingId, r.size), String(r.pending)])))

  return (
    <div className="space-y-4">
      <BackLink to={working ? '/u/working' : issue.status === 'sent' ? '/u/new' : '/u/done'} label={sectionName(issue.section)} />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900">
            {p.no} <span className="text-base font-semibold text-indigo-700">· {issue.miStage}</span>
          </h1>
          <p className="text-sm text-slate-600">
            {describeParts(p, issue.parts)} · {personName(people, issue.personId)} · sent {fmtDate(issue.sentAt)}
          </p>
        </div>
        <IssueStatusBadge i={issue} />
      </div>
      {issue.status === 'sentBack' && issue.sendBackNote && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800"><b>Sent back by owner:</b> {issue.sendBackNote}</p>}

      <Card title="1 · Panels">
        <p className="mb-2 text-sm text-slate-600">
          {cuttings.map((c) => `${cuttingLabel(c)} ${c.colour} · ${c.styleSnapshot.styleName} (${c.styleSnapshot.styleId})`).join('  ·  ')}
        </p>
        <PanelsTable p={p} issue={issue} />
      </Card>

      <Card title="2 · Job Card" action={<Link to={`/u/i/${p.id}/${issue.id}/jobcard`} className="text-sm font-semibold text-indigo-700">Print</Link>}>
        <JobCardView issue={issue} />
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card title="3 · Issued QTY">
          <div className="text-3xl font-bold text-slate-900" data-testid="issued-qty">{num(pend.issued)}</div>
        </Card>
        <Card title="4 · Received QTY">
          <div className="text-3xl font-bold text-slate-900" data-testid="received-qty">{num(pend.received)}</div>
          <div className={cx('text-sm font-semibold', pend.pending ? 'text-amber-700' : 'text-emerald-700')} data-testid="pending-qty">
            Pending {num(pend.pending)}
          </div>
        </Card>
      </div>

      {issue.status === 'sent' && (
        <Card>
          <p className="mb-3 text-sm text-slate-600">When the panels arrive, check the pieces and tap Accept.</p>
          <Button size="lg" full variant="success" onClick={() => run(() => flow.acceptIssue(p.id, issue.id), 'Accepted ✓')}>
            Accept ✓
          </Button>
        </Card>
      )}

      {working && (
        <Card title="Enter received pieces by size" action={pend.pending > 0 && <Button variant="ghost" onClick={fillPending}>Fill pending</Button>}>
          <div className="space-y-3">
            {cuttings.map((c) => {
              const rows = pend.rows.filter((r) => r.cuttingId === c.id)
              return (
                <div key={c.id} className="min-w-0">
                  <div className="mb-1 text-sm font-semibold text-slate-800">
                    {cuttingLabel(c)} · {c.colour}
                  </div>
                  <div className="max-w-full overflow-x-auto rounded-lg border border-slate-300 bg-slate-50 p-2">
                    <div className="flex gap-2">
                      {sortSizes(rows.map((r) => r.size)).map((size) => {
                        const r = rows.find((x) => x.size === size)!
                        const k = key(c.id, size)
                        return (
                          <label key={size} className="w-20 shrink-0 text-center">
                            <span className="block text-sm font-bold text-slate-900">{size}</span>
                            <input
                              inputMode="numeric"
                              aria-label={`Received ${cuttingLabel(c)} ${size}`}
                              className="mt-1 h-12 w-full rounded-md border border-slate-300 bg-white text-center text-base font-semibold disabled:bg-slate-100"
                              value={draft[k] ?? ''}
                              disabled={r.pending <= 0}
                              onChange={(e) => setDraft({ ...draft, [k]: e.target.value.replace(/[^0-9]/g, '') })}
                            />
                            <span className="mt-0.5 block text-xs text-slate-500">pending {num(r.pending)}</span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )
            })}
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" aria-label="Receipt note" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-slate-700">
                This entry {num(draftTotal)} · pending after it <b>{num(pend.pending - draftTotal)}</b>
              </span>
              <Button onClick={addReceipt} disabled={!draftTotal}>
                Add received
              </Button>
            </div>
          </div>
        </Card>
      )}

      <Card title="Received entries">
        <ReceiptsList p={p} issue={issue} />
        {working && issue.receipts.length > 0 && (
          <Button variant="ghost" className="mt-2" onClick={() => run(() => flow.removeIssueReceipt(p.id, issue.id, issue.receipts.length - 1), 'Last entry removed')}>
            Remove last entry
          </Button>
        )}
      </Card>

      {working && (
        <div className="sticky bottom-20 z-10 md:bottom-4">
          <Button size="lg" full variant="success" disabled={pend.pending !== 0} onClick={() => run(() => flow.submitIssue(p.id, issue.id), 'Submitted to owner ✓')}>
            {pend.pending === 0 ? 'Submit' : `Submit (pending ${num(pend.pending)})`}
          </Button>
        </div>
      )}
    </div>
  )
}
