import { useState } from 'react'
import { useNavigate } from 'react-router'
import { CuttingStatusBadge, IssueStatusBadge } from '../../components/flow/views'
import { Badge, EmptyState, Field, PageTitle, Select } from '../../components/ui'
import { cuttingLabel, cuttingsOf, isNewFormat, issuePending, issuesOf, personName, sectionName } from '../../data/derived'
import { describeParts } from '../../data/flowApi'
import { fmtDate, num } from '../../data/format'
import { useData } from '../../data/store'
import type { Cutting, Issue, Production, UnitId } from '../../data/types'

export type UnitTab = 'new' | 'working' | 'done'

const TITLES: Record<UnitTab, { title: string; empty: string }> = {
  new: { title: 'New', empty: 'No new work right now' },
  working: { title: 'Working', empty: 'Nothing in progress' },
  done: { title: 'Done', empty: 'Nothing submitted yet' },
}

const CUT_TAB: Record<Cutting['status'], UnitTab | null> = { notSent: null, sent: 'new', received: 'working', sentBack: 'working', submitted: 'done', confirmed: 'done' }
const ISSUE_TAB: Record<Issue['status'], UnitTab> = { sent: 'new', accepted: 'working', sentBack: 'working', submitted: 'done', confirmed: 'done' }

/** Counts for the menu badges */
export function unitCounts(productions: Production[], unit: UnitId) {
  const out = { new: 0, working: 0 }
  for (const p of productions) {
    if (!isNewFormat(p) || p.closedAt) continue
    if (unit === 'cutting')
      for (const c of cuttingsOf(p)) {
        const t = CUT_TAB[c.status]
        if (t === 'new' || t === 'working') out[t]++
      }
    else
      for (const i of issuesOf(p)) {
        if (i.section !== unit) continue
        const t = ISSUE_TAB[i.status]
        if (t === 'new' || t === 'working') out[t]++
      }
  }
  return out
}

const SUBS: Record<UnitTab, string> = {
  new: 'Work sent to you. Open it, check it, then tap Received / Accept.',
  working: 'Fill it in and Submit when the work is done.',
  done: 'Work you have submitted.',
}

export default function UnitList({ tab }: { tab: UnitTab }) {
  const { db, user } = useData()
  const navigate = useNavigate()
  const unit = user!.role as UnitId
  const people = db.people ?? []
  const sectionPeople = people.filter((x) => x.sections.includes(unit))
  const [personId, setPersonId] = useState('')
  const t = TITLES[tab]
  const prods = db.productions.filter(isNewFormat).filter((p) => tab === 'done' || !p.closedAt)

  const cutRows =
    unit === 'cutting'
      ? prods
          .flatMap((p) => cuttingsOf(p).map((c) => ({ p, c })))
          .filter(({ c }) => CUT_TAB[c.status] === tab && (!personId || c.personId === personId))
          .sort((a, b) => (b.c.submittedAt ?? b.c.sentAt ?? '').localeCompare(a.c.submittedAt ?? a.c.sentAt ?? ''))
      : []
  const issueRows =
    unit !== 'cutting'
      ? prods
          .flatMap((p) => issuesOf(p).map((i) => ({ p, i })))
          .filter(({ i }) => i.section === unit && ISSUE_TAB[i.status] === tab && (!personId || i.personId === personId))
          .sort((a, b) => (b.i.submittedAt ?? b.i.sentAt).localeCompare(a.i.submittedAt ?? a.i.sentAt))
      : []
  const count = unit === 'cutting' ? cutRows.length : issueRows.length

  return (
    <>
      <PageTitle title={t.title} sub={SUBS[tab]} />
      {sectionPeople.length > 1 && (
        <Field label="Person" className="mb-4 w-full sm:w-64">
          <Select value={personId} onChange={(e) => setPersonId(e.target.value)} aria-label="Filter by person">
            <option value="">All persons</option>
            {sectionPeople.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({x.type === 'inhouse' ? 'in-house' : 'outside'})
              </option>
            ))}
          </Select>
        </Field>
      )}
      {count === 0 ? (
        <EmptyState title={t.empty} text={tab === 'new' ? 'New work from the owner will show up here.' : undefined} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {cutRows.map(({ p, c }) => (
            <button key={c.id} type="button" onClick={() => navigate(`/u/c/${p.id}/${c.id}`)} className="rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm hover:border-indigo-300 active:bg-slate-50" data-testid="cutting-card">
              <div className="flex items-start justify-between gap-2">
                <span className="text-lg font-bold text-slate-900">
                  {p.no} · {cuttingLabel(c)}
                </span>
                <CuttingStatusBadge c={c} />
              </div>
              <div className="mt-1 font-medium text-slate-800">
                {c.colour} · {c.styleSnapshot.styleName} {c.styleSnapshot.styleId && `(${c.styleSnapshot.styleId})`}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <Badge tone="indigo">{personName(people, c.personId)}</Badge>
                <span>{tab === 'done' ? `Submitted ${fmtDate(c.submittedAt)}` : `Sent ${fmtDate(c.sentAt)}`}</span>
              </div>
              {c.status === 'sentBack' && c.sendBackNote && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">Sent back: {c.sendBackNote}</p>}
              {tab !== 'done' && <OpenPill />}
            </button>
          ))}
          {issueRows.map(({ p, i }) => {
            const pend = issuePending(i)
            const cs = i.parts.map((pt) => cuttingsOf(p).find((c) => c.id === pt.cuttingId)).filter((c): c is Cutting => !!c)
            return (
              <button key={i.id} type="button" onClick={() => navigate(`/u/i/${p.id}/${i.id}`)} className="rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm hover:border-indigo-300 active:bg-slate-50" data-testid="issue-card">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-lg font-bold text-slate-900">
                    {p.no} <span className="text-sm font-medium text-indigo-700">· {i.miStage}</span>
                  </span>
                  <IssueStatusBadge i={i} />
                </div>
                <div className="mt-1 font-medium text-slate-800">{describeParts(p, i.parts)}</div>
                <div className="text-sm text-slate-600">{[...new Set(cs.map((c) => `${c.colour} ${c.styleSnapshot.styleName}`))].join(' · ')}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                  <Badge tone="indigo">{personName(people, i.personId)}</Badge>
                  <span>
                    Issued {num(pend.issued)} · Received {num(pend.received)} · <b className={pend.pending ? 'text-amber-700' : 'text-emerald-700'}>Pending {num(pend.pending)}</b>
                  </span>
                </div>
                {i.status === 'sentBack' && i.sendBackNote && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">Sent back: {i.sendBackNote}</p>}
                {tab !== 'done' && <OpenPill />}
              </button>
            )
          })}
        </div>
      )}
      <p className="mt-6 text-xs text-slate-400">{sectionName(unit)} · productions in the old format are read-only and not listed here.</p>
    </>
  )
}

/** Looks like a button; the whole card is the button */
function OpenPill() {
  return <span className="mt-3 flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 font-semibold text-white">Open</span>
}
