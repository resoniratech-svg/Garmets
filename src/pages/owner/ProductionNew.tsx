import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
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
import { LayMarkingGrid } from '../../components/LayMarkingGrid'
import { TotalsStrip } from '../../components/ProductionParts'
import { BackLink, FabricSwatch } from '../../components/shared'
import { ActionBar, Badge, Button, Card, Combo, cx, EmptyState, Field, Input, NumInput, PageTitle, Segmented, Select, UnitTag, useRun } from '../../components/ui'
import { nextProductionNo, uid } from '../../data/api'
import { allUnits, COLOURS, emptyCharges, emptyProcessCharges, EXTRA_STYLE_FIELD_SUGGESTIONS, GENDERS, MODELS, PRODUCTION_TYPES, productionTypeInfo, PRODUCTS, SLEEVES, STYLE_STATUSES, unitChargeKey } from '../../data/constants'
import {
  autoTake,
  bomPerPiece,
  currentCode,
  estimatePieces,
  fabricSummaries,
  inwardDate,
  inwardFabricOfPiece,
  isStopped,
  jobWorkerNames,
  pieceAvailable,
  pieceCode,
  pieceColour,
  pieceUnit,
  pieceUsed,
  processChargesSummary,
  resolveVendorRate,
  round3,
  styleConsumptionForMethod,
  totals,
  withUsed,
} from '../../data/derived'
import { fmtDate, measureName, money, num, num3, qty, round2, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { CustomField, Inward, LayMarkingGridItem, ManufacturingMethod, Measure, Piece, PieceType, ProcessChargeConfig, ProductionType, StyleDetails, UnitId } from '../../data/types'

interface DraftCuttingEntry {
  id: string
  name: string
  productionType: ProductionType
  measure: Measure
  fabricPick: string | null
  pieceType: PieceType
  colourFilter: string
  takeTarget: string
  takeMap: Record<string, string>
  styleSearch: string
  style: StyleDetails
  fabricTouched: boolean
  manufacturingMethod: ManufacturingMethod
  bom: BomDraft[]
  charges: ChargesDraft
  processCharges: ProcessChargeConfig[]
  layMarkingGrid: LayMarkingGridItem[]
  colourLayAvgs: Record<string, string>
  assignedMaster: string
  ownerInstructions: string
}

const emptyDraftStyle = (): StyleDetails => ({
  styleName: '',
  styleId: '',
  product: '',
  gender: '',
  model: '',
  boxMode: '',
  status: '',
  sleeves: '',
  fabric: '',
  hiddenFields: [],
  customFields: [],
})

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
  const { db, createProduction, saveVendorRate } = useData()
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const run = useRun()

  const returnFromId = search.get('returnFrom') ?? ''
  const leftoverKeysParam = search.get('leftoverKeys') ?? ''
  const returnedPrefill = useMemo(() => {
    const picked: { inward: Inward; piece: Piece; fabric: string; measure: Measure; avail: number }[] = []
    if (leftoverKeysParam) {
      const wanted = new Set(leftoverKeysParam.split(',').map((s) => s.trim()).filter(Boolean))
      for (const inw of db.inwards) {
        for (const pc of inw.pieces) {
          const k = pieceKey(inw.id, pc.id)
          if (!wanted.has(k)) continue
          const avail = pieceAvailable(pc)
          if (avail > 0.004) {
            picked.push({
              inward: inw,
              piece: pc,
              fabric: inwardFabricOfPiece(inw, pc).name.trim() || inw.fabric || '',
              measure: pieceUnit(inw, pc),
              avail,
            })
          }
        }
      }
    }
    if (returnFromId) {
      const inw = db.inwards.find(
        (i) =>
          i.kind === 'balanceReturn' &&
          i.productionId === returnFromId &&
          i.pieces.some((pc) => pieceAvailable(pc) > 0.004),
      )
      if (inw) {
        for (const pc of inw.pieces) {
          const avail = pieceAvailable(pc)
          if (avail > 0.004 && !picked.some((x) => x.inward.id === inw.id && x.piece.id === pc.id)) {
            picked.push({
              inward: inw,
              piece: pc,
              fabric: inwardFabricOfPiece(inw, pc).name.trim() || inw.fabric || '',
              measure: pieceUnit(inw, pc),
              avail,
            })
          }
        }
      }
    }
    if (picked.length === 0) return null
    const first = picked[0]
    const sameFab = picked.filter(
      (x) => x.measure === first.measure && x.fabric.toLowerCase() === first.fabric.toLowerCase(),
    )
    const totalAvail = round3(sameFab.reduce((s, x) => s + x.avail, 0))
    return {
      items: sameFab,
      inward: first.inward,
      piece: first.piece,
      fabric: first.fabric,
      measure: first.measure,
      avail: totalAvail,
    }
  }, [db.inwards, returnFromId, leftoverKeysParam])

  const [step, setStep] = useState(() => (returnedPrefill ? 2 : 0))
  const [prodNo, setProdNo] = useState(() => nextProductionNo(db))
  const defaultProdType: ProductionType = (() => {
    if (returnedPrefill) return returnedPrefill.measure === 'm' ? 'woven' : 'knitted'
    const sum = fabricSummaries(db)
    if (sum.some((f) => f.measure === 'kg' && f.left > 0)) return 'knitted'
    if (sum.some((f) => f.measure === 'm' && f.left > 0)) return 'woven'
    return 'knitted'
  })()

  const makeBlankDraft = (idx: number, useReturned = false): DraftCuttingEntry => {
    const pt = useReturned && returnedPrefill ? (returnedPrefill.measure === 'm' ? 'woven' : 'knitted') : defaultProdType
    const m = useReturned && returnedPrefill ? returnedPrefill.measure : productionTypeInfo(pt).defaultMeasure
    return {
      id: uid(),
      name: `Cut #${idx}`,
      productionType: pt,
      measure: m,
      fabricPick: useReturned && returnedPrefill ? returnedPrefill.fabric : null,
      pieceType: useReturned && returnedPrefill ? returnedPrefill.piece.type : 'Lump',
      colourFilter: 'All',
      takeTarget: useReturned && returnedPrefill ? String(returnedPrefill.avail) : '',
      takeMap:
        useReturned && returnedPrefill
          ? Object.fromEntries(returnedPrefill.items.map((x) => [pieceKey(x.inward.id, x.piece.id), String(x.avail)]))
          : {},
      styleSearch: '',
      style: emptyDraftStyle(),
      fabricTouched: false,
      manufacturingMethod: 'inHouse',
      bom: [],
      charges: toChargesDraft(emptyCharges()),
      processCharges: emptyProcessCharges(),
      layMarkingGrid: [],
      colourLayAvgs: {},
      assignedMaster: '',
      ownerInstructions: '',
    }
  }

  const [drafts, setDrafts] = useState<DraftCuttingEntry[]>(() => [makeBlankDraft(1, true)])
  const [activeCutIdx, setActiveCutIdx] = useState(0)
  const active = drafts[activeCutIdx] ?? drafts[0]

  const patchActive = (updater: Partial<DraftCuttingEntry> | ((cur: DraftCuttingEntry) => DraftCuttingEntry)) => {
    setDrafts((list) =>
      list.map((d, i) => (i === activeCutIdx ? (typeof updater === 'function' ? updater(d) : { ...d, ...updater }) : d)),
    )
  }

  const {
    productionType,
    measure,
    fabricPick,
    pieceType,
    colourFilter,
    takeTarget,
    takeMap,
    styleSearch,
    style,
    fabricTouched,
    manufacturingMethod,
    bom,
    charges,
    processCharges,
  } = active

  const setMeasure = (v: Measure) => patchActive({ measure: v })
  const setFabricPick = (v: string | null) => patchActive({ fabricPick: v })
  const setPieceType = (v: PieceType) => patchActive({ pieceType: v })
  const setColourFilter = (v: string) => patchActive({ colourFilter: v })
  const setTakeTarget = (v: string) => patchActive({ takeTarget: v })
  const setTakeMap = (v: Record<string, string>) => patchActive({ takeMap: v })
  const setStyleSearch = (v: string) => patchActive({ styleSearch: v })
  const setStyle = (v: StyleDetails | ((s: StyleDetails) => StyleDetails)) =>
    patchActive((cur) => ({ ...cur, style: typeof v === 'function' ? v(cur.style) : v }))
  const setFabricTouched = (v: boolean) => patchActive({ fabricTouched: v })
  const setManufacturingMethod = (v: ManufacturingMethod) => patchActive({ manufacturingMethod: v })
  const setBom = (v: BomDraft[]) => patchActive({ bom: v })
  const setCharges = (v: ChargesDraft) => patchActive({ charges: v })
  const setProcessCharges = (v: ProcessChargeConfig[]) => patchActive({ processCharges: v })

  const [units, setUnits] = useState<UnitId[]>(() => productionTypeInfo(defaultProdType).defaultUnits)
  const [jobCardPerson, setJobCardPerson] = useState<'own' | string>('own')
  const [addingWorker, setAddingWorker] = useState(false)
  const [newWorkerName, setNewWorkerName] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [expandedInwards, setExpandedInwards] = useState<Record<string, boolean>>(() =>
    returnedPrefill ? Object.fromEntries(returnedPrefill.items.map((x) => [x.inward.id, true])) : {},
  )
  const toggleInward = (inwardId: string) => setExpandedInwards((cur) => ({ ...cur, [inwardId]: !cur[inwardId] }))
  const [created, setCreated] = useState<{ id: string; no: string; miId: string } | null>(null)
  const [sendOpen, setSendOpen] = useState(false)

  const addCuttingDraft = () => {
    const nextIdx = drafts.length
    setDrafts((list) => [...list, makeBlankDraft(nextIdx + 1, false)])
    setActiveCutIdx(nextIdx)
    setErrors({})
    setStep(0)
    window.scrollTo({ top: 0 })
  }

  const removeCuttingDraft = (idx: number) => {
    if (drafts.length <= 1) return
    setDrafts((list) => list.filter((_, i) => i !== idx))
    setActiveCutIdx((cur) => (cur >= idx ? Math.max(0, cur - 1) : cur))
    setErrors({})
  }

  // Quantities already allocated to OTHER cutting entries in this same draft production
  const allocatedElsewhere = useMemo(() => {
    const map = new Map<string, number>()
    drafts.forEach((d, idx) => {
      if (idx === activeCutIdx) return
      for (const [k, raw] of Object.entries(d.takeMap)) {
        const q = toNum(raw)
        if (q > 0) map.set(k, round2((map.get(k) ?? 0) + q))
      }
    })
    return map
  }, [drafts, activeCutIdx])

  const typeInfo = productionTypeInfo(productionType)

  const selectProductionType = (pt: ProductionType) => {
    if (pt === productionType) return
    const info = productionTypeInfo(pt)
    if (drafts.length === 1) setUnits(info.defaultUnits)
    const stock = fabricSummaries(db)
    const hasCurrent = stock.some((f) => f.measure === measure && f.left > 0)
    const hasPreferred = stock.some((f) => f.measure === info.defaultMeasure && f.left > 0)
    const nextMeasure = pt === 'knitted' ? (hasPreferred ? 'kg' : measure) : hasCurrent ? measure : hasPreferred ? info.defaultMeasure : measure
    patchActive((cur) => ({
      ...cur,
      productionType: pt,
      ...(nextMeasure !== measure
        ? {
            measure: nextMeasure,
            fabricPick: null,
            takeTarget: '',
            takeMap: {},
            style: !cur.fabricTouched && !cur.style.masterId ? { ...cur.style, fabric: '' } : cur.style,
          }
        : {}),
    }))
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

  // Available pieces of the chosen fabric, grouped by inward, oldest inward first then Sl No (subtracting quantities already allocated in other draft cuttings)
  const allGroups = useMemo(() => {
    if (!fabric) return []
    const out: { inward: Inward; pieces: { piece: Piece; avail: number; otherAllocated: number; used: number; rate: number }[] }[] = []
    const sortedInwards = [...db.inwards].sort(
      (a, b) => inwardDate(a).localeCompare(inwardDate(b)) || a.createdAt.localeCompare(b.createdAt),
    )
    for (const inw of sortedInwards) {
      const pcs = [...inw.pieces]
        .sort((a, b) => a.sno - b.sno)
        .map((piece) => {
          const otherAllocated = allocatedElsewhere.get(pieceKey(inw.id, piece.id)) ?? 0
          const avail = round2(Math.max(0, pieceAvailable(piece) - otherAllocated))
          return {
            piece,
            avail,
            otherAllocated,
            used: pieceUsed(piece),
            rate: inwardFabricOfPiece(inw, piece).price || piece.rate,
          }
        })
        .filter(
          (x) =>
            pieceUnit(inw, x.piece) === measure &&
            inwardFabricOfPiece(inw, x.piece).name.trim().toLowerCase() === fabric.toLowerCase() &&
            x.avail > 0.004,
        )
      if (pcs.length > 0) out.push({ inward: inw, pieces: pcs })
    }
    return out
  }, [db.inwards, measure, fabric, allocatedElsewhere])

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

  const colourOptions = useMemo(() => {
    const counts = new Map<string, { count: number; qty: number }>()
    for (const g of allGroups) {
      for (const x of g.pieces) {
        if (x.piece.type !== activePieceType) continue
        const c = pieceColour(g.inward, x.piece)
        if (!c) continue
        const cur = counts.get(c) ?? { count: 0, qty: 0 }
        cur.count += 1
        cur.qty = round2(cur.qty + x.avail)
        counts.set(c, cur)
      }
    }
    return [...counts.entries()].map(([colour, st]) => ({ colour, ...st }))
  }, [allGroups, activePieceType])

  // Only Lumps or only Rolls can be selected in a single production (and optional colour filter)
  const groups = useMemo(
    () =>
      allGroups
        .map((g) => ({
          ...g,
          pieces: g.pieces.filter(
            (x) =>
              x.piece.type === activePieceType &&
              (colourFilter === 'All' || pieceColour(g.inward, x.piece).toLowerCase() === colourFilter.toLowerCase()),
          ),
        }))
        .filter((g) => g.pieces.length > 0),
    [allGroups, activePieceType, colourFilter],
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
      hiddenFields: st.hiddenFields ?? [],
      customFields: (st.customFields ?? []).map((cf) => ({ ...cf, id: uid() })),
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

  const prodStyleFields: [Exclude<keyof StyleDetails, 'masterId' | 'hiddenFields' | 'customFields'>, string, string][] = [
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
  ]
  const hiddenProdFields = style.hiddenFields ?? []
  const customProdFields = style.customFields ?? []

  const hideProdField = (k: Exclude<keyof StyleDetails, 'masterId' | 'hiddenFields' | 'customFields'>) => {
    setStyle((s) => ({
      ...s,
      [k]: '',
      hiddenFields: (s.hiddenFields ?? []).includes(k) ? s.hiddenFields : [...(s.hiddenFields ?? []), k],
    }))
  }
  const restoreProdField = (k: string) => {
    setStyle((s) => ({ ...s, hiddenFields: (s.hiddenFields ?? []).filter((x) => x !== k) }))
  }
  const addProdCustomField = () => {
    setStyle((s) => ({ ...s, customFields: [...(s.customFields ?? []), { id: uid(), label: '', value: '' }] }))
  }
  const updateProdCustomField = (fieldId: string, patch: Partial<CustomField>) => {
    setStyle((s) => ({
      ...s,
      customFields: (s.customFields ?? []).map((cf) => (cf.id === fieldId ? { ...cf, ...patch } : cf)),
    }))
  }
  const removeProdCustomField = (fieldId: string) => {
    setStyle((s) => ({
      ...s,
      customFields: (s.customFields ?? []).filter((cf) => cf.id !== fieldId),
    }))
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

  const resolveDraftTakes = (d: DraftCuttingEntry) => {
    const out: { inward: Inward; piece: Piece; takeQty: number; rate: number }[] = []
    for (const [k, raw] of Object.entries(d.takeMap)) {
      const q = round2(toNum(raw))
      if (!(q > 0)) continue
      const [inwId, pcId] = k.split('/')
      const inward = db.inwards.find((i) => i.id === inwId)
      const piece = inward?.pieces.find((p) => p.id === pcId)
      if (inward && piece) {
        const fab = inwardFabricOfPiece(inward, piece)
        out.push({ inward, piece, takeQty: q, rate: fab.price || piece.rate })
      }
    }
    return out
  }

  const save = () => {
    for (let idx = 0; idx < drafts.length; idx++) {
      const d = drafts[idx]
      const takes = resolveDraftTakes(d)
      if (takes.length === 0) {
        setActiveCutIdx(idx)
        setStep(1)
        setErrors({ pieces: `Select at least one piece for ${d.name}` })
        return
      }
      if (!d.style.styleName.trim() && !d.style.styleId.trim()) {
        setActiveCutIdx(idx)
        setStep(2)
        setErrors({ styleName: `Enter the style name for ${d.name}` })
        return
      }
      const badCharge = d.processCharges.find(
        (pc) => pc.enabled && pc.rate > 0 && ((pc.basis === 'per_kg' && d.measure !== 'kg') || (pc.basis === 'per_m' && d.measure !== 'm')),
      )
      if (badCharge) {
        setActiveCutIdx(idx)
        setStep(3)
        setErrors({ charges: `Cannot mix ${badCharge.basis === 'per_kg' ? 'Per KG' : 'Per Meter'} charge with a ${measureName(d.measure)} cutting entry.` })
        return
      }
    }

    let made: { id: string; no: string; miId: string } | null = null
    const ok = run(() => {
      const cuttingEntries = drafts.map((d) => {
        const takeRows = resolveDraftTakes(d)
        const pickedCols = [
          ...new Set([
            ...takeRows.map((tr) => pieceColour(tr.inward, tr.piece).trim()).filter(Boolean),
            ...(d.style.colour ? [d.style.colour.trim()] : []),
          ]),
        ]
        return {
          name: d.name,
          productionType: d.productionType,
          manufacturingMethod: d.manufacturingMethod,
          colour: d.style.colour?.trim() || pickedCols[0],
          colours: pickedCols,
          measure: d.measure,
          takes: takeRows.map((s) => ({ inwardId: s.inward.id, pieceId: s.piece.id, qty: s.takeQty })),
          style: { ...d.style, styleName: d.style.styleName.trim(), styleId: d.style.styleId.trim() },
          bom: fromBomDraft(d.bom),
          charges: fromChargesDraft(d.charges),
          processCharges: d.processCharges,
          layMarkingGrid: d.layMarkingGrid,
          colourLayAvgs: d.colourLayAvgs,
          assignedMaster: d.assignedMaster.trim() || undefined,
          ownerInstructions: d.ownerInstructions.trim() || undefined,
        }
      })
      const p = createProduction({
        no: prodNo.trim() || undefined,
        units,
        cuttingEntries,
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
      <PageTitle title="New Production" sub={`${prodNo.trim() || nextProductionNo(db)} · ${drafts.length} cutting entr${drafts.length === 1 ? 'y' : 'ies'} · step ${step + 1} of ${STEPS.length}`} />
      <StepBar
        step={step}
        onGo={(i) => {
          setErrors({})
          setStep(i)
        }}
      />

      {/* Cutting Entries switcher strip inside this single Production Order */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/40 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-bold uppercase tracking-wide text-indigo-900">Cutting entries:</span>
          {drafts.map((d, idx) => {
            const dTakes = resolveDraftTakes(d)
            const dTotals = totals(dTakes.map((s) => ({ qty: s.takeQty, rate: s.rate })))
            const isAct = idx === activeCutIdx
            return (
              <div
                key={d.id}
                className={cx(
                  'inline-flex items-center rounded-lg border text-xs font-semibold transition',
                  isAct ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm' : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400',
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveCutIdx(idx)
                    setErrors({})
                  }}
                  className="px-2.5 py-1.5 text-left"
                >
                  <span>{d.name}</span>
                  {dTotals.qty > 0 && (
                    <span className={cx('ml-1.5 text-[11px]', isAct ? 'text-indigo-100' : 'text-slate-500')}>
                      ({qty(dTotals.qty, d.measure)})
                    </span>
                  )}
                </button>
                {drafts.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${d.name}`}
                    onClick={() => removeCuttingDraft(idx)}
                    className={cx('pr-2 text-sm leading-none', isAct ? 'text-indigo-200 hover:text-white' : 'text-slate-400 hover:text-red-600')}
                  >
                    ×
                  </button>
                )}
              </div>
            )
          })}
        </div>
        <Button variant="secondary" className="!min-h-8 !px-3 text-xs" onClick={addCuttingDraft}>
          + Add Cutting Entry
        </Button>
      </div>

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
                  setColourFilter('All')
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
                        setColourFilter('All')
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
        <div className="space-y-4">
          <Card
            title={`Selected (${selected.length})`}
            action={
              selected.length > 0 && (
                <button
                  type="button"
                  onClick={() => updateMapAndTarget({})}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-600"
                >
                  Clear all
                </button>
              )
            }
          >
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 flex-1">
                {selected.length === 0 ? (
                  <p className="text-sm text-slate-500">Enter a quantity to take below, or adjust individual pieces.</p>
                ) : (
                  <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto pr-1">
                    {selected.map(({ piece, takeQty, rate, key }) => (
                      <span
                        key={key}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-1 text-xs text-slate-800"
                      >
                        <span className="font-semibold">
                          {piece.type} #{piece.sno}
                        </span>
                        <span className="tabular-nums text-slate-600">
                          {num(takeQty)}
                          {takeQty < piece.qty ? `/${num(piece.qty)}` : ''} {u}
                        </span>
                        <span className="font-semibold tabular-nums text-indigo-700">{money(round2(takeQty * rate))}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${piece.type} #${piece.sno}`}
                          onClick={() => setPieceTake(key, '', piece.qty)}
                          className="ml-0.5 rounded px-1 text-sm leading-none text-slate-400 hover:bg-red-100 hover:text-red-600"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="shrink-0 lg:w-[26rem]">
                <TotalsStrip
                  highlight={2}
                  items={[
                    ['Total Qty', qty(t.qty, measure)],
                    ['Total Cost', money(t.cost)],
                    ['Average Rate', `${money(t.avg)}/${u}`],
                  ]}
                />
              </div>
            </div>
          </Card>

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
                        setColourFilter('All')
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

            {colourOptions.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-medium text-slate-500">Colour:</span>
                {(['All', ...colourOptions.map((c) => c.colour)] as string[]).map((c) => {
                  const st = colourOptions.find((x) => x.colour === c)
                  const on = colourFilter.toLowerCase() === c.toLowerCase()
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColourFilter(c)}
                      className={cx(
                        'rounded-full border px-2.5 py-1 text-xs font-semibold transition',
                        on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400',
                      )}
                    >
                      {c === 'All' ? 'All colours' : `${c} (${st!.count} · ${qty(st!.qty, measure)})`}
                    </button>
                  )
                })}
              </div>
            )}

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
                  const colourImages = db.colourImages ?? {}
                  const uUpper = measure === 'kg' ? 'KG' : 'MTR'
                  const isOpen = !!expandedInwards[inward.id]
                  const inwardAvailTotal = round3(pieces.reduce((s, x) => s + x.avail, 0))
                  const inwardTakenTotal = round3(
                    pieces.reduce((s, x) => s + toNum(takeMap[pieceKey(inward.id, x.piece.id)] ?? ''), 0),
                  )
                  const allTaken = pieces.every((x) => toNum(takeMap[pieceKey(inward.id, x.piece.id)] ?? '') > 0)
                  const byColour: {
                    key: string
                    colour: string
                    pieces: typeof pieces
                    availTotal: number
                  }[] = []
                  const colourMap = new Map<string, (typeof byColour)[number]>()
                  for (const x of pieces) {
                    const c = pieceColour(inward, x.piece) || inwardFabricOfPiece(inward, x.piece).colour || 'Default'
                    const key = c.trim().toLowerCase()
                    let cg = colourMap.get(key)
                    if (!cg) {
                      cg = { key, colour: c.trim() || 'Default', pieces: [], availTotal: 0 }
                      colourMap.set(key, cg)
                      byColour.push(cg)
                    }
                    cg.pieces.push(x)
                    cg.availTotal = round3(cg.availTotal + x.avail)
                  }
                  const toggleBatch = (batch: typeof pieces, currentlyAllTaken: boolean) => {
                    const nextMap = { ...takeMap }
                    for (const x of batch) {
                      const k = pieceKey(inward.id, x.piece.id)
                      if (currentlyAllTaken) delete nextMap[k]
                      else nextMap[k] = String(x.avail)
                    }
                    updateMapAndTarget(nextMap)
                  }
                  return (
                    <div key={inward.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                      <div
                        onClick={() => toggleInward(inward.id)}
                        className="flex cursor-pointer flex-wrap items-center justify-between gap-2 bg-slate-50 px-3.5 py-2.5 transition-colors hover:bg-slate-100/80"
                      >
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleInward(inward.id)
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <svg
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            aria-hidden="true"
                            className={cx('size-4 shrink-0 text-slate-500 transition-transform', isOpen && 'rotate-90 text-indigo-600')}
                          >
                            <path
                              fillRule="evenodd"
                              d="M7.22 4.22a.75.75 0 0 1 1.06 0l5.25 5.25a.75.75 0 0 1 0 1.06l-5.25 5.25a.75.75 0 1 1-1.06-1.06L11.94 10 7.22 5.28a.75.75 0 0 1 0-1.06Z"
                              clipRule="evenodd"
                            />
                          </svg>
                          <div className="min-w-0 text-sm">
                            <span className="font-semibold text-slate-900">{inward.supplier}</span>
                            <span className="text-slate-500"> · {inward.no}</span>
                            <span className="block text-xs text-slate-500">
                              GRD {fmtDate(inwardDate(inward))} · {byColour.length} colour{byColour.length === 1 ? '' : 's'} · {pieces.length}{' '}
                              {activePieceType.toLowerCase()}
                              {pieces.length === 1 ? '' : 's'}
                            </span>
                          </div>
                        </button>
                        <div className="flex flex-wrap items-center gap-2">
                          {inwardTakenTotal > 0 && (
                            <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-bold tabular-nums text-indigo-700">
                              Taking {num3(inwardTakenTotal)} {uUpper}
                            </span>
                          )}
                          <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold tabular-nums text-emerald-700">
                            {num3(inwardAvailTotal)} {uUpper}
                          </span>
                          <button
                            type="button"
                            className="min-h-9 shrink-0 rounded-lg border border-indigo-200 bg-white px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                            onClick={(e) => {
                              e.stopPropagation()
                              toggleBatch(pieces, allTaken)
                            }}
                          >
                            {allTaken ? 'Untick all' : 'Tick all'}
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className={cx('grid grid-cols-1 items-start gap-3 border-t border-slate-200 p-3', byColour.length > 1 && 'lg:grid-cols-2')}>
                        {byColour.map((cg, cIdx) => {
                          const colourAllTaken = cg.pieces.every((x) => toNum(takeMap[pieceKey(inward.id, x.piece.id)] ?? '') > 0)
                          const takenTotal = round3(
                            cg.pieces.reduce((s, x) => s + toNum(takeMap[pieceKey(inward.id, x.piece.id)] ?? ''), 0),
                          )
                          return (
                            <div key={cg.key} className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50/40">
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-2.5 py-2">
                                <div className="flex items-center gap-2">
                                  <FabricSwatch colour={cg.colour} image={colourImages[cg.key]} size="sm" showLabel={false} />
                                  <div className="text-xs font-bold text-slate-900">
                                    {cIdx + 1}. {cg.colour} · {cg.pieces.length}{' '}
                                    {cg.pieces.length === 1 ? activePieceType : `${activePieceType}s`}
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {takenTotal > 0 && (
                                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-indigo-700">
                                      Taking {num3(takenTotal)} {uUpper}
                                    </span>
                                  )}
                                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-emerald-700">
                                    {num3(cg.availTotal)} {uUpper}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => toggleBatch(cg.pieces, colourAllTaken)}
                                    className="rounded px-2 py-0.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                                  >
                                    {colourAllTaken ? 'Untick' : 'Tick all'}
                                  </button>
                                </div>
                              </div>

                              <div className="overflow-x-auto bg-white">
                                <table className="w-full table-fixed border-collapse text-left text-[11px]">
                                  <thead className="bg-slate-50/70 text-[10px] uppercase tracking-wide text-slate-600">
                                    <tr className="border-b border-slate-300">
                                      <th className="w-7 border-r border-slate-200 px-1 py-1.5 text-center">
                                        <input
                                          type="checkbox"
                                          aria-label={`Select all ${cg.colour} ${activePieceType.toLowerCase()}s`}
                                          className="size-3.5 cursor-pointer accent-indigo-600"
                                          checked={colourAllTaken}
                                          onChange={() => toggleBatch(cg.pieces, colourAllTaken)}
                                        />
                                      </th>
                                      <th className="w-14 whitespace-nowrap border-r border-slate-200 px-2 py-1.5">{activePieceType}</th>
                                      <th className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5">Bale / Info</th>
                                      <th className="w-[4.75rem] whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right">Avail ({uUpper})</th>
                                      <th className="w-14 whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right">Rate</th>
                                      <th className="w-[4.5rem] whitespace-nowrap px-2 py-1.5 text-right">Take ({u})</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {cg.pieces.map((x, rIdx) => {
                                      const k = pieceKey(inward.id, x.piece.id)
                                      const val = takeMap[k] ?? ''
                                      const active = toNum(val) > 0
                                      const infoTitle = [
                                        x.piece.parcelNo ? `Bale No. ${x.piece.parcelNo}` : '',
                                        x.used > 0.004 ? `(of ${num3(x.piece.qty)})` : '',
                                        x.piece.remarks ?? '',
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')
                                      return (
                                        <tr
                                          key={x.piece.id}
                                          onClick={() => togglePiece(k, x.avail)}
                                          className={cx(
                                            'h-7 cursor-pointer border-b border-slate-200 transition-colors hover:bg-slate-50/70',
                                            active && 'bg-indigo-50/50 hover:bg-indigo-50/70',
                                          )}
                                        >
                                          <td className="border-r border-slate-200 px-1 text-center" onClick={(e) => e.stopPropagation()}>
                                            <input
                                              type="checkbox"
                                              aria-label={`Select ${x.piece.type} ${rIdx + 1} (#${x.piece.sno})`}
                                              className="size-3.5 cursor-pointer accent-indigo-600"
                                              checked={active}
                                              onChange={() => togglePiece(k, x.avail)}
                                            />
                                          </td>
                                          <td className="whitespace-nowrap border-r border-slate-200 px-2 font-semibold text-slate-700">
                                            {x.piece.type} {rIdx + 1}
                                          </td>
                                          <td
                                            title={infoTitle || undefined}
                                            className="truncate whitespace-nowrap border-r border-slate-200 px-2 text-slate-600"
                                          >
                                            <span className="mr-1 font-mono text-[10px] text-slate-500">{pieceCode(inward, x.piece)}</span>
                                            {x.piece.parcelNo && (
                                              <span className="font-medium text-indigo-700">Bale No. {x.piece.parcelNo}</span>
                                            )}
                                            {x.otherAllocated > 0.004 && (
                                              <span className="ml-1 text-[10px] font-medium text-indigo-600">
                                                (-{num3(x.otherAllocated)} other cut)
                                              </span>
                                            )}
                                            {x.used > 0.004 && (
                                              <span className={cx('text-[10px] text-amber-700', x.piece.parcelNo && 'ml-1')}>
                                                (of {num3(x.piece.qty)})
                                              </span>
                                            )}
                                            {x.piece.remarks && (
                                              <span className={cx('text-[10px] text-slate-500', (x.piece.parcelNo || x.used > 0.004) && 'ml-1')}>
                                                · {x.piece.remarks}
                                              </span>
                                            )}
                                          </td>
                                          <td className="whitespace-nowrap border-r border-slate-200 px-2 text-right font-semibold tabular-nums text-slate-900">
                                            {num3(x.avail)}
                                          </td>
                                          <td className="whitespace-nowrap border-r border-slate-200 px-2 text-right tabular-nums text-slate-600">
                                            {money(x.rate)}
                                          </td>
                                          <td className="bg-white p-0" onClick={(e) => e.stopPropagation()}>
                                            <NumInput
                                              aria-label={`Take qty from piece ${x.piece.sno}`}
                                              value={val}
                                              placeholder="0"
                                              onValue={(v) => setPieceTake(k, v, x.avail)}
                                              className="!min-h-0 h-7 w-full !rounded-none !border-0 !bg-transparent !px-2 !text-right !text-[11px] !font-semibold !tabular-nums !shadow-none focus:!border-0 focus:!bg-indigo-50/40 focus:!ring-1 focus:!ring-inset focus:!ring-indigo-500"
                                            />
                                          </td>
                                        </tr>
                                      )
                                    })}
                                  </tbody>
                                  <tfoot>
                                    <tr className="bg-slate-50/90 font-bold text-slate-800">
                                      <td colSpan={3} className="truncate border-r border-slate-200 px-2 py-1.5">
                                        Total ({cg.colour})
                                      </td>
                                      <td className="whitespace-nowrap border-r border-slate-200 px-1.5 py-1.5 text-right tabular-nums text-emerald-700">
                                        {num3(cg.availTotal)}
                                      </td>
                                      <td className="border-r border-slate-200 px-1.5 py-1.5 text-right text-slate-400">—</td>
                                      <td className="whitespace-nowrap px-1.5 py-1.5 text-right tabular-nums text-indigo-700">
                                        {takenTotal > 0 ? `${num3(takenTotal)} ${u}` : '—'}
                                      </td>
                                    </tr>
                                  </tfoot>
                                </table>
                              </div>
                            </div>
                          )
                        })}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {errors.pieces && <p className="mt-3 text-sm text-red-600">{errors.pieces}</p>}
          </Card>
        </div>
      )}

      {/* ---------- 3 Style ---------- */}
      {step === 2 && (
        <div className="space-y-4">
          {returnedPrefill && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <span>
                Using {returnedPrefill.items.length > 1 ? `${returnedPrefill.items.length} leftover pieces` : 'leftover balance'}:{' '}
                <b>
                  {qty(t.qty, measure)}
                  {measure === 'kg' ? ` (${Math.round(t.qty * 1000)} g)` : ''}
                </b>{' '}
                from <b>{[...new Set(returnedPrefill.items.map((x) => x.inward.no))].join(', ')}</b> ({returnedPrefill.fabric})
              </span>
              <button type="button" onClick={() => setStep(1)} className="text-xs font-semibold text-emerald-800 underline">
                Edit selected quantity
              </button>
            </div>
          )}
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
              {prodStyleFields
                .filter(([k]) => !hiddenProdFields.includes(k))
                .map(([k, label, ph]) => {
                  const labelEl =
                    k === 'styleName' ? (
                      label
                    ) : (
                      <span className="flex items-center justify-between gap-2">
                        <span>{label}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${label} field`}
                          onClick={() => hideProdField(k)}
                          className="rounded px-1 text-base leading-none text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title={`Remove ${label}`}
                        >
                          ×
                        </button>
                      </span>
                    )
                  return (
                    <Field key={k} label={labelEl} required={k === 'styleName'} error={errors[k]}>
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
                  )
                })}
              {customProdFields.map((cf, idx) => (
                <div key={cf.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <Combo
                      aria-label={`Custom field ${idx + 1} name`}
                      className="!min-h-7 border-dashed bg-slate-50/70 !py-0.5 text-xs font-medium text-slate-700"
                      value={cf.label}
                      options={EXTRA_STYLE_FIELD_SUGGESTIONS}
                      onValue={(v) => updateProdCustomField(cf.id, { label: v })}
                      placeholder={`Field ${idx + 1} name`}
                    />
                    <button
                      type="button"
                      aria-label={`Delete field ${cf.label || idx + 1}`}
                      onClick={() => removeProdCustomField(cf.id)}
                      className="grid size-7 shrink-0 place-items-center rounded text-base leading-none text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Remove field"
                    >
                      ×
                    </button>
                  </div>
                  <Input
                    aria-label={`${cf.label || `Field ${idx + 1}`} value`}
                    value={cf.value}
                    onChange={(e) => updateProdCustomField(cf.id, { value: e.target.value })}
                    placeholder="Enter value"
                  />
                </div>
              ))}
            </div>
            <div className="mt-3 space-y-2">
              {hiddenProdFields.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-500">Restore field:</span>
                  {prodStyleFields
                    .filter(([k]) => hiddenProdFields.includes(k))
                    .map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => restoreProdField(k)}
                        className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
                      >
                        + {label}
                      </button>
                    ))}
                </div>
              )}
              <Button variant="secondary" full className="border-dashed" onClick={addProdCustomField}>
                + Add field
              </Button>
            </div>
          </Card>

          <Card title={`Lay Marking Sizes, Averages & Cutting Master (${active.name})`}>
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Lay Marking Size Grid (Owner Input)
                  </span>
                  <span className="text-[11px] text-slate-500">Top row: Size · Bottom row: Qty (locked for Cutting Master)</span>
                </div>
                <LayMarkingGrid
                  value={active.layMarkingGrid}
                  onChange={(next) => patchActive({ layMarkingGrid: next })}
                />
              </div>

              {(() => {
                const takeCols = [
                  ...new Set([
                    ...resolveDraftTakes(active).map((tr) => pieceColour(tr.inward, tr.piece).trim()).filter(Boolean),
                    ...(active.style.colour?.trim() ? [active.style.colour.trim()] : []),
                  ]),
                ]
                const cols = takeCols.length > 0 ? takeCols : ['Default']
                const unitLbl = active.measure === 'm' ? 'm' : 'kg'
                return (
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Lay Marking Average by Colour (Owner Input — locked for Cutting Master)
                    </span>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {cols.map((col) => {
                        const k = col.toLowerCase()
                        return (
                          <Field key={k} label={`${col} Lay Avg (${unitLbl})`}>
                            <NumInput
                              value={active.colourLayAvgs[k] ?? ''}
                              placeholder="e.g. 3.20"
                              onValue={(v) =>
                                patchActive((cur) => ({
                                  ...cur,
                                  colourLayAvgs: { ...cur.colourLayAvgs, [k]: v },
                                }))
                              }
                            />
                          </Field>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}

              <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
                <Field label="Assign Cutting Master (1 person)">
                  <Combo
                    value={active.assignedMaster}
                    options={withUsed(
                      [],
                      [
                        ...(db.masters?.jobUnits ?? []).map((j) => j.workerName),
                        ...db.productions.flatMap((pr) => (pr.cuttingEntries ?? []).map((ce) => ce.assignedMaster)),
                      ],
                    )}
                    placeholder="e.g. Ramesh / Mahesh / Suresh"
                    onValue={(v) => patchActive({ assignedMaster: v })}
                  />
                </Field>
                <Field label="Owner Instructions">
                  <Input
                    value={active.ownerInstructions}
                    placeholder="Instructions shown to Cutting Master & Job Card"
                    onChange={(e) => patchActive({ ownerInstructions: e.target.value })}
                  />
                </Field>
              </div>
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
              styleContext={style}
              jobCardUnits={units}
            />
            {errors.charges && <p className="mt-2 text-sm text-red-600">{errors.charges}</p>}
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 px-4 py-3">
            <div className="text-sm text-slate-700">
              Need another cutting entry (different colour, fabric, style, or unit) in <b>{prodNo.trim() || nextProductionNo(db)}</b>?
            </div>
            <Button variant="secondary" onClick={addCuttingDraft}>
              + Add Another Cutting Entry
            </Button>
          </div>
        </div>
      )}

      {/* ---------- 5 Job Card ---------- */}
      {step === 4 && (() => {
        const workers = jobWorkerNames(db)
        const draftSummaries = drafts.map((d, idx) => {
          const dTakes = resolveDraftTakes(d)
          const dTotals = totals(dTakes.map((s) => ({ qty: s.takeQty, rate: s.rate })))
          const dBomPc = bomPerPiece(fromBomDraft(d.bom))
          const dStyle = db.styles.find((x) => x.id === d.style.masterId)
          const dEstPcs = estimatePieces(dTotals.qty, styleConsumptionForMethod(dStyle, d.manufacturingMethod))
          const dChargesPc = processChargesSummary(
            { charges: fromChargesDraft(d.charges), processCharges: d.processCharges, measure: d.measure },
            dEstPcs,
            dTotals.qty,
          ).perPiece
          const dFabricName =
            dTakes[0] ? inwardFabricOfPiece(dTakes[0].inward, dTakes[0].piece).name : d.fabricPick || d.style.fabric || '—'
          return { d, idx, dTakes, dTotals, dBomPc, dChargesPc, dFabricName }
        })
        const totalKgQty = round2(draftSummaries.filter((x) => x.d.measure === 'kg').reduce((s, x) => s + x.dTotals.qty, 0))
        const totalMQty = round2(draftSummaries.filter((x) => x.d.measure === 'm').reduce((s, x) => s + x.dTotals.qty, 0))
        const totalFabricCostAll = round2(draftSummaries.reduce((s, x) => s + x.dTotals.cost, 0))
        const syncJobCardPersonToCharges = (target: 'own' | string, nextUnits: UnitId[]) => {
          const activeChargeKeys = new Set(
            nextUnits.map((uidKey) => unitChargeKey(uidKey)).filter((k): k is Exclude<typeof k, null> => !!k),
          )
          const nextProcs = processCharges.map((pc) => {
            const inCard = activeChargeKeys.has(pc.key as ReturnType<typeof unitChargeKey> & string)
            if (!inCard) return pc
            if (target === 'own') {
              return { ...pc, enabled: true, doneBy: 'own' as const, vendor: undefined }
            }
            const vr = resolveVendorRate(db, target, pc.key, style)
            const compatBasis = vr && !((vr.basis === 'per_kg' && measure !== 'kg') || (vr.basis === 'per_m' && measure !== 'm'))
            return {
              ...pc,
              enabled: true,
              doneBy: 'jobWorker' as const,
              vendor: target,
              ...(vr && compatBasis ? { rate: vr.rate, basis: vr.basis } : {}),
            }
          })
          setProcessCharges(nextProcs)
          setCharges(toChargesDraft(Object.fromEntries(nextProcs.map((c) => [c.key, c.enabled && c.basis === 'per_piece' ? c.rate : 0])) as ReturnType<typeof fromChargesDraft>))
        }
        const selectPersonForCard = (target: 'own' | string) => {
          setJobCardPerson(target)
          syncJobCardPersonToCharges(target, units)
        }
        const toggleUnitInCard = (uId: UnitId) => {
          const nextUnits = units.includes(uId) ? units.filter((v) => v !== uId) : [...units, uId]
          setUnits(nextUnits)
          if (jobCardPerson !== 'own') {
            syncJobCardPersonToCharges(jobCardPerson, nextUnits)
          }
        }
        return (
        <div className="space-y-4">
          <Card
            title={`Cutting Entries in ${prodNo.trim() || nextProductionNo(db)} (${drafts.length})`}
            action={
              <Button variant="secondary" className="!min-h-8 !px-3 text-xs" onClick={addCuttingDraft}>
                + Add Cutting Entry
              </Button>
            }
          >
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-600">
                  <tr className="border-b border-slate-200">
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap">Cutting</th>
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap">Fabric &amp; Stock</th>
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap">Style · Method</th>
                    <th className="px-2 py-1.5 text-right font-semibold whitespace-nowrap">BOM + Chg</th>
                    <th className="px-2 py-1.5 text-right font-semibold whitespace-nowrap">Fabric Cost</th>
                    <th className="px-2 py-1.5 text-right font-semibold whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {draftSummaries.map(({ d, idx, dTakes, dTotals, dBomPc, dChargesPc, dFabricName }) => (
                    <tr key={d.id} className={cx('hover:bg-slate-50/70', idx === activeCutIdx && 'bg-indigo-50/30')}>
                      <td className="px-2 py-1.5 font-semibold text-slate-900 whitespace-nowrap">
                        {d.name}
                        <Badge tone={d.measure === 'm' ? 'amber' : 'indigo'} className="ml-1">
                          {d.measure.toUpperCase()}
                        </Badge>
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="font-medium text-slate-900">{dFabricName}</div>
                        <div className="text-[10px] text-slate-500 whitespace-nowrap">
                          {dTakes.length} pc{dTakes.length === 1 ? '' : 's'} · <b>{qty(dTotals.qty, d.measure)}</b> @ {money(dTotals.avg)}/{d.measure}
                        </div>
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="font-medium text-slate-900">{d.style.styleName || '—'}</div>
                        <div className="flex flex-wrap items-center gap-1 text-[10px] text-slate-500">
                          <span>{d.style.styleId || d.style.product || '—'}</span>
                          <span>·</span>
                          <span className={d.manufacturingMethod === 'outside' ? 'font-semibold text-amber-700' : 'text-slate-600'}>
                            {d.manufacturingMethod === 'outside' ? 'Outside' : 'In-house'}
                          </span>
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{money(round2(dBomPc + dChargesPc))}/pc</div>
                        <div className="text-[10px] text-slate-500">
                          {money(dBomPc)} + {money(dChargesPc)}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right font-bold tabular-nums whitespace-nowrap text-indigo-700">{money(dTotals.cost)}</td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCutIdx(idx)
                            setStep(0)
                          }}
                          className="mr-2 font-semibold text-indigo-700 hover:underline"
                        >
                          Edit
                        </button>
                        {drafts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeCuttingDraft(idx)}
                            className="font-semibold text-red-600 hover:underline"
                          >
                            Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <Card
            title={`Job Card · ${prodNo.trim() || nextProductionNo(db)} · MI${db.nextIssue}`}
            action={<Badge tone={productionType === 'woven' ? 'amber' : 'indigo'}>{typeInfo.label}</Badge>}
          >
            <div className="mb-3 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="jobcard-person-select" className="text-xs font-bold uppercase tracking-wide text-indigo-950">
                  Person for all works in this Job Card
                </label>
                <button
                  type="button"
                  onClick={() => setAddingWorker((v) => !v)}
                  className="rounded-full border border-indigo-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  {addingWorker ? 'Close' : '+ Add person'}
                </button>
              </div>
              <Select
                id="jobcard-person-select"
                aria-label="Person for all works in this Job Card"
                value={jobCardPerson}
                onChange={(e) => selectPersonForCard(e.target.value)}
                className="bg-white font-semibold"
              >
                <option value="own">In-house</option>
                {workers.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </Select>
              {addingWorker && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <Input
                    aria-label="New job card person name"
                    className="!min-h-9 flex-1 bg-white text-sm"
                    value={newWorkerName}
                    placeholder="Enter person name (e.g. Ravi)"
                    onChange={(e) => setNewWorkerName(e.target.value)}
                  />
                  <Button
                    className="!min-h-9 !px-3 text-xs"
                    onClick={() => {
                      const n = newWorkerName.trim()
                      if (!n) return
                      saveVendorRate({ vendor: n, chargeKey: 'stitching', rate: 0, basis: 'per_piece' })
                      setNewWorkerName('')
                      setAddingWorker(false)
                      selectPersonForCard(n)
                    }}
                  >
                    Add &amp; Assign
                  </Button>
                </div>
              )}
              <p className="mt-1.5 text-[11px] text-slate-600">
                The selected person automatically handles all ticked works in this Job Card using their saved charges.
              </p>
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-600">
                Tick or untick any work needed for <b>{typeInfo.label}</b>:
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
              {allUnits(db).map((x) => {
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
                      onChange={() => toggleUnitInCard(x.id)}
                    />
                    <UnitTag unit={x.id} />
                    {!fixed && on && jobCardPerson !== 'own' && (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{jobCardPerson}</span>
                    )}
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
                <dt className="text-slate-600">Cutting entries</dt>
                <dd className="font-semibold text-slate-900">{drafts.length}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">Assigned Person ({active.name})</dt>
                <dd className="font-semibold text-indigo-700">{jobCardPerson === 'own' ? 'In-house' : `${jobCardPerson} (Outside)`}</dd>
              </div>
              {totalKgQty > 0 && (
                <div className="flex justify-between py-2">
                  <dt className="text-slate-600">Fabric taken (KG)</dt>
                  <dd className="font-semibold">{qty(totalKgQty, 'kg')}</dd>
                </div>
              )}
              {totalMQty > 0 && (
                <div className="flex justify-between py-2">
                  <dt className="text-slate-600">Fabric taken (Meters)</dt>
                  <dd className="font-semibold">{qty(totalMQty, 'm')}</dd>
                </div>
              )}
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">Total fabric cost</dt>
                <dd className="font-bold text-indigo-700">{money(totalFabricCostAll)}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">Active cut BOM / pc</dt>
                <dd className="font-semibold">{money(bomPc)}/pc</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">Active cut charges / pc</dt>
                <dd className="font-semibold">{money(chargesPc)}/pc</dd>
              </div>
            </dl>
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-700">
              Good garment pieces &amp; exact per-cutting + overall cost calculate after Cutting Master entries are submitted.
            </p>
          </Card>
        </div>
        </div>
        )
      })()}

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
