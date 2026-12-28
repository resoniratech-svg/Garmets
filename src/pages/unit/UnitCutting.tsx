import { useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { SizeGridView } from '../../components/flow/CuttingFields'
import { CuttingFormView, CuttingStatusBadge, Stat } from '../../components/flow/views'
import { BackLink, FabricSwatch } from '../../components/shared'
import { Button, Card, cx, EmptyState, NumInput, TextArea, useRun } from '../../components/ui'
import { cutBySizeHint, cuttingDisplayColour, cuttingFormError, cuttingLabel, inwardFabricOfPiece, personName, piecesPerLay, pieceCode, pieceColour, sizePcsTotal } from '../../data/derived'
import { fmtDate, money, num, num3, round2, round3, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { Cutting, CuttingForm, Inward, Piece, Production } from '../../data/types'

interface TakeItem {
  key: string
  inward?: Inward
  piece?: Piece
  fabricName: string
  colour: string
  colourKey: string
  image?: string
  type: string
  code: string
  parcelNo?: string
  rate: number
  qty: number
}

interface ColourGroup {
  key: string
  colour: string
  image?: string
  items: TakeItem[]
  totalQty: number
}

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
  const uLabel = p.measure === 'kg' ? 'KG' : 'MTR'
  const person = db.people?.find((x) => x.id === c.personId)
  const working = c.status === 'received' || c.status === 'sentBack'
  const [note, setNote] = useState('')
  const colourImages = db.colourImages ?? {}

  const colourGroups = useMemo<ColourGroup[]>(() => {
    const groups: ColourGroup[] = []
    const byKey = new Map<string, ColourGroup>()
    for (const t of p.takes) {
      const inw = db.inwards.find((i) => i.id === t.inwardId)
      const pc = inw?.pieces.find((x) => x.id === t.pieceId)
      const fab = inw && pc ? inwardFabricOfPiece(inw, pc) : undefined
      const col = (inw && pc ? pieceColour(inw, pc) || fab?.colour : c.colour) || 'Default'
      const cleanCol = col.trim() || 'Default'
      const key = cleanCol.toLowerCase()
      const img = colourImages[key] || fab?.image
      const item: TakeItem = {
        key: `${t.inwardId ?? ''}/${t.pieceId}`,
        inward: inw,
        piece: pc,
        fabricName: fab?.name || p.style?.fabric || '—',
        colour: cleanCol,
        colourKey: key,
        image: img,
        type: pc?.type || 'Roll',
        code: inw && pc ? pieceCode(inw, pc) : t.pieceId,
        parcelNo: pc?.parcelNo,
        rate: fab?.price || pc?.rate || 0,
        qty: round3(t.qty || 0),
      }
      let g = byKey.get(key)
      if (!g) {
        g = { key, colour: cleanCol, image: img, items: [], totalQty: 0 }
        byKey.set(key, g)
        groups.push(g)
      } else if (!g.image && img) {
        g.image = img
      }
      g.items.push(item)
      g.totalQty = round3(g.totalQty + item.qty)
    }
    return groups
  }, [p.takes, db.inwards, p.style?.fabric, c.colour, colourImages])

  return (
    <div className="space-y-4">
      <BackLink to={working ? '/u/working' : c.status === 'sent' ? '/u/new' : '/u/done'} label="Cuttings" />

      {/* A. Summary card */}
      <Card
        title={
          <span className="flex flex-wrap items-center gap-2">
            {p.no} · {cuttingLabel(c)}
            {cuttingDisplayColour(db, p, c) ? ` · ${cuttingDisplayColour(db, p, c)}` : ''}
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
        {c.status === 'sentBack' && c.sendBackNote && (
          <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">
            <b>Sent back by owner:</b> {c.sendBackNote}
          </p>
        )}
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
        <>
          <Card title={`Fabric Roll Details (${p.takes.length})`}>
            <div className="space-y-4">
              {colourGroups.map((g, gIdx) => {
                const unitWord = g.items.every((x) => x.type === 'Lump') ? (g.items.length === 1 ? 'Lump' : 'Lumps') : g.items.length === 1 ? 'Roll' : 'Rolls'
                return (
                  <div key={g.key} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                      <div className="flex items-center gap-3">
                        <FabricSwatch colour={g.colour} image={g.image} size="sm" showLabel={false} />
                        <div className="text-sm font-bold text-slate-900">
                          {gIdx + 1}. {g.colour} · {g.items.length} {unitWord}
                        </div>
                      </div>
                      <span className={cx('rounded px-2 py-0.5 text-xs font-bold tabular-nums', p.measure === 'kg' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700')}>
                        {num3(g.totalQty)} {uLabel}
                      </span>
                    </div>
                    <ul className="divide-y divide-slate-200/70">
                      {g.items.map((item, rIdx) => (
                        <li key={item.key} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                          <span className="w-16 text-xs font-semibold text-slate-500">
                            {item.type} {rIdx + 1}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">{item.code}</span>
                          <span className="min-w-28 font-medium text-slate-900">{item.fabricName}</span>
                          <span className="w-12 text-xs text-slate-600">{item.type}</span>
                          <span className="flex-1 tabular-nums">
                            <b>{num3(item.qty)}</b> {uLabel}
                            {item.rate > 0 && <span className="text-slate-500"> @ {money(item.rate)}</span>}
                            {item.parcelNo && <span className="ml-2 text-xs font-medium text-indigo-700">Bale No. {item.parcelNo}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>
          </Card>

          <Card>
            <p className="mb-3 text-sm text-slate-600">Check the sizes and the fabric rolls above, then tap Received to start cutting.</p>
            <Button size="lg" full variant="success" onClick={() => run(() => flow.receiveCutting(p.id, c.id), 'Received ✓')}>
              Received ✓
            </Button>
          </Card>
        </>
      )}

      {working && <ColourTabularCuttingForm p={p} c={c} colourGroups={colourGroups} />}

      {(c.status === 'submitted' || c.status === 'confirmed') && (
        <Card title="Cutting form" action={<span className="text-sm text-slate-500">{c.status === 'submitted' ? 'Waiting for the owner' : 'Confirmed by the owner'}</span>}>
          <CuttingFormView c={c} unit={u} />
        </Card>
      )}
    </div>
  )
}

function ColourTabularCuttingForm({
  p,
  c,
  colourGroups,
}: {
  p: Production
  c: Cutting
  colourGroups: ColourGroup[]
}) {
  const { flow } = useData()
  const run = useRun()
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const uLabel = p.measure === 'kg' ? 'KG' : 'MTR'
  const perLay = piecesPerLay(c.sizeGrid)
  const laySizeLabel = c.sizeGrid.filter((g) => g.size.trim()).map((g) => `${g.size}/${g.value}`).join(', ')
  const ownerAvg = c.layMarkingAvg || 0

  // Per-roll Lay QTY entered by Cutting Master (always starts blank — never auto-filled!)
  const [rollLayQty, setRollLayQty] = useState<Record<string, string>>({})
  const [rollConsumed, setRollConsumed] = useState<Record<string, string>>({})
  const [bySize, setBySize] = useState<Record<string, string>>(() =>
    Object.fromEntries((c.form?.cutBySize ?? []).map((x) => [x.size, String(x.pcs)])),
  )
  const [sizesTouched, setSizesTouched] = useState(!!c.form?.cutBySize.length)

  const allItems = colourGroups.flatMap((g) => g.items)
  const totalRollWeight = round3(allItems.reduce((s, it) => s + it.qty, 0))
  const totalLayQty = allItems.reduce((s, it) => s + Math.max(0, Math.round(toNum(rollLayQty[it.key] ?? ''))), 0)
  const totalCuttingQty = totalLayQty * perLay

  const totalConsumed = round3(
    allItems.reduce((s, it) => {
      const lq = Math.max(0, Math.round(toNum(rollLayQty[it.key] ?? '')))
      const manual = rollConsumed[it.key]?.trim()
      if (manual) return s + toNum(manual)
      return s + lq * ownerAvg
    }, 0),
  )
  const totalBalance = round3(totalRollWeight - totalConsumed)
  const overallOnePcAvg = totalCuttingQty > 0 && totalConsumed > 0 ? round3(totalConsumed / totalCuttingQty) : 0
  const hasOverConsumed = totalBalance < -0.0001 || allItems.some((it) => {
    const lq = Math.max(0, Math.round(toNum(rollLayQty[it.key] ?? '')))
    const manual = rollConsumed[it.key]?.trim()
    const cons = manual ? round3(toNum(manual)) : round3(lq * ownerAvg)
    return it.qty - cons < -0.0001
  })
  const fmtBal = (val: number) => (val < -0.0001 ? `−${num3(Math.abs(val))}` : num3(val))

  const hintSizes = cutBySizeHint(c.sizeGrid, totalLayQty)
  const sizeRows = c.sizeGrid.map((g) => ({
    size: g.size,
    pcs: sizesTouched ? Math.round(toNum(bySize[g.size] ?? '')) : (hintSizes.find((h) => h.size === g.size)?.pcs ?? 0),
  }))

  const form: CuttingForm = {
    rollWeight: totalRollWeight,
    layMarkingQty: perLay,
    onePcAvg: overallOnePcAvg,
    layQty: totalLayQty,
    cuttingQty: totalCuttingQty,
    consumedFabric: totalConsumed,
    balance: totalBalance,
    cutBySize: sizeRows,
  }
  const totalCutBySize = sizePcsTotal(sizeRows)
  const err = cuttingFormError(form)

  return (
    <Card
      title={`Fabric Roll Details & Cutting Entry (${allItems.length})`}
      action={
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
            Lay Marking QTY: {laySizeLabel || '—'}
          </span>
          <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
            {perLay} pcs/lay
          </span>
        </div>
      }
    >
      <div className="space-y-4">
        {colourGroups.map((g, gIdx) => {
          const unitWord = g.items.every((x) => x.type === 'Lump') ? (g.items.length === 1 ? 'Lump' : 'Lumps') : g.items.length === 1 ? 'Roll' : 'Rolls'
          const grpLay = g.items.reduce((s, it) => s + Math.max(0, Math.round(toNum(rollLayQty[it.key] ?? ''))), 0)
          const grpCut = grpLay * perLay
          const grpConsumed = round3(
            g.items.reduce((s, it) => {
              const lq = Math.max(0, Math.round(toNum(rollLayQty[it.key] ?? '')))
              const manual = rollConsumed[it.key]?.trim()
              if (manual) return s + toNum(manual)
              return s + lq * ownerAvg
            }, 0),
          )
          const grpBalance = round3(g.totalQty - grpConsumed)
          const grpOnePc = grpCut > 0 && grpConsumed > 0 ? round3(grpConsumed / grpCut) : 0

          return (
            <div key={g.key} className="rounded-xl border border-slate-200 bg-slate-50/40 p-2.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-1.5">
                <div className="flex items-center gap-2.5">
                  <FabricSwatch colour={g.colour} image={g.image} size="sm" showLabel={false} />
                  <div>
                    <div className="text-sm font-bold leading-tight text-slate-900">
                      {gIdx + 1}. {g.colour} · {g.items.length} {unitWord}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {g.items[0]?.fabricName}
                      {g.items[0]?.parcelNo ? ` · Bale No. ${g.items[0].parcelNo}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold tabular-nums">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                    Lay AVG (owner): {num(ownerAvg)} {u}
                  </span>
                  <span className={cx('rounded px-2 py-0.5', p.measure === 'kg' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700')}>
                    {num3(g.totalQty)} {uLabel}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="py-1.5 pr-2 whitespace-nowrap">Roll / Code</th>
                      <th className="py-1.5 pr-2 text-right whitespace-nowrap">Weight ({uLabel})</th>
                      <th className="py-1.5 pr-2 whitespace-nowrap">Lay Marking QTY</th>
                      <th className="py-1.5 pr-2 text-right whitespace-nowrap">Lay AVG</th>
                      <th className="py-1.5 pr-2 text-right whitespace-nowrap">1 Pc Avg</th>
                      <th className="w-20 py-1.5 pr-2 text-right whitespace-nowrap">Lay QTY</th>
                      <th className="py-1.5 pr-2 text-right whitespace-nowrap">Cutting Qty</th>
                      <th className="w-24 py-1.5 pr-2 text-right whitespace-nowrap">Consumed ({u})</th>
                      <th className="py-1.5 text-right whitespace-nowrap">Balance ({u})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {g.items.map((item, rIdx) => {
                      const lq = Math.max(0, Math.round(toNum(rollLayQty[item.key] ?? '')))
                      const cutQty = lq * perLay
                      const manual = rollConsumed[item.key] ?? ''
                      const consumed = manual.trim() ? round3(toNum(manual)) : round3(lq * ownerAvg)
                      const bal = round3(item.qty - consumed)
                      const isOver = bal < -0.0001
                      const onePc = cutQty > 0 && consumed > 0 ? round3(consumed / cutQty) : 0
                      return (
                        <tr key={item.key} className={cx(isOver ? 'bg-red-50/50' : 'hover:bg-white')}>
                          <td className="py-1 pr-2 align-middle whitespace-nowrap">
                            <span className="font-semibold text-slate-600">{item.type} {rIdx + 1}</span>
                            <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">{item.code}</span>
                          </td>
                          <td className="py-1 pr-2 text-right align-middle font-bold tabular-nums text-slate-900 whitespace-nowrap">
                            {num3(item.qty)}
                          </td>
                          <td className="py-1 pr-2 align-middle text-slate-700 whitespace-nowrap">
                            {laySizeLabel || '—'}
                          </td>
                          <td className="py-1 pr-2 text-right align-middle font-semibold tabular-nums text-indigo-700 whitespace-nowrap">
                            {num(ownerAvg)}
                          </td>
                          <td className="py-1 pr-2 text-right align-middle font-semibold tabular-nums text-indigo-700 whitespace-nowrap">
                            {onePc > 0 ? (p.measure === 'kg' ? `${round2(onePc * 1000)} g` : `${num3(onePc)} m`) : '—'}
                          </td>
                          <td className="py-1 pr-2 text-right align-middle">
                            <NumInput
                              aria-label={`Lay QTY ${item.code}`}
                              placeholder="0"
                              className="ml-auto !h-7 !min-h-7 !w-16 bg-white !px-2 text-right text-xs font-semibold tabular-nums"
                              value={rollLayQty[item.key] ?? ''}
                              onValue={(v) => setRollLayQty((prev) => ({ ...prev, [item.key]: v.replace('.', '') }))}
                            />
                          </td>
                          <td className="py-1 pr-2 text-right align-middle font-bold tabular-nums text-slate-900 whitespace-nowrap">
                            {cutQty > 0 ? `${num(cutQty)} pcs` : '—'}
                          </td>
                          <td className="py-1 pr-2 text-right align-middle">
                            <NumInput
                              aria-label={`Consumed ${item.code}`}
                              placeholder={lq > 0 ? num3(lq * ownerAvg) : '0'}
                              className={cx(
                                'ml-auto !h-7 !min-h-7 !w-20 bg-white !px-2 text-right text-xs tabular-nums',
                                lq > 0 && !manual.trim() && 'placeholder:font-semibold placeholder:text-slate-900',
                                isOver && 'border-red-400 text-red-700 placeholder:text-red-700',
                              )}
                              value={manual}
                              onValue={(v) => setRollConsumed((prev) => ({ ...prev, [item.key]: v }))}
                            />
                          </td>
                          <td
                            className={cx(
                              'py-1 text-right align-middle font-bold tabular-nums whitespace-nowrap',
                              isOver ? 'text-red-600' : 'text-emerald-700',
                            )}
                          >
                            {lq > 0 || manual.trim() ? `${fmtBal(bal)} ${u}` : '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-white/80 font-bold text-slate-900">
                      <td className="py-1.5 pr-2 whitespace-nowrap">Total ({g.colour})</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums text-emerald-700 whitespace-nowrap">{num3(g.totalQty)} {uLabel}</td>
                      <td className="py-1.5 pr-2 text-slate-600 whitespace-nowrap">{perLay}/lay</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums text-indigo-700 whitespace-nowrap">{num(ownerAvg)}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums text-indigo-700 whitespace-nowrap">
                        {grpOnePc > 0 ? (p.measure === 'kg' ? `${round2(grpOnePc * 1000)} g` : `${num3(grpOnePc)} m`) : '—'}
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums whitespace-nowrap">{grpLay}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums whitespace-nowrap">{num(grpCut)} pcs</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums whitespace-nowrap">{num3(grpConsumed)} {u}</td>
                      <td className={cx('py-1.5 text-right tabular-nums whitespace-nowrap', grpBalance < -0.0001 ? 'text-red-600' : 'text-emerald-700')}>
                        {fmtBal(grpBalance)} {u}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )
        })}
      </div>

      {/* Overall Totals Bar */}
      <div className={cx('mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm tabular-nums', totalBalance < -0.0001 ? 'border-red-300 bg-red-50/70' : 'border-indigo-200 bg-indigo-50/50')}>
        <span>Overall {uLabel}: <b>{num3(totalRollWeight)} {uLabel}</b></span>
        <span>Lay QTY: <b>{totalLayQty}</b></span>
        <span>1-Pc Avg: <b className="text-indigo-700">{overallOnePcAvg > 0 ? (p.measure === 'kg' ? `${round2(overallOnePcAvg * 1000)} g` : `${num3(overallOnePcAvg)} m`) : '—'}</b></span>
        <span>Cutting Quantity: <b>{num(totalCuttingQty)} pcs</b></span>
        <span>Consumed: <b className={totalBalance < -0.0001 ? 'text-red-600' : undefined}>{num3(totalConsumed)} {u}</b></span>
        <span className={cx('font-bold', totalBalance < -0.0001 ? 'text-red-600' : 'text-emerald-700')}>
          Balance: {fmtBal(totalBalance)} {u}
        </span>
      </div>
      {hasOverConsumed && (
        <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
          Extra weight used:{' '}
          {totalBalance < -0.0001
            ? `Consumed (${num3(totalConsumed)} ${u}) exceeds allocated fabric (${num3(totalRollWeight)} ${u}) by ${num3(Math.abs(totalBalance))} ${u}. Adjust Lay QTY or Consumed.`
            : 'One or more rolls exceed their allocated weight (shown in red above).'}
        </p>
      )}

      {/* Cut pieces by size */}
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
                  className="mt-1 h-11 w-full rounded-md border border-slate-300 bg-white text-center text-base font-semibold"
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
        <div className={cx('mt-2 text-sm font-semibold', totalCutBySize === form.cuttingQty && totalCutBySize > 0 ? 'text-emerald-700' : 'text-amber-700')}>
          Total {num(totalCutBySize)} / Cutting Quantity {num(form.cuttingQty)}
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
