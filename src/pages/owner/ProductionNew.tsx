import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ChargesEditor, fromChargesDraft, toChargesDraft, type ChargesDraft } from '../../components/Controls'
import { SendModal } from '../../components/OwnerModals'
import { TotalsStrip } from '../../components/ProductionParts'
import { BackLink } from '../../components/shared'
import { ActionBar, Button, Card, Combo, cx, EmptyState, Field, NumInput, PageTitle, Segmented, Select, UnitTag, useRun } from '../../components/ui'
import { nextProductionNo, uid } from '../../data/api'
import { BOM_ITEMS, BOM_UNITS, emptyCharges, GENDERS, MODELS, PRODUCTS, SLEEVES, STYLE_STATUSES, UNITS } from '../../data/constants'
import { checkQty, currentCode, fabricRequired, fabricSummaries, isStopped, totals, withUsed } from '../../data/derived'
import { fmtDate, measureName, money, num, qty, round2, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { Inward, Measure, Piece, StyleDetails, UnitId } from '../../data/types'

const STEPS = ['Style & Order', 'Fabric', 'BOM', 'Job Card']

interface BomDraft {
  id: string
  item: string
  qty: string
  unit: string
  amount: string
}

const pieceKey = (inwardId: string, pieceId: string) => `${inwardId}/${pieceId}`

function StepBar({ step, onGo }: { step: number; onGo: (i: number) => void }) {
  return (
    <ol className="mb-5 grid grid-cols-4 gap-1.5">
      {STEPS.map((s, i) => (
        <li key={s}>
          <button
            type="button"
            disabled={i >= step}
            onClick={() => onGo(i)}
            className="flex min-h-11 w-full flex-col items-start justify-center gap-1 text-left disabled:cursor-default"
          >
            <span className={cx('h-1.5 w-full rounded-full', i <= step ? 'bg-indigo-600' : 'bg-slate-200')} />
            <span className={cx('text-xs font-semibold sm:text-sm', i === step ? 'text-indigo-700' : i < step ? 'text-slate-700' : 'text-slate-400')}>
              {i + 1} {s}
            </span>
          </button>
        </li>
      ))}
    </ol>
  )
}

export default function ProductionNew() {
  const { db, createProduction } = useData()
  const navigate = useNavigate()
  const run = useRun()

  const [step, setStep] = useState(0)
  const [measure, setMeasure] = useState<Measure>('kg')
  const [sel, setSel] = useState<string[]>([])
  const [fabricPick, setFabricPick] = useState<string | null>(null)
  const [style, setStyle] = useState<StyleDetails>({
    styleName: '',
    styleId: '',
    product: '',
    gender: '',
    model: '',
    boxMode: '',
    status: '',
    sleeves: '',
    fabric: '',
  })
  const [fabricTouched, setFabricTouched] = useState(false)
  const [bom, setBom] = useState<BomDraft[]>([])
  const [units, setUnits] = useState<UnitId[]>(['cutting', 'stitching', 'packing', 'dispatch'])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [orderQty, setOrderQty] = useState('')
  const [fpp, setFpp] = useState('')
  const [charges, setCharges] = useState<ChargesDraft>(() => toChargesDraft(emptyCharges()))
  const [created, setCreated] = useState<{ id: string; no: string; miId: string } | null>(null)
  const [sendOpen, setSendOpen] = useState(false)

  // Fabrics in stock for the chosen unit (Kg / Metre)
  const fabrics = useMemo(
    () =>
      fabricSummaries(db)
        .filter((f) => f.measure === measure && f.left > 0)
        .map((f) => ({ ...f, name: f.fabric, qty: f.left })),
    [db, measure],
  )
  // The style's fabric if it is in stock, or the only fabric in stock → choose it automatically
  const styleFabric = fabrics.find((f) => f.name.toLowerCase() === style.fabric.trim().toLowerCase())?.name
  const fabric = fabricPick ?? styleFabric ?? (fabrics.length === 1 ? fabrics[0].name : null)
  const required = fabricRequired({ orderQty: toNum(orderQty), fabricPerPiece: toNum(fpp) })

  // Available pieces of the chosen fabric, grouped by inward
  const groups = useMemo(
    () =>
      fabric
        ? db.inwards
            .filter((i) => i.measure === measure && i.fabric.trim().toLowerCase() === fabric.toLowerCase())
            .map((inward) => ({ inward, pieces: inward.pieces.filter((p) => !p.usedIn) }))
            .filter((g) => g.pieces.length > 0)
        : [],
    [db.inwards, measure, fabric],
  )
  const selected = useMemo(() => {
    const out: { inward: Inward; piece: Piece; key: string }[] = []
    for (const g of groups) for (const p of g.pieces) if (sel.includes(pieceKey(g.inward.id, p.id))) out.push({ inward: g.inward, piece: p, key: pieceKey(g.inward.id, p.id) })
    return out
  }, [groups, sel])
  const t = totals(selected.map((s) => s.piece))
  const u = measure === 'kg' ? 'kg' : 'm'
  const bomSum = round2(bom.reduce((s, b) => s + toNum(b.amount), 0))
  const used = db.productions.map((p) => p.style)
  const opts = {
    styleName: withUsed([], used.map((x) => x.styleName)),
    styleId: withUsed([], used.map((x) => x.styleId)),
    product: withUsed(PRODUCTS, used.map((x) => x.product)),
    gender: withUsed(GENDERS, used.map((x) => x.gender)),
    model: withUsed(MODELS, used.map((x) => x.model)),
    status: withUsed(STYLE_STATUSES, used.map((x) => x.status)),
    sleeves: withUsed(SLEEVES, used.map((x) => x.sleeves)),
    boxMode: withUsed(['10', '12', '20', '24', '25', '50'], used.map((x) => x.boxMode)),
    fabric: withUsed([], [...db.inwards.map((i) => i.fabric), ...used.map((x) => x.fabric)]),
    pattern: withUsed([], [...db.styles.map((x) => x.pattern), ...used.map((x) => x.pattern)]),
  }
  const bomItems = withUsed(BOM_ITEMS, db.productions.flatMap((p) => p.bom.map((b) => b.item)))
  const masterList = [...db.styles].sort(
    (a, b) => Number(isStopped(a.status)) - Number(isStopped(b.status)) || currentCode(a).localeCompare(currentCode(b), undefined, { numeric: true }),
  )
  const picked = db.styles.find((x) => x.id === style.masterId)
  const bomUnits = withUsed(BOM_UNITS, db.productions.flatMap((p) => p.bom.map((b) => b.unit)))

  const toggle = (k: string) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]))
  const setS = (k: keyof StyleDetails, v: string) => {
    setStyle((s) => ({ ...s, [k]: v, ...(k === 'styleId' || k === 'styleName' ? { masterId: undefined } : {}) }))
    setErrors((e) => ({ ...e, [k]: '' }))
  }

  const next = () => {
    if (step === 0) {
      const e: Record<string, string> = {}
      if (!style.styleName.trim()) e.styleName = 'Enter the style name'
      const oq = toNum(orderQty)
      if (!(oq > 0) || !Number.isInteger(oq)) e.orderQty = 'Enter the order qty (whole pieces)'
      if (Object.keys(e).length) return setErrors(e)
    }
    if (step === 1) {
      if (selected.length === 0) return setErrors({ pieces: 'Tick at least one lump or roll' })
      if (!fabricTouched) setStyle((s) => ({ ...s, fabric: fabric ?? '' }))
    }
    if (step === 2 && bom.some((b) => !b.item.trim() && (b.qty || b.amount))) return setErrors({ bom: 'Every BOM row needs an item name' })
    setErrors({})
    setStep(step + 1)
    window.scrollTo({ top: 0 })
  }

  const save = () => {
    let made: { id: string; no: string; miId: string } | null = null
    const ok = run(() => {
      const p = createProduction({
        measure,
        pieceRefs: selected.map((s) => ({ inwardId: s.inward.id, pieceId: s.piece.id })),
        style: { ...style, styleName: style.styleName.trim(), styleId: style.styleId.trim() },
        bom: bom
          .filter((b) => b.item.trim())
          .map((b) => ({ item: b.item.trim(), qty: toNum(b.qty), unit: b.unit, amount: toNum(b.amount) })),
        units,
        orderQty: toNum(orderQty),
        fabricPerPiece: toNum(fpp),
        charges: fromChargesDraft(charges),
      })
      made = { id: p.id, no: p.no, miId: p.miId }
    })
    if (ok && made) {
      setCreated(made)
      setSendOpen(true)
      window.scrollTo({ top: 0 })
    }
  }

  /* ---------- After save ---------- */
  if (created)
    return (
      <>
        <div className="mx-auto max-w-lg py-6 text-center">
          <div className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-100 text-3xl text-emerald-700">✓</div>
          <h1 className="mt-4 text-2xl font-bold">Production {created.no} saved</h1>
          <p className="mt-2 text-slate-600">Material Issue ID</p>
          <p className="mt-1 inline-block rounded-lg bg-indigo-50 px-4 py-2 text-2xl font-bold tracking-wide text-indigo-700">{created.miId}</p>
          <p className="mt-3 text-sm text-slate-600">
            It becomes <b>{created.miId}/1</b> when sent to the first unit, <b>{created.miId}/2</b> for the next unit, and so on.
          </p>
          <p className="mt-2 text-sm text-slate-500">The selected pieces are now “Used in {created.no}” and have left Stock.</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button size="lg" onClick={() => setSendOpen(true)}>
              Send to a unit
            </Button>
            <Link to={`/productions/${created.id}`}>
              <Button size="lg" variant="secondary" full>
                Open production
              </Button>
            </Link>
          </div>
        </div>
        <SendModal productionId={sendOpen ? created.id : null} onClose={() => setSendOpen(false)} onSent={() => navigate(`/productions/${created.id}`)} />
      </>
    )

  return (
    <>
      <BackLink to="/productions" label="Productions" />
      <PageTitle title="New Production" sub={`${nextProductionNo(db)} · step ${step + 1} of 4`} />
      <StepBar step={step} onGo={setStep} />

      {/* ---------- 1 Style & Order ---------- */}
      {step === 0 && (
        <div className="space-y-4">
        <Card title="Style details">
          <Field label="Pick from Product Master" className="mb-4">
            <Select
              value={style.masterId ?? ''}
              onChange={(e) => {
                const st = db.styles.find((x) => x.id === e.target.value)
                if (!st) return setStyle((s) => ({ ...s, masterId: undefined }))
                setStyle((s) => ({
                  ...s,
                  masterId: st.id,
                  styleName: st.styleName,
                  styleId: currentCode(st),
                  product: st.product,
                  sleeves: st.sleeves,
                  status: st.status,
                  pattern: st.pattern,
                  boxMode: st.boxMode || s.boxMode,
                  fabric: st.fabric || s.fabric,
                }))
                if (st.fabricPerPiece) {
                  setFpp(String(st.fabricPerPiece))
                  const m = st.fabricPerPieceUnit ?? 'kg'
                  if (m !== measure) {
                    setMeasure(m)
                    setFabricPick(null)
                    setSel([])
                  }
                }
                setErrors({})
              }}
            >
              <option value="">— Choose a style (or type below) —</option>
              {masterList.map((st) => (
                <option key={st.id} value={st.id}>
                  {currentCode(st)} · {st.product} · {st.sleeves} · {st.fabric} · {st.pattern}
                  {isStopped(st.status) ? ` (${st.status})` : ''}
                </option>
              ))}
            </Select>
          </Field>
          {picked && isStopped(picked.status) && (
            <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              ⚠ {currentCode(picked)} is marked <b>{picked.status}</b> in the Product Master. Check before making it again.
            </p>
          )}
          <p className="mb-4 text-sm text-slate-500">Type your own, or tap ▾ to pick from the list.</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                ['styleName', 'Style Name', 'e.g. Rock Star'],
                ['styleId', 'Style ID', 'e.g. T 304'],
                ['product', 'Product', 'e.g. Cargo Shorts'],
                ['gender', 'Gender', 'e.g. Men'],
                ['model', 'Model', 'e.g. Regular'],
                ['status', 'Status', 'e.g. Regular'],
                ['sleeves', 'Sleeves', 'e.g. Half'],
                ['boxMode', 'Box Mode (pieces per box)', 'e.g. 20'],
                ['fabric', 'Fabric', ''],
                ['pattern', 'Pattern / Style', 'e.g. Chest printing'],
              ] as [Exclude<keyof StyleDetails, 'masterId'>, string, string][]
            ).map(([k, label, ph]) => (
              <Field key={k} label={label} required={k === 'styleName'} error={errors[k]}>
                <Combo
                  value={style[k] ?? ''}
                  options={opts[k]}
                  placeholder={ph}
                  numeric={k === 'boxMode'}
                  onValue={(v) => {
                    if (k === 'fabric') setFabricTouched(true)
                    setS(k, v)
                  }}
                />
              </Field>
            ))}
          </div>
        </Card>
        <Card title="Order">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Order Qty (pieces)" required error={errors.orderQty}>
              <NumInput
                inputMode="numeric"
                value={orderQty}
                placeholder="e.g. 1000"
                onValue={(v) => {
                  setOrderQty(v.replace('.', ''))
                  setErrors((e) => ({ ...e, orderQty: '' }))
                }}
              />
            </Field>
            <Field label="Unit">
              <Segmented
                className="flex w-full"
                value={measure}
                onChange={(m) => {
                  if (m === measure) return
                  setMeasure(m)
                  setFabricPick(null)
                  setSel([])
                }}
                options={[
                  { value: 'kg', label: 'Kg' },
                  { value: 'm', label: 'Metre' },
                ]}
              />
            </Field>
            <Field label={`Fabric per piece (${u})`}>
              <NumInput value={fpp} onValue={setFpp} placeholder="e.g. 0.5" />
            </Field>
          </div>
          <div className="mt-4 rounded-lg bg-indigo-50 p-4">
            <p className="text-sm font-medium text-indigo-900">Fabric Required = Order Qty × Fabric per piece</p>
            <p className="mt-1 text-2xl font-bold text-indigo-950">
              {required > 0 ? (
                <>
                  {num(toNum(orderQty))} × {num(toNum(fpp))} = {qty(required, measure)}
                </>
              ) : (
                <span className="text-base font-medium text-indigo-900/70">Enter the order qty and fabric per piece</span>
              )}
            </p>
          </div>
        </Card>
        </div>
      )}

      {/* ---------- 2 Fabric ---------- */}
      {step === 1 && (
        <div className="grid gap-4 lg:grid-cols-[1fr_24rem] lg:items-start">
          <Card title="Select lumps / rolls">
            <RequiredStrip required={required} selected={t.qty} measure={measure} />
            {picked && picked.fabric && fabric && picked.fabric.trim().toLowerCase() !== fabric.trim().toLowerCase() && (
              <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                ⚠ Product Master says fabric <b>{picked.fabric}</b>, but you chose <b>{fabric}</b> pieces.
              </p>
            )}
            {fabrics.length > 0 && (
              <div className="mb-4">
                <p className="mb-2 text-sm font-medium text-slate-700">Fabric</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Fabric">
                  {fabrics.map((f) => {
                    const on = fabric?.toLowerCase() === f.name.toLowerCase()
                    return (
                      <button
                        key={f.name}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => {
                          if (on) return
                          setFabricPick(f.name)
                          setSel([])
                        }}
                        className={cx(
                          'block min-h-14 rounded-lg border px-3 py-2 text-left',
                          on ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200' : 'border-slate-200 hover:border-indigo-300',
                        )}
                      >
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate font-semibold text-slate-900">{f.name}</span>
                          <span className="shrink-0 font-bold text-emerald-700">
                            {qty(f.qty, measure)} <span className="text-xs font-medium text-slate-500">left</span>
                          </span>
                        </span>
                        <span className="block text-xs text-slate-500">
                          {f.pieces} pieces · {f.inwards} inward{f.inwards === 1 ? '' : 's'}
                        </span>
                        {f.used > 0 && (
                          <span className="block text-xs text-slate-500">
                            {qty(f.received, measure)} received · {qty(f.used, measure)} used in {f.uses.length} production{f.uses.length === 1 ? '' : 's'}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            {fabrics.length === 0 ? (
              <EmptyState title={`No ${measureName(measure)} pieces in stock`} text="Add an inward first." />
            ) : !fabric ? (
              <p className="rounded-lg bg-slate-50 p-4 text-center text-sm text-slate-600">Choose a fabric to see its lumps and rolls from all inwards.</p>
            ) : (
              <div className="space-y-4">
                {groups.map(({ inward, pieces }) => {
                  const keys = pieces.map((p) => pieceKey(inward.id, p.id))
                  const all = keys.every((k) => sel.includes(k))
                  return (
                    <div key={inward.id} className="rounded-lg border border-slate-200">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                        <div className="min-w-0 text-sm">
                          <span className="font-semibold text-slate-900">{inward.supplier}</span>
                          <span className="text-slate-500"> · {inward.no}</span>
                          <span className="block text-xs text-slate-500">Inward {fmtDate(inward.date)}</span>
                        </div>
                        <button
                          type="button"
                          className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                          onClick={() => setSel((s) => (all ? s.filter((k) => !keys.includes(k)) : [...new Set([...s, ...keys])]))}
                        >
                          {all ? 'Untick all' : 'Tick all'}
                        </button>
                      </div>
                      <ul className="divide-y divide-slate-100">
                        {pieces.map((p) => {
                          const k = pieceKey(inward.id, p.id)
                          return (
                            <li key={p.id}>
                              <label className={cx('flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2', sel.includes(k) && 'bg-indigo-50/60')}>
                                <input type="checkbox" className="size-5 shrink-0" checked={sel.includes(k)} onChange={() => toggle(k)} />
                                <span className="w-6 text-xs text-slate-400">{p.sno}</span>
                                <span className="w-12 text-sm">{p.type}</span>
                                <span className="flex-1 text-sm font-semibold">{qty(p.qty, measure)}</span>
                                <span className="text-sm text-slate-500">@ {money(p.rate)}</span>
                              </label>
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  )
                })}
              </div>
            )}
            {errors.pieces && <p className="mt-3 text-sm text-red-600">{errors.pieces}</p>}
          </Card>

          <Card title={`Selected (${selected.length})`} className="lg:sticky lg:top-6">
            {selected.length === 0 ? (
              <p className="text-sm text-slate-500">Tick pieces from any inwards.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {selected.map(({ inward, piece, key }) => (
                  <li key={key} className="flex items-center gap-2 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">
                        {inward.supplier} · {piece.type}
                      </div>
                      <div className="text-slate-500">
                        {num(piece.qty)} {u} × {money(piece.rate)} = <span className="font-semibold text-slate-800">{money(piece.qty * piece.rate)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove"
                      onClick={() => toggle(key)}
                      className="grid size-11 shrink-0 place-items-center rounded-lg text-xl text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <TotalsStrip
              highlight={2}
              items={[
                ['Total Qty', qty(t.qty, measure)],
                ['Total Cost', money(t.cost)],
                ['Average Rate', `${money(t.avg)}/${u}`],
              ]}
            />
          </Card>
        </div>
      )}

      {/* ---------- 3 BOM ---------- */}
      {step === 2 && (
        <Card title="Bill of Materials">
          {bom.length === 0 && <p className="mb-3 text-sm text-slate-500">No items yet. Add buttons, thread, labels…</p>}
          <div className="space-y-3">
            {bom.map((b, i) => {
              const upd = (patch: Partial<BomDraft>) => setBom((rows) => rows.map((r) => (r.id === b.id ? { ...r, ...patch } : r)))
              return (
                <div key={b.id} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-[2fr_1fr_1fr_1fr_2.75rem] md:items-end md:border-0 md:p-0">
                  <Field label="Item" className="col-span-2 md:col-span-1">
                    <Combo value={b.item} options={bomItems} onValue={(v) => upd({ item: v })} placeholder={`Item ${i + 1}`} />
                  </Field>
                  <Field label="Qty">
                    <NumInput value={b.qty} onValue={(v) => upd({ qty: v })} />
                  </Field>
                  <Field label="Unit">
                    <Combo value={b.unit} options={bomUnits} onValue={(v) => upd({ unit: v })} />
                  </Field>
                  <Field label="Amount ₹">
                    <NumInput value={b.amount} onValue={(v) => upd({ amount: v })} />
                  </Field>
                  <div className="flex items-end justify-end">
                    <Button variant="danger" aria-label={`Remove item ${i + 1}`} className="w-full md:w-11 md:px-0" onClick={() => setBom((rows) => rows.filter((r) => r.id !== b.id))}>
                      <span className="md:hidden">Remove</span>
                      <span className="hidden text-xl md:inline">×</span>
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
          {errors.bom && <p className="mt-2 text-sm text-red-600">{errors.bom}</p>}
          <Button
            variant="secondary"
            full
            className="mt-3 border-dashed"
            onClick={() => setBom((rows) => [...rows, { id: uid(), item: '', qty: '', unit: 'pcs', amount: '' }])}
          >
            + Add item
          </Button>
          <div className="mt-4 flex items-center justify-between rounded-lg bg-indigo-50 p-3">
            <span className="text-sm font-medium text-indigo-900">BOM Total</span>
            <span className="text-lg font-bold text-indigo-950">{money(bomSum)}</span>
          </div>
        </Card>
      )}

      {/* ---------- 4 Job Card ---------- */}
      {step === 3 && (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <Card title={`Job Card · ${nextProductionNo(db)} · MI${db.nextIssue}`}>
            <p className="mb-3 text-sm text-slate-600">Tick the units needed:</p>
            <div className="space-y-2">
              {UNITS.map((x) => {
                const fixed = x.id === 'dispatch'
                const on = fixed || units.includes(x.id)
                return (
                  <label
                    key={x.id}
                    className={cx(
                      'flex min-h-12 items-center gap-3 rounded-lg border px-3',
                      on ? 'border-indigo-200 bg-indigo-50/50' : 'border-slate-200',
                      fixed ? 'cursor-not-allowed' : 'cursor-pointer',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={on}
                      disabled={fixed}
                      onChange={() => setUnits((us) => (us.includes(x.id) ? us.filter((v) => v !== x.id) : [...us, x.id]))}
                    />
                    <UnitTag unit={x.id} />
                    {fixed && <span className="ml-auto text-xs text-slate-500">Always · last</span>}
                  </label>
                )
              })}
            </div>
          </Card>
          <Card title="Summary">
            <dl className="divide-y divide-slate-100 text-sm">
              {(
                [
                  ['Order Qty', `${num(toNum(orderQty))} pcs`],
                  ['Fabric per piece', toNum(fpp) > 0 ? qty(toNum(fpp), measure) : '—'],
                  ['Fabric Required', required > 0 ? qty(required, measure) : '—'],
                  ['Fabric Selected', qty(t.qty, measure)],
                  ['Average Rate', `${money(t.avg)}/${u}`],
                  ['Fabric Cost', money(t.cost)],
                  ['BOM Total', money(bomSum)],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between py-2">
                  <dt className="text-slate-600">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
              <div className="flex justify-between py-3 text-base">
                <dt className="font-semibold">Total Material Cost</dt>
                <dd className="text-lg font-bold text-indigo-700">{money(t.cost + bomSum)}</dd>
              </div>
            </dl>
            {required > 0 && checkQty(t.qty, required).kind === 'short' && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                ⚠ Selected fabric is <b>{qty(checkQty(t.qty, required).diff, measure)} short</b> of the {qty(required, measure)} required.
              </p>
            )}
            <p className="mt-2 text-sm text-slate-500">
              {style.styleName} / {style.styleId} · {style.product || '—'} · {selected.length} pieces
            </p>
          </Card>
          <Card title="Charges (optional)" className="lg:col-span-2">
            <p className="mb-3 text-sm text-slate-500">You can also fill or change these later on the production page.</p>
            <ChargesEditor value={charges} onChange={setCharges} pieces={toNum(orderQty)} />
          </Card>
        </div>
      )}

      <ActionBar>
        {step > 0 && (
          <Button variant="secondary" size="lg" onClick={() => setStep(step - 1)}>
            Back
          </Button>
        )}
        {step < 3 ? (
          <Button size="lg" onClick={next}>
            Next
          </Button>
        ) : (
          <Button size="lg" onClick={save}>
            Save Production
          </Button>
        )}
      </ActionBar>
    </>
  )
}

/** Required 500 kg · Selected 510 kg · ▲ 10 kg extra */
function RequiredStrip({ required, selected, measure }: { required: number; selected: number; measure: Measure }) {
  if (!(required > 0))
    return <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">Selected <b>{qty(selected, measure)}</b> · no fabric per piece entered, so nothing to compare.</p>
  const c = checkQty(selected, required)
  const ok = c.kind !== 'short'
  return (
    <p
      className={cx(
        'mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm font-medium',
        ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900',
      )}
    >
      <span>
        Required <b>{qty(required, measure)}</b>
      </span>
      <span>·</span>
      <span>
        Selected <b>{qty(selected, measure)}</b>
      </span>
      <span>·</span>
      <b>{c.kind === 'matched' ? '✓ Exactly required' : c.kind === 'extra' ? `▲ ${qty(c.diff, measure)} extra` : `▼ ${qty(c.diff, measure)} short`}</b>
    </p>
  )
}
