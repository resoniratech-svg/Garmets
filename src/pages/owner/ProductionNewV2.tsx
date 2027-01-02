import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { CuttingFields, fromCuttingDraft, toCuttingDraft, type CuttingDraft } from '../../components/flow/CuttingFields'
import { BackLink, FabricSwatch } from '../../components/shared'
import { Button, Card, cx, Field, Input, NumInput, PageTitle, Segmented, useRun } from '../../components/ui'
import { nextProductionNo } from '../../data/api'
import { fabricSummaries, inwardDate, inwardFabricOfPiece, pieceAvailable, pieceCode, pieceColour, piecePcsCount, pieceUnit, totals } from '../../data/derived'
import { money, num, num3, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { Inward, Measure, Piece } from '../../data/types'

const STEPS = ['Fabric', 'Cuttings']
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000

interface Avail {
  key: string
  inward: Inward
  piece: Piece
  avail: number
  rate: number
}

export default function ProductionNewV2() {
  const { db, flow } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const [step, setStep] = useState(0)
  const [prodNo, setProdNo] = useState(() => nextProductionNo(db))
  const stock = useMemo(() => fabricSummaries(db).filter((f) => f.left > 0.004), [db])
  const [measure, setMeasure] = useState<Measure>(() => (stock.some((f) => f.measure === 'kg') ? 'kg' : 'm'))
  const fabrics = stock.filter((f) => f.measure === measure)
  const [fabric, setFabric] = useState<string>('')
  const [type, setType] = useState<'All' | 'Lump' | 'Roll'>('All')
  const [colourFilter, setColourFilter] = useState<string>('all')
  const [target, setTarget] = useState('')
  const [takeMap, setTakeMap] = useState<Record<string, string>>({})
  const [cut, setCut] = useState<CuttingDraft>(() => toCuttingDraft())
  const [withCutting, setWithCutting] = useState(true)
  const u = measure === 'kg' ? 'kg' : 'm'
  const uLabel = measure === 'kg' ? 'KG' : 'MTR'
  const colourImages = db.colourImages ?? {}

  // All pieces of the chosen fabric (including used ones so "All colours" shows every colour)
  const allFabricPieces: Avail[] = useMemo(() => {
    if (!fabric) return []
    return [...db.inwards]
      .sort((a, b) => inwardDate(a).localeCompare(inwardDate(b)) || a.createdAt.localeCompare(b.createdAt))
      .flatMap((inw) =>
        [...inw.pieces]
          .sort((a, b) => a.sno - b.sno)
          .filter((pc) => pieceUnit(inw, pc) === measure && inwardFabricOfPiece(inw, pc).name.trim().toLowerCase() === fabric.toLowerCase() && (type === 'All' || pc.type === type))
          .map((pc) => ({ key: `${inw.id}/${pc.id}`, inward: inw, piece: pc, avail: pieceAvailable(pc), rate: inwardFabricOfPiece(inw, pc).price || pc.rate })),
      )
  }, [db.inwards, fabric, measure, type])

  // Only available pieces can be allocated
  const avail: Avail[] = useMemo(() => allFabricPieces.filter((a) => a.avail > 0.004), [allFabricPieces])

  const takeTarget = (v: string) => {
    setTarget(v)
    let rem = r2(toNum(v))
    const next: Record<string, string> = {}
    for (const a of avail) {
      if (rem <= 0.0001) break
      const t = r2(Math.min(a.avail, rem))
      next[a.key] = String(t)
      rem = r2(rem - t)
    }
    setTakeMap(next)
  }
  const picked = avail.map((a) => ({ ...a, take: r2(Math.min(a.avail, toNum(takeMap[a.key] ?? ''))) })).filter((a) => a.take > 0)
  const t = totals(picked.map((a) => ({ qty: a.take, rate: a.rate })))
  const totalAvail = r2(avail.reduce((s, a) => s + a.avail, 0))
  const inwardCount = new Set(picked.map((a) => a.inward.id)).size

  const colourGroups = useMemo(() => {
    const groups: {
      key: string
      colourKey: string
      colour: string
      image?: string
      inwardNo: string
      supplier: string
      items: Avail[]
      availTotal: number
    }[] = []
    const byKey = new Map<string, (typeof groups)[number]>()
    for (const a of allFabricPieces) {
      const fab = inwardFabricOfPiece(a.inward, a.piece)
      const c = (pieceColour(a.inward, a.piece) || fab.colour || 'Default').trim() || 'Default'
      const colourKey = c.toLowerCase()
      const key = `${a.inward.id}::${colourKey}`
      let g = byKey.get(key)
      if (!g) {
        g = {
          key,
          colourKey,
          colour: c,
          image: colourImages[colourKey] || fab.image,
          inwardNo: a.inward.no,
          supplier: a.inward.supplier,
          items: [],
          availTotal: 0,
        }
        byKey.set(key, g)
        groups.push(g)
      } else if (!g.image && (colourImages[colourKey] || fab.image)) {
        g.image = colourImages[colourKey] || fab.image
      }
      g.items.push(a)
      g.availTotal = r3(g.availTotal + a.avail)
    }
    return groups
  }, [allFabricPieces, colourImages])

  const colourTabs = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number; total: number }>()
    for (const g of colourGroups) {
      const cur = map.get(g.colourKey)
      if (cur) {
        cur.count += g.items.length
        cur.total = r3(cur.total + g.availTotal)
      } else {
        map.set(g.colourKey, { key: g.colourKey, label: g.colour, count: g.items.length, total: g.availTotal })
      }
    }
    return [...map.values()]
  }, [colourGroups])

  const visibleGroups = colourFilter === 'all' ? colourGroups : colourGroups.filter((g) => g.colourKey === colourFilter)

  const togglePiece = (a: Avail) => {
    if (a.avail <= 0.004) return
    setTakeMap((prev) => {
      const cur = toNum(prev[a.key] ?? '')
      const next = { ...prev }
      if (cur > 0) delete next[a.key]
      else next[a.key] = String(r3(a.avail))
      const sum = avail.reduce((s, x) => s + Math.min(x.avail, toNum(next[x.key] ?? '')), 0)
      setTarget(sum > 0 ? String(r2(sum)) : '')
      return next
    })
  }

  const toggleGroup = (items: Avail[]) => {
    const selectable = items.filter((a) => a.avail > 0.004)
    if (!selectable.length) return
    setTakeMap((prev) => {
      const allChecked = selectable.every((a) => toNum(prev[a.key] ?? '') > 0)
      const next = { ...prev }
      for (const a of selectable) {
        if (allChecked) delete next[a.key]
        else next[a.key] = String(r3(a.avail))
      }
      const sum = avail.reduce((s, x) => s + Math.min(x.avail, toNum(next[x.key] ?? '')), 0)
      setTarget(sum > 0 ? String(r2(sum)) : '')
      return next
    })
  }

  const setPieceTake = (a: Avail, val: string) => {
    setTakeMap((prev) => {
      const next = { ...prev }
      if (!val.trim() || toNum(val) <= 0) delete next[a.key]
      else next[a.key] = val
      const sum = avail.reduce((s, x) => s + Math.min(x.avail, toNum(next[x.key] ?? '')), 0)
      setTarget(sum > 0 ? String(r2(sum)) : '')
      return next
    })
  }

  const next = () => {
    if (!fabric) return run(() => { throw new Error('Choose the fabric') })
    if (!(t.qty > 0)) return run(() => { throw new Error('Enter the quantity to take') })
    if (!cut.fabricToUse) setCut({ ...cut, fabricToUse: String(t.qty) })
    setStep(1)
    window.scrollTo({ top: 0 })
  }

  const save = () => {
    let id = ''
    let no = ''
    const ok = run(
      () => {
        const input = withCutting ? fromCuttingDraft(cut) : null
        if (input && !input.sizeGrid.length) throw new Error('Fill the lay marking sizes of C1, or untick "Add C1 now"')
        const p = flow.createProductionV2({
          no: prodNo,
          measure,
          takes: picked.map((a) => ({ inwardId: a.inward.id, pieceId: a.piece.id, qty: a.take })),
          cuttings: input ? [input] : [],
        })
        id = p.id
        no = `${p.no} · ${p.miId}`
      },
      () => `Saved ${no} ✓`,
    )
    if (ok) {
      navigate(`/production/${id}`)
      window.scrollTo({ top: 0 })
    }
  }

  return (
    <div className="space-y-4">
      <BackLink to="/production" label="Production" />
      <PageTitle title="New production" sub="Take a pool of fabric, then split it into cuttings C1, C2 …" />
      <ol className="flex gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1">
            <button
              type="button"
              onClick={() => (i < step ? setStep(i) : i === 1 ? next() : undefined)}
              className={cx('flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 text-sm font-semibold', i === step ? 'border-indigo-600 bg-indigo-600 text-white' : i < step ? 'border-indigo-200 bg-indigo-50 text-indigo-800' : 'border-slate-200 text-slate-500')}
            >
              <span className="grid size-6 place-items-center rounded-full bg-white/20 text-xs">{i + 1}</span>
              {s}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <>
          <Card title="1 · Fabric">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Production No">
                <Input value={prodNo} onChange={(e) => setProdNo(e.target.value)} />
              </Field>
              <Field label="Measured in">
                <Segmented
                  value={measure}
                  onChange={(m) => {
                    setMeasure(m)
                    setFabric('')
                    setColourFilter('all')
                    setTakeMap({})
                    setTarget('')
                  }}
                  options={[
                    { value: 'kg', label: 'Kgs' },
                    { value: 'm', label: 'Meters' },
                  ]}
                />
              </Field>
            </div>
            <div className="mt-4">
              <span className="mb-1 block text-sm font-medium text-slate-700">Fabric in stock</span>
              {fabrics.length === 0 ? (
                <p className="text-sm text-slate-500">No fabric in stock in {measure === 'kg' ? 'Kgs' : 'Meters'}.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {fabrics.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      aria-pressed={fabric.toLowerCase() === f.fabric.toLowerCase()}
                      onClick={() => {
                        setFabric(f.fabric)
                        setColourFilter('all')
                        setTakeMap({})
                        setTarget('')
                      }}
                      className={cx('rounded-lg border p-3 text-left', fabric.toLowerCase() === f.fabric.toLowerCase() ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-200' : 'border-slate-200 hover:bg-slate-50')}
                    >
                      <div className="font-semibold text-slate-900">{f.fabric}</div>
                      <div className="text-sm text-slate-600">
                        {num(f.left)} {u} left · {f.pieces} pieces · {f.inwards} inward{f.inwards === 1 ? '' : 's'} · avg {money(f.avgRate)}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Card>

          {fabric && (
            <Card title={`Quantity to take · ${fabric}`}>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label={`Quantity to take (${u})`} required>
                  <NumInput value={target} onValue={takeTarget} placeholder={`up to ${num(totalAvail)}`} />
                </Field>
                <Field label="Pieces">
                  <Segmented
                    value={type}
                    onChange={(v) => {
                      setType(v)
                      setColourFilter('all')
                      setTakeMap({})
                      setTarget('')
                    }}
                    options={[
                      { value: 'All', label: 'All' },
                      { value: 'Lump', label: 'Lumps' },
                      { value: 'Roll', label: 'Rolls' },
                    ]}
                  />
                </Field>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <div className="text-xs text-slate-500">Taking</div>
                  <div className="text-lg font-bold">
                    {num(t.qty)} {u}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <div className="text-xs text-slate-500">Average rate</div>
                  <div className="text-lg font-bold">{money(t.avg)}</div>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <div className="text-xs text-slate-500">Cost</div>
                  <div className="text-lg font-bold">{money(t.cost)}</div>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <div className="text-xs text-slate-500">From</div>
                  <div className="text-lg font-bold">
                    {picked.length} pcs · {inwardCount} inward{inwardCount === 1 ? '' : 's'}
                  </div>
                </div>
              </div>
              {colourTabs.length > 1 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-medium text-slate-500">Colour:</span>
                  <button
                    type="button"
                    onClick={() => setColourFilter('all')}
                    className={cx(
                      'rounded-full border px-3 py-1 text-xs font-semibold transition',
                      colourFilter === 'all'
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300',
                    )}
                  >
                    All colours
                  </button>
                  {colourTabs.map((ct) => (
                    <button
                      key={ct.key}
                      type="button"
                      onClick={() => setColourFilter(ct.key)}
                      className={cx(
                        'rounded-full border px-3 py-1 text-xs font-semibold transition',
                        colourFilter === ct.key
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300',
                      )}
                    >
                      {ct.label} {ct.total > 0.004 ? `(${ct.count} · ${num(ct.total)} ${u})` : '(Used)'}
                    </button>
                  ))}
                </div>
              )}

              <div
                className={cx(
                  'mt-4 grid grid-cols-1 gap-3',
                  visibleGroups.length === 2 && 'sm:grid-cols-2',
                  visibleGroups.length === 3 && 'sm:grid-cols-2 lg:grid-cols-3',
                  visibleGroups.length >= 4 && 'sm:grid-cols-2 lg:grid-cols-4',
                )}
              >
                {visibleGroups.map((g, gIdx) => {
                  const selectable = g.items.filter((a) => a.avail > 0.004)
                  const groupTaking = r3(selectable.reduce((s, a) => s + Math.min(a.avail, toNum(takeMap[a.key] ?? '')), 0))
                  const allChecked = selectable.length > 0 && selectable.every((a) => toNum(takeMap[a.key] ?? '') > 0)
                  const someChecked = selectable.some((a) => toNum(takeMap[a.key] ?? '') > 0) && !allChecked
                  const fullyUsed = selectable.length === 0
                  const unitWord = g.items.every((x) => x.piece.type === 'Lump') ? (g.items.length === 1 ? 'Lump' : 'Lumps') : g.items.length === 1 ? 'Roll' : 'Rolls'
                  return (
                    <div key={g.key} className={cx('min-w-0 rounded-xl border border-slate-200 p-2.5', fullyUsed ? 'bg-slate-50/70 opacity-75' : 'bg-slate-50/40')}>
                      <div className="mb-2 space-y-1.5 border-b border-slate-200/80 pb-2">
                        <div className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            aria-label={`Select all ${g.colour} ${unitWord.toLowerCase()}`}
                            disabled={fullyUsed}
                            className="mt-0.5 size-4 shrink-0 cursor-pointer accent-indigo-600 disabled:cursor-not-allowed"
                            checked={allChecked}
                            ref={(el) => {
                              if (el) el.indeterminate = someChecked
                            }}
                            onChange={() => toggleGroup(g.items)}
                          />
                          <FabricSwatch colour={g.colour} image={g.image} size="sm" showLabel={false} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-extrabold leading-tight text-slate-900" title={fabric}>
                              {fabric}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] font-semibold text-slate-700">
                              {gIdx + 1}. {g.colour} · {g.items.length} {unitWord}
                            </div>
                            <div className="truncate text-[10px] text-slate-500">
                              {g.inwardNo}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold tabular-nums">
                          {fullyUsed ? (
                            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-600">
                              Used · 0 {uLabel}
                            </span>
                          ) : (
                            <span className={cx('rounded px-1.5 py-0.5', measure === 'kg' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700')}>
                              {num3(g.availTotal)} {uLabel}
                            </span>
                          )}
                          {groupTaking > 0 && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700">
                              Take {num3(groupTaking)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[11px]">
                          <thead>
                            <tr className="border-b border-slate-200 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                              <th className="w-5 py-1 pr-1" />
                              <th className="py-1 pr-1 whitespace-nowrap">Roll/Lump</th>
                              <th className="py-1 pr-1 text-right whitespace-nowrap">Weight</th>
                              <th className="w-15 py-1 text-right whitespace-nowrap">Take ({u})</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70">
                            {g.items.map((a, rIdx) => {
                              const isUsed = a.avail <= 0.004
                              const takeVal = takeMap[a.key] ?? ''
                              const takeNum = toNum(takeVal)
                              const checked = !isUsed && takeNum > 0
                              return (
                                <tr
                                  key={a.key}
                                  className={cx(
                                    'transition',
                                    isUsed ? 'opacity-60' : checked ? 'bg-indigo-50/70' : 'hover:bg-white',
                                  )}
                                >
                                  <td className="py-1 pr-1 align-middle">
                                    <input
                                      type="checkbox"
                                      disabled={isUsed}
                                      aria-label={`Select ${pieceCode(a.inward, a.piece)}`}
                                      className="size-3.5 cursor-pointer accent-indigo-600 disabled:cursor-not-allowed"
                                      checked={checked}
                                      onChange={() => togglePiece(a)}
                                    />
                                  </td>
                                  <td
                                    onClick={() => !isUsed && togglePiece(a)}
                                    title={pieceCode(a.inward, a.piece)}
                                    className={cx('py-1 pr-1 align-middle font-semibold text-slate-700 whitespace-nowrap', !isUsed && 'cursor-pointer')}
                                  >
                                    {a.piece.type} {rIdx + 1}
                                    {piecePcsCount(a.piece) > 1 && (
                                      <span className="ml-1 rounded bg-indigo-50 px-1 py-0.5 text-[10px] font-bold text-indigo-700">
                                        {piecePcsCount(a.piece)}P
                                      </span>
                                    )}
                                  </td>
                                  <td
                                    onClick={() => !isUsed && togglePiece(a)}
                                    className={cx('py-1 pr-1 text-right align-middle font-semibold tabular-nums text-slate-900 whitespace-nowrap', !isUsed && 'cursor-pointer')}
                                  >
                                    {num3(isUsed ? a.piece.qty : a.avail)}
                                  </td>
                                  <td className="py-1 text-right align-middle">
                                    {isUsed ? (
                                      <span className="inline-block rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                        Used
                                      </span>
                                    ) : (
                                      <NumInput
                                        aria-label={`Take from ${pieceCode(a.inward, a.piece)}`}
                                        placeholder="0"
                                        className={cx('!min-h-7 !w-14 bg-white !px-1.5 text-right text-[11px] tabular-nums', checked && 'border-indigo-400 font-semibold')}
                                        value={takeVal}
                                        onValue={(v) => setPieceTake(a, v)}
                                      />
                                    )}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )
                })}
                {visibleGroups.length === 0 && (
                  <p className="text-sm text-slate-500">No available pieces match this filter.</p>
                )}
              </div>
            </Card>
          )}
          <div className="flex justify-end">
            <Button size="lg" onClick={next}>
              Next: Cuttings ›
            </Button>
          </div>
        </>
      )}

      {step === 1 && (
        <>
          <Card
            title="2 · Cuttings"
            action={
              <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-700">
                <input type="checkbox" className="size-5 accent-indigo-600" checked={withCutting} onChange={(e) => setWithCutting(e.target.checked)} />
                Add C1 now
              </label>
            }
          >
            <p className="mb-4 text-sm text-slate-600">
              {fabric} · {num(t.qty)} {u} at {money(t.avg)}/{u}. Add C1 now; add C2, C3 … any time later on the production page.
            </p>
            {withCutting ? <CuttingFields value={cut} onChange={setCut} fabric={fabric} measure={measure} label="C1" /> : <p className="text-sm text-slate-500">The production is saved with no cutting yet.</p>}
          </Card>
          <div className="flex justify-between gap-2">
            <Button variant="secondary" onClick={() => setStep(0)}>
              ‹ Fabric
            </Button>
            <Button size="lg" variant="success" onClick={save}>
              Save production
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
