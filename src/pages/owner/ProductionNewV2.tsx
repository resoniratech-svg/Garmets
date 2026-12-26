import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { CuttingFields, fromCuttingDraft, toCuttingDraft, type CuttingDraft } from '../../components/flow/CuttingFields'
import { BackLink } from '../../components/shared'
import { Button, Card, cx, Field, Input, NumInput, PageTitle, Segmented, useRun } from '../../components/ui'
import { nextProductionNo } from '../../data/api'
import { fabricSummaries, inwardDate, inwardFabricOfPiece, pieceAvailable, pieceCode, pieceUnit, totals } from '../../data/derived'
import { money, num, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { Inward, Measure, Piece } from '../../data/types'

const STEPS = ['Fabric', 'Cuttings']
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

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
  const [target, setTarget] = useState('')
  const [takeMap, setTakeMap] = useState<Record<string, string>>({})
  const [cut, setCut] = useState<CuttingDraft>(() => toCuttingDraft())
  const [withCutting, setWithCutting] = useState(true)
  const u = measure === 'kg' ? 'kg' : 'm'

  // Pieces of the chosen fabric, oldest inward first, then Sl No
  const avail: Avail[] = useMemo(() => {
    if (!fabric) return []
    return [...db.inwards]
      .sort((a, b) => inwardDate(a).localeCompare(inwardDate(b)) || a.createdAt.localeCompare(b.createdAt))
      .flatMap((inw) =>
        [...inw.pieces]
          .sort((a, b) => a.sno - b.sno)
          .filter((pc) => pieceUnit(inw, pc) === measure && inwardFabricOfPiece(inw, pc).name.trim().toLowerCase() === fabric.toLowerCase() && pieceAvailable(pc) > 0.004 && (type === 'All' || pc.type === type))
          .map((pc) => ({ key: `${inw.id}/${pc.id}`, inward: inw, piece: pc, avail: pieceAvailable(pc), rate: inwardFabricOfPiece(inw, pc).price || pc.rate })),
      )
  }, [db.inwards, fabric, measure, type])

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
              <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {avail.map((a) => (
                  <li key={a.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0">
                      <b>{pieceCode(a.inward, a.piece)}</b> · {a.piece.type} · {a.inward.supplier} <span className="text-slate-500">· {num(a.avail)} {u} left · {money(a.rate)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <NumInput aria-label={`Take from ${pieceCode(a.inward, a.piece)}`} className="w-24" value={takeMap[a.key] ?? ''} onValue={(v) => setTakeMap({ ...takeMap, [a.key]: v })} />
                      <span className="w-12 text-xs text-slate-500">{toNum(takeMap[a.key] ?? '') > 0 && toNum(takeMap[a.key] ?? '') < a.avail ? 'part' : ''}</span>
                    </span>
                  </li>
                ))}
              </ul>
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
