import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  BomPerPieceEditor,
  ChargesEditor,
  fromBomDraft,
  fromChargesDraft,
  toBomDraft,
  toChargesDraft,
  type BomDraft,
  type ChargesDraft,
} from '../../components/Controls'
import { SendModal } from '../../components/OwnerModals'
import { TotalsStrip } from '../../components/ProductionParts'
import { BackLink } from '../../components/shared'
import { ActionBar, Badge, Button, Card, Combo, cx, EmptyState, Field, Input, NumInput, PageTitle, Segmented, Select, UnitTag, useRun } from '../../components/ui'
import { nextProductionNo, uid } from '../../data/api'
import { COLOURS, emptyCharges, emptyProcessCharges, GENDERS, MODELS, PRODUCTION_TYPES, productionTypeInfo, PRODUCTS, SLEEVES, STYLE_STATUSES, UNITS } from '../../data/constants'
import {
  autoTake,
  bomPerPiece,
  currentCode,
  estimatePieces,
  fabricSummaries,
  inwardDate,
  inwardFabricOfPiece,
  inwardUnit,
  isStopped,
  pieceAvailable,
  pieceUsed,
  processChargesSummary,
  styleConsumptionForMethod,
  totals,
  withUsed,
} from '../../data/derived'
import { fmtDate, measureName, money, num, qty, round2, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { Inward, ManufacturingMethod, Measure, Piece, PieceType, ProcessChargeConfig, ProductionType, StyleDetails, UnitId } from '../../data/types'

const STEPS = ['Fabric', 'Quantity', 'Style', 'BOM & Charges', 'Job Card']

const pieceKey = (inwardId: string, pieceId: string) => `${inwardId}/${pieceId}`

function StepBar({ step, onGo }: { step: number; onGo: (i: number) => void }) {
  return (
    <ol className="mb-5 grid grid-cols-5 gap-1.5">
      {STEPS.map((s, i) => (
        <li key={s}>
          <button
            type="button"
            disabled={i >= step}
            onClick={() => onGo(i)}
            className="flex min-h-11 w-full flex-col items-start justify-center gap-1 text-left disabled:cursor-default"
          >
            <span className={cx('h-1.5 w-full rounded-full', i <= step ? 'bg-indigo-600' : 'bg-slate-200')} />
            <span className={cx('text-[11px] leading-tight font-semibold sm:text-sm', i === step ? 'text-indigo-700' : i < step ? 'text-slate-700' : 'text-slate-400')}>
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
  const [prodNo, setProdNo] = useState(() => nextProductionNo(db))
  const [productionType, setProductionType] = useState<ProductionType>(() => {
    const sum = fabricSummaries(db)
    if (sum.some((f) => f.measure === 'kg' && f.left > 0)) return 'knitted'
    if (sum.some((f) => f.measure === 'm' && f.left > 0)) return 'woven'
    return 'knitted'
  })
  const [measure, setMeasure] = useState<Measure>(() => productionTypeInfo(productionType).defaultMeasure)
  const [fabricPick, setFabricPick] = useState<string | null>(null)
  const [pieceType, setPieceType] = useState<PieceType>('Lump')
  const [takeTarget, setTakeTarget] = useState('')
  const [takeMap, setTakeMap] = useState<Record<string, string>>({})
  const [styleSearch, setStyleSearch] = useState('')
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
  const [manufacturingMethod, setManufacturingMethod] = useState<ManufacturingMethod>('inHouse')
  const [bom, setBom] = useState<BomDraft[]>([])
  const [charges, setCharges] = useState<ChargesDraft>(() => toChargesDraft(emptyCharges()))
  const [processCharges, setProcessCharges] = useState<ProcessChargeConfig[]>(() => emptyProcessCharges())
  const [units, setUnits] = useState<UnitId[]>(() => productionTypeInfo(productionType).defaultUnits)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [created, setCreated] = useState<{ id: string; no: string; miId: string } | null>(null)
  const [sendOpen, setSendOpen] = useState(false)

  const typeInfo = productionTypeInfo(productionType)

  const selectProductionType = (pt: ProductionType) => {
    if (pt === productionType) return
    const info = productionTypeInfo(pt)
    setProductionType(pt)
    setUnits(info.defaultUnits)
    const stock = fabricSummaries(db)
    const hasCurrent = stock.some((f) => f.measure === measure && f.left > 0)
    const hasPreferred = stock.some((f) => f.measure === info.defaultMeasure && f.left > 0)
    const nextMeasure = pt === 'knitted' ? (hasPreferred ? 'kg' : measure) : hasCurrent ? measure : hasPreferred ? info.defaultMeasure : measure
    if (nextMeasure !== measure) {
      setMeasure(nextMeasure)
      setFabricPick(null)
      setTakeTarget('')
      setTakeMap({})
      if (!fabricTouched && !style.masterId) setStyle((s) => ({ ...s, fabric: '' }))
    }
    setErrors({})
  }

  // Fabrics in stock for the chosen unit (Kgs / Meters)
  const fabrics = useMemo(
    () =>
      fabricSummaries(db)
        .filter((f) => f.measure === measure && f.left > 0)
        .map((f) => ({ ...f, name: f.fabric, qty: f.left })),
    [db, measure],
  )
  const fabric = fabricPick && fabrics.some((f) => f.name.toLowerCase() === fabricPick.toLowerCase())
    ? fabricPick
    : fabrics.length === 1
      ? fabrics[0].name
      : null

  const selectedFabric = fabrics.find((f) => f.name.toLowerCase() === fabric?.toLowerCase()) ?? null

  // Available pieces of the chosen fabric, grouped by inward, oldest inward first then Sl No
  const allGroups = useMemo(() => {
    if (!fabric) return []
    const out: { inward: Inward; pieces: { piece: Piece; avail: number; used: number; rate: number }[] }[] = []
    const sortedInwards = [...db.inwards].sort(
      (a, b) => inwardDate(a).localeCompare(inwardDate(b)) || a.createdAt.localeCompare(b.createdAt),
    )
    for (const inw of sortedInwards) {
      if (inwardUnit(inw) !== measure) continue
      const pcs = [...inw.pieces]
        .sort((a, b) => a.sno - b.sno)
        .filter((pc) => inwardFabricOfPiece(inw, pc).name.trim().toLowerCase() === fabric.toLowerCase() && pieceAvailable(pc) > 0.004)
        .map((piece) => ({
          piece,
          avail: pieceAvailable(piece),
          used: pieceUsed(piece),
          rate: inwardFabricOfPiece(inw, piece).price || piece.rate,
        }))
      if (pcs.length > 0) out.push({ inward: inw, pieces: pcs })
    }
    return out
  }, [db.inwards, measure, fabric])

  const pieceTypeStats = useMemo(() => {
    const lump = { count: 0, qty: 0 }
    const roll = { count: 0, qty: 0 }
    for (const g of allGroups) {
      for (const x of g.pieces) {
        const bucket = x.piece.type === 'Roll' ? roll : lump
        bucket.count += 1
        bucket.qty = round2(bucket.qty + x.avail)
      }
    }
    return { Lump: lump, Roll: roll }
  }, [allGroups])

  const activePieceType: PieceType =
    pieceTypeStats[pieceType].count > 0
      ? pieceType
      : pieceTypeStats.Lump.count > 0
        ? 'Lump'
        : pieceTypeStats.Roll.count > 0
          ? 'Roll'
          : pieceType

  // Only Lumps or only Rolls can be selected in a single production
  const groups = useMemo(
    () =>
      allGroups
        .map((g) => ({ ...g, pieces: g.pieces.filter((x) => x.piece.type === activePieceType) }))
        .filter((g) => g.pieces.length > 0),
    [allGroups, activePieceType],
  )

  // Flat list of pieces in FIFO order for autoTake
  const fifoPieces = useMemo(
    () =>
      groups.flatMap((g) =>
        g.pieces.map((x) => ({
          key: pieceKey(g.inward.id, x.piece.id),
          inward: g.inward,
          piece: x.piece,
          avail: x.avail,
          rate: x.rate,
          id: pieceKey(g.inward.id, x.piece.id),
          qty: x.piece.qty,
          usedQty: x.used,
        })),
      ),
    [groups],
  )

  const selected = useMemo(() => {
    const out: { inward: Inward; piece: Piece; avail: number; rate: number; takeQty: number; key: string }[] = []
    for (const g of groups) {
      for (const x of g.pieces) {
        const key = pieceKey(g.inward.id, x.piece.id)
        const takeQty = round2(toNum(takeMap[key] ?? ''))
        if (takeQty > 0) out.push({ inward: g.inward, piece: x.piece, avail: x.avail, rate: x.rate, takeQty, key })
      }
    }
    return out
  }, [groups, takeMap])

  const t = totals(selected.map((s) => ({ qty: s.takeQty, rate: s.rate })))
  const u = measure === 'kg' ? 'kg' : 'm'
  const bomPc = bomPerPiece(fromBomDraft(bom))
  const pickedStyle = db.styles.find((x) => x.id === style.masterId)
  const estConsumption = styleConsumptionForMethod(pickedStyle, manufacturingMethod)
  const estPieces = estimatePieces(t.qty, estConsumption)
  const chargesPc = processChargesSummary({ charges: fromChargesDraft(charges), processCharges, measure }, estPieces, t.qty).perPiece

  const applyTakeTarget = (raw: string) => {
    setTakeTarget(raw)
    setErrors((e) => ({ ...e, pieces: '' }))
    const want = toNum(raw)
    if (!(want > 0)) {
      setTakeMap({})
      return
    }
    const picks = autoTake(fifoPieces, want)
    const next: Record<string, string> = {}
    for (const pk of picks) next[pk.pieceId] = String(pk.qty)
    setTakeMap(next)
  }

  const updateMapAndTarget = (nextMap: Record<string, string>) => {
    setTakeMap(nextMap)
    setErrors((e) => ({ ...e, pieces: '' }))
    const sum = round2(Object.values(nextMap).reduce((s, v) => s + toNum(v), 0))
    setTakeTarget(sum > 0 ? String(sum) : '')
  }

  const setPieceTake = (key: string, val: string, avail: number) => {
    const n = toNum(val)
    const clamped = n > avail ? String(avail) : val
    const nextMap = { ...takeMap, [key]: clamped }
    if (!clamped || toNum(clamped) <= 0) delete nextMap[key]
    updateMapAndTarget(nextMap)
  }

  const togglePiece = (key: string, avail: number) => {
    const nextMap = { ...takeMap }
    if (toNum(nextMap[key] ?? '') > 0) delete nextMap[key]
    else nextMap[key] = String(avail)
    updateMapAndTarget(nextMap)
  }

  // Step 2: Style lists (styles of chosen fabric first, plus search)
  const masterList = useMemo(() => {
    const q = styleSearch.trim().toLowerCase()
    const fabLow = fabric?.trim().toLowerCase() ?? ''
    return [...db.styles]
      .filter((s) => {
        if (!q) return true
        return [s.styleName, s.styleNo, s.styleNoRevised, s.product, s.fabric, s.pattern, s.status].some((v) => v.toLowerCase().includes(q))
      })
      .sort((a, b) => {
        const aMatch = fabLow && a.fabric.trim().toLowerCase() === fabLow ? 0 : 1
        const bMatch = fabLow && b.fabric.trim().toLowerCase() === fabLow ? 0 : 1
        return aMatch - bMatch || Number(isStopped(a.status)) - Number(isStopped(b.status)) || currentCode(a).localeCompare(currentCode(b), undefined, { numeric: true })
      })
  }, [db.styles, fabric, styleSearch])

  const matchingFabricStyles = useMemo(
    () => (fabric ? masterList.filter((s) => s.fabric.trim().toLowerCase() === fabric.trim().toLowerCase()) : []),
    [masterList, fabric],
  )
  const otherStyles = useMemo(
    () => (fabric ? masterList.filter((s) => s.fabric.trim().toLowerCase() !== fabric.trim().toLowerCase()) : masterList),
    [masterList, fabric],
  )

  const picked = db.styles.find((x) => x.id === style.masterId)

  const pickMasterStyle = (stId: string) => {
    const st = db.styles.find((x) => x.id === stId)
    if (!st) {
      setStyle((s) => ({ ...s, masterId: undefined }))
      return
    }
    const method = st.defaultMethod ?? manufacturingMethod
    setManufacturingMethod(method)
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
      colour: st.colour || s.colour,
      gsm: st.gsm || s.gsm,
      width: st.width || s.width,
    }))
    if (st.applicableUnits?.length) setUnits(st.applicableUnits)
    // Copy BOM & Charges from the style for this production only
    setBom(toBomDraft(st.bom ?? []).map((b) => ({ ...b, id: uid() })))
    setCharges(toChargesDraft(st.charges ?? emptyCharges()))
    setProcessCharges(st.processCharges?.length ? structuredClone(st.processCharges) : emptyProcessCharges(st.charges))
    setErrors({})
  }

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
    fabric: withUsed([], [...db.inwards.flatMap((i) => (i.fabrics ?? []).map((x) => x.name)), ...used.map((x) => x.fabric)]),
    colour: withUsed(COLOURS, used.map((x) => x.colour)),
    gsm: withUsed([], used.map((x) => x.gsm)),
    width: withUsed([], used.map((x) => x.width)),
    pattern: withUsed([], [...db.styles.map((x) => x.pattern), ...used.map((x) => x.pattern)]),
  }

  const setS = (k: keyof StyleDetails, v: string) => {
    setStyle((s) => ({ ...s, [k]: v, ...(k === 'styleId' || k === 'styleName' ? { masterId: undefined } : {}) }))
    setErrors((e) => ({ ...e, [k]: '' }))
  }

  const next = () => {
    if (step === 0) {
      if (!fabric) return setErrors({ fabric: 'Choose a fabric' })
    }
    if (step === 1) {
      if (selected.length === 0) return setErrors({ pieces: 'Enter a quantity to take or select at least one piece' })
      if (new Set(selected.map((s) => s.piece.type)).size > 1) {
        return setErrors({ pieces: 'Select either Lumps or Rolls in a single production, not both' })
      }
      const over = selected.find((s) => s.takeQty > s.avail + 0.004)
      if (over) return setErrors({ pieces: `Can’t take more than ${qty(over.avail, measure)} from piece #${over.piece.sno}` })
      if (!fabricTouched && !style.fabric.trim()) setStyle((s) => ({ ...s, fabric: fabric ?? '' }))
    }
    if (step === 2) {
      const e: Record<string, string> = {}
      if (!style.styleName.trim()) e.styleName = 'Enter the style name'
      if (Object.keys(e).length) return setErrors(e)
    }
    if (step === 3 && bom.some((b) => !b.item.trim() && toNum(b.rate) > 0)) {
      return setErrors({ bom: 'Every BOM row needs an item name' })
    }
    if (step === 3) {
      const badCharge = processCharges.find(
        (pc) => pc.enabled && pc.rate > 0 && ((pc.basis === 'per_kg' && measure !== 'kg') || (pc.basis === 'per_m' && measure !== 'm')),
      )
      if (badCharge) {
        return setErrors({ charges: `Cannot mix ${badCharge.basis === 'per_kg' ? 'Per KG' : 'Per Meter'} charge with a ${measureName(measure)} production.` })
      }
    }
    setErrors({})
    setStep(step + 1)
    window.scrollTo({ top: 0 })
  }

  const save = () => {
    let made: { id: string; no: string; miId: string } | null = null
    const ok = run(() => {
      const p = createProduction({
        no: prodNo.trim() || undefined,
        productionType,
        manufacturingMethod,
        colour: style.colour?.trim(),
        measure,
        takes: selected.map((s) => ({ inwardId: s.inward.id, pieceId: s.piece.id, qty: s.takeQty })),
        style: { ...style, styleName: style.styleName.trim(), styleId: style.styleId.trim() },
        bom: fromBomDraft(bom),
        charges: fromChargesDraft(charges),
        processCharges,
        units,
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
          <p className="mt-2 text-sm text-slate-500">The taken fabric has been deducted from Fabric Master (Stock).</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button size="lg" onClick={() => setSendOpen(true)}>
              Send to a unit
            </Button>
            <Link to={`/production/${created.id}`}>
              <Button size="lg" variant="secondary" full>
                Open production
              </Button>
            </Link>
          </div>
        </div>
        <SendModal productionId={sendOpen ? created.id : null} onClose={() => setSendOpen(false)} onSent={() => navigate(`/production/${created.id}`)} />
      </>
    )

  return (
    <>
      <BackLink to="/production" label="Production" />
      <PageTitle title="New Production" sub={`${prodNo.trim() || nextProductionNo(db)} · step ${step + 1} of ${STEPS.length}`} />
      <StepBar
        step={step}
        onGo={(i) => {
          setErrors({})
          setStep(i)
        }}
      />

      {/* ---------- 1 Fabric ---------- */}
      {step === 0 && (
        <Card title="Choose production type & fabric">
          <div className="mb-4">
            <p className="mb-2 text-sm font-medium text-slate-700">Production Type</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Production Type">
              {PRODUCTION_TYPES.map((pt) => {
                const on = productionType === pt.id
                return (
                  <button
                    key={pt.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => selectProductionType(pt.id)}
                    className={cx(
                      'block min-h-14 rounded-lg border px-3 py-2.5 text-left transition',
                      on ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200' : 'border-slate-200 hover:border-indigo-300',
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{pt.label}</span>
                      <Badge tone={pt.id === 'woven' ? 'amber' : 'indigo'}>{pt.measureLabel}</Badge>
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">{pt.subtitle}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Production ID">
              <Input value={prodNo} onChange={(e) => setProdNo(e.target.value)} placeholder={nextProductionNo(db)} />
            </Field>
            <Field label="Unit">
              <Segmented
                value={measure}
                onChange={(m) => {
                  if (m === measure) return
                  setMeasure(m)
                  setFabricPick(null)
                  setTakeTarget('')
                  setTakeMap({})
                  setErrors({})
                  if (!fabricTouched && !style.masterId) setStyle((s) => ({ ...s, fabric: '' }))
                }}
                options={[
                  { value: 'kg', label: 'Kgs' },
                  { value: 'm', label: 'Meters' },
                ]}
              />
            </Field>
          </div>

          {fabrics.length > 0 ? (
            <div>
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
                        setErrors({})
                        if (on) return
                        setFabricPick(f.name)
                        setTakeTarget('')
                        setTakeMap({})
                        if (!fabricTouched && !style.masterId) setStyle((s) => ({ ...s, fabric: '' }))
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
          ) : (
            <EmptyState title={`No ${measureName(measure)} pieces in stock`} text="Add an inward first." />
          )}
          {errors.fabric && <p className="mt-3 text-sm text-red-600">{errors.fabric}</p>}
        </Card>
      )}

      {/* ---------- 2 Quantity ---------- */}
      {step === 1 && (
        <div className="grid gap-4 lg:grid-cols-[1fr_24rem] lg:items-start">
          <Card
            title={`Choose quantity${fabric ? ` · ${fabric}` : ''}`}
            action={selectedFabric && <Badge tone="green">{qty(selectedFabric.qty, measure)} left</Badge>}
          >
            <div className="mb-4">
              <p className="mb-1.5 text-sm font-medium text-slate-700">Select Lumps or Rolls</p>
              <div className="inline-flex w-full rounded-lg border border-slate-300 bg-slate-50 p-1 sm:w-auto" role="radiogroup" aria-label="Select Lumps or Rolls">
                {(['Lump', 'Roll'] as const).map((pt) => {
                  const st = pieceTypeStats[pt]
                  const on = activePieceType === pt
                  const empty = st.count === 0
                  return (
                    <button
                      key={pt}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={empty}
                      onClick={() => {
                        if (on || empty) return
                        setPieceType(pt)
                        setTakeTarget('')
                        setTakeMap({})
                        setErrors((e) => ({ ...e, pieces: '' }))
                      }}
                      className={cx(
                        'min-h-10 flex-1 rounded-md px-3.5 text-sm font-semibold whitespace-nowrap transition sm:flex-initial',
                        on ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-white',
                        empty && 'cursor-not-allowed opacity-40 hover:bg-transparent',
                      )}
                    >
                      {pt === 'Lump' ? 'Lumps' : 'Rolls'} ({st.count} · {qty(st.qty, measure)})
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="mb-4 flex flex-wrap items-end gap-4">
              <Field label={`Quantity to take (${u})`} className="min-w-44 flex-1 sm:max-w-xs">
                <NumInput value={takeTarget} onValue={applyTakeTarget} placeholder="e.g. 250" />
              </Field>
              {selectedFabric && (
                <p className="pb-2 text-xs text-slate-500">
                  Oldest inward first · {pieceTypeStats[activePieceType].count} {activePieceType.toLowerCase()}
                  {pieceTypeStats[activePieceType].count === 1 ? '' : 's'} across {groups.length} inward
                  {groups.length === 1 ? '' : 's'}
                </p>
              )}
            </div>

            {groups.length === 0 ? (
              <EmptyState title="No pieces available" text="Go back and choose another fabric." />
            ) : (
              <div className="space-y-4">
                {groups.map(({ inward, pieces }) => {
                  const allTaken = pieces.every((x) => toNum(takeMap[pieceKey(inward.id, x.piece.id)] ?? '') > 0)
                  return (
                    <div key={inward.id} className="rounded-lg border border-slate-200">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                        <div className="min-w-0 text-sm">
                          <span className="font-semibold text-slate-900">{inward.supplier}</span>
                          <span className="text-slate-500"> · {inward.no}</span>
                          <span className="block text-xs text-slate-500">GRD {fmtDate(inwardDate(inward))}</span>
                        </div>
                        <button
                          type="button"
                          className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                          onClick={() => {
                            const nextMap = { ...takeMap }
                            for (const x of pieces) {
                              const k = pieceKey(inward.id, x.piece.id)
                              if (allTaken) delete nextMap[k]
                              else nextMap[k] = String(x.avail)
                            }
                            updateMapAndTarget(nextMap)
                          }}
                        >
                          {allTaken ? 'Untick all' : 'Tick all'}
                        </button>
                      </div>
                      <ul className="divide-y divide-slate-100">
                        {pieces.map((x) => {
                          const k = pieceKey(inward.id, x.piece.id)
                          const val = takeMap[k] ?? ''
                          const active = toNum(val) > 0
                          return (
                            <li key={x.piece.id} className={cx('flex flex-wrap items-center gap-2 px-3 py-2', active && 'bg-indigo-50/60')}>
                              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                                <input type="checkbox" className="size-5 shrink-0" checked={active} onChange={() => togglePiece(k, x.avail)} />
                                <span className="w-5 text-xs text-slate-400">{x.piece.sno}</span>
                                <span className="w-11 text-sm">{x.piece.type}</span>
                                <div className="min-w-0 flex-1">
                                  <span className="text-sm font-semibold text-slate-900">{qty(x.avail, measure)}</span>
                                  {x.used > 0.004 && <span className="ml-1.5 text-xs text-amber-700">(of {qty(x.piece.qty, measure)})</span>}
                                  <span className="ml-2 text-xs text-slate-500">@ {money(x.rate)}</span>
                                  {x.piece.remarks && <span className="block text-xs text-slate-500">{x.piece.remarks}</span>}
                                </div>
                              </label>
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-medium text-slate-500">Take</span>
                                <NumInput
                                  aria-label={`Take qty from piece ${x.piece.sno}`}
                                  value={val}
                                  placeholder="0"
                                  onValue={(v) => setPieceTake(k, v, x.avail)}
                                  className="!min-h-9 !w-20 bg-white px-2 text-right text-sm font-semibold"
                                />
                                <span className="text-xs text-slate-500">{u}</span>
                              </div>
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
              <p className="text-sm text-slate-500">Enter a quantity to take above, or adjust individual pieces.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {selected.map(({ inward, piece, takeQty, rate, key }) => (
                  <li key={key} className="flex items-center gap-2 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">
                        {inward.supplier} · {piece.type} #{piece.sno}
                      </div>
                      <div className="text-slate-500">
                        <b>{num(takeQty)}</b>
                        {takeQty < piece.qty ? ` of ${num(piece.qty)}` : ''} {u} × {money(rate)} ={' '}
                        <span className="font-semibold text-slate-800">{money(round2(takeQty * rate))}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove"
                      onClick={() => setPieceTake(key, '', piece.qty)}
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

      {/* ---------- 3 Style ---------- */}
      {step === 2 && (
        <div className="space-y-4">
          <Card title="Pick style from Product Master">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Search styles">
                <Input
                  value={styleSearch}
                  onChange={(e) => setStyleSearch(e.target.value)}
                  placeholder="Search style no, pattern, fabric…"
                />
              </Field>
              <Field label={`Style (${fabric ? `${fabric} shown first` : 'all fabrics'})`}>
                <Select value={style.masterId ?? ''} onChange={(e) => pickMasterStyle(e.target.value)}>
                  <option value="">— Choose a style (or type below) —</option>
                  {matchingFabricStyles.length > 0 && (
                    <optgroup label={`${fabric} styles (${matchingFabricStyles.length})`}>
                      {matchingFabricStyles.map((st) => (
                        <option key={st.id} value={st.id}>
                          {currentCode(st)} · {st.product} · {st.sleeves} · {st.pattern}
                          {isStopped(st.status) ? ` (${st.status})` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherStyles.length > 0 && (
                    <optgroup label={matchingFabricStyles.length > 0 ? 'Other styles' : 'All styles'}>
                      {otherStyles.map((st) => (
                        <option key={st.id} value={st.id}>
                          {currentCode(st)} · {st.fabric} · {st.product} · {st.pattern}
                          {isStopped(st.status) ? ` (${st.status})` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </Select>
              </Field>
            </div>

            {matchingFabricStyles.length > 0 && (
              <div className="mt-3">
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {fabric} styles (tap to pick &amp; fill BOM + charges)
                </p>
                <div className="flex flex-wrap gap-2">
                  {matchingFabricStyles.slice(0, 8).map((st) => {
                    const active = style.masterId === st.id
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => pickMasterStyle(st.id)}
                        className={cx(
                          'rounded-lg border px-3 py-1.5 text-left text-xs font-semibold transition',
                          active ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300',
                        )}
                      >
                        {currentCode(st)}
                        <span className={cx('ml-1 font-normal', active ? 'text-indigo-100' : 'text-slate-500')}>· {st.pattern || st.product}</span>
                        {isStopped(st.status) && <span className="ml-1 opacity-75">({st.status})</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {picked && isStopped(picked.status) && (
              <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                ⚠ {currentCode(picked)} is marked <b>{picked.status}</b> in the Product Master. Check before making it again.
              </p>
            )}
            {picked && picked.fabric && fabric && picked.fabric.trim().toLowerCase() !== fabric.trim().toLowerCase() && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                ⚠ Product Master says fabric <b>{picked.fabric}</b>, but you chose <b>{fabric}</b> pieces.
              </p>
            )}
          </Card>

          <Card title="Style details">
            <p className="mb-4 text-sm text-slate-500">Filled from Product Master when picked — type or change anything for this production.</p>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <Field label="Manufacturing Method">
                <Segmented
                  value={manufacturingMethod}
                  onChange={setManufacturingMethod}
                  options={[
                    { value: 'inHouse', label: 'In-house' },
                    { value: 'outside', label: 'Outside Job Work' },
                  ]}
                />
              </Field>
              <div className="text-sm text-slate-700">
                {estPieces > 0 ? (
                  <span>
                    Estimated output: <b className="text-indigo-700">~{num(estPieces)} pcs</b>{' '}
                    <span className="text-xs text-slate-500">
                      ({qty(t.qty, measure)} ÷ {num(estConsumption)} {u}/pc · actual qty set by Cutting)
                    </span>
                  </span>
                ) : (
                  <span className="text-xs text-slate-500">Actual garment qty will be established by Cutting Master.</span>
                )}
              </div>
            </div>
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
                  ['colour', 'Colour', 'e.g. Navy'],
                  ['gsm', 'GSM', 'e.g. 180'],
                  ['width', 'Width', 'e.g. 58"'],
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
        </div>
      )}

      {/* ---------- 4 BOM & Charges ---------- */}
      {step === 3 && (
        <div className="space-y-4">
          <Card title="Bill of Materials (per piece)" action={<Badge tone="indigo">For this production only</Badge>}>
            <p className="mb-3 text-sm text-slate-500">Copied from the style. Changes here do not change the style in Product Master.</p>
            <BomPerPieceEditor
              value={bom}
              pieces={estPieces}
              onChange={(rows) => {
                setBom(rows)
                setErrors((e) => ({ ...e, bom: '' }))
              }}
              newId={uid}
            />
            {errors.bom && <p className="mt-2 text-sm text-red-600">{errors.bom}</p>}
          </Card>

          <Card title="Process charges" action={<span className="text-xs text-slate-500">Optional · editable until closed</span>}>
            <ChargesEditor
              value={charges}
              onChange={setCharges}
              processCharges={processCharges}
              onProcessChange={(v) => {
                setProcessCharges(v)
                setErrors((e) => ({ ...e, charges: '' }))
              }}
              measure={measure}
              fabricQty={t.qty}
              pieces={estPieces}
            />
            {errors.charges && <p className="mt-2 text-sm text-red-600">{errors.charges}</p>}
          </Card>
        </div>
      )}

      {/* ---------- 5 Job Card ---------- */}
      {step === 4 && (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <Card
            title={`Job Card · ${prodNo.trim() || nextProductionNo(db)} · MI${db.nextIssue}`}
            action={<Badge tone={productionType === 'woven' ? 'amber' : 'indigo'}>{typeInfo.label}</Badge>}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-600">
                Default stages for <b>{typeInfo.label}</b> are pre-selected — tick or untick any unit needed:
              </p>
              {units.join(',') !== typeInfo.defaultUnits.join(',') && (
                <button
                  type="button"
                  onClick={() => setUnits(typeInfo.defaultUnits)}
                  className="text-xs font-semibold text-indigo-700 hover:underline"
                >
                  Reset defaults
                </button>
              )}
            </div>
            <div className="space-y-2">
              {UNITS.map((x) => {
                const fixed = x.id === 'dispatch'
                const on = fixed || units.includes(x.id)
                const isDefault = typeInfo.defaultUnits.includes(x.id)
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
                    {fixed ? (
                      <span className="ml-auto text-xs text-slate-500">Always · last</span>
                    ) : (
                      isDefault && <span className="ml-auto text-xs font-medium text-indigo-700">Default</span>
                    )}
                  </label>
                )
              })}
            </div>
          </Card>

          <Card title="Summary">
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">Production type</dt>
                <dd className="font-semibold">{typeInfo.label}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">Fabric taken</dt>
                <dd className="font-semibold">{qty(t.qty, measure)}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">Average rate</dt>
                <dd className="font-semibold">
                  {money(t.avg)}/{u}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">Fabric cost</dt>
                <dd className="font-bold text-indigo-700">{money(t.cost)}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">BOM per piece</dt>
                <dd className="font-semibold">{money(bomPc)}/pc</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">Charges per piece</dt>
                <dd className="font-semibold">{money(chargesPc)}/pc</dd>
              </div>
            </dl>
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-700">
              Pieces will come from Cutting (Production QTY).
            </p>
            <p className="mt-2 text-sm text-slate-500">
              {style.styleName} / {style.styleId} · {style.product || '—'} · {selected.length} piece{selected.length === 1 ? '' : 's'}
            </p>
          </Card>
        </div>
      )}

      <ActionBar>
        {step > 0 && (
          <Button
            variant="secondary"
            size="lg"
            onClick={() => {
              setErrors({})
              setStep(step - 1)
            }}
          >
            Back
          </Button>
        )}
        {step < STEPS.length - 1 ? (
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
