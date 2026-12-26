import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { buildColourCuttingsFromPieces, ColourCuttingPanel, stripEmptyCuttingRows } from '../../components/ColourCuttingPanel'
import { draftFromGrid, emptyGrid, gridFromDraft, JobWorkerTag, JobWorkLine, PackedGridEditor, ReceiptModal, ReceiptsTable, StageExtras, type GridDraft } from '../../components/Controls'
import { CuttingSummaryCards, ProductionCuttingSummary } from '../../components/CuttingSummarySection'
import { LayMarkingGrid, formatLayMarkingGrid } from '../../components/LayMarkingGrid'
import { BomList } from '../../components/ProductionParts'
import { BackLink, ProductionTypeTag, WorkFormView } from '../../components/shared'
import { ActionBar, Badge, Button, Card, cx, EmptyState, Field, Info, Input, NumInput, Select, UnitTag, useRun, useToast } from '../../components/ui'
import { DEPT_STATUS_META, EMPTY_FORM, WORK_FIELDS } from '../../data/constants'
import { calcCuttingFromRaw, calcOnePieceAvg, cuttingEntriesOf, cuttingSizes, defaultIssuedQty, gridTotal, isJobWork, jobWorkPending, parseLaySizes, piecesOf, round3, stepOf, summarizeColourCuttings, summarizeCuttingBatches, takesPiecesOf } from '../../data/derived'
import { loadDraft, loadGridDraft, saveDraft, saveGridDraft } from '../../data/drafts'
import { fmtDate, num, qty, round2, todayISO, toNum } from '../../data/format'
import { uid } from '../../data/api'
import { useData } from '../../data/store'
import type { CuttingBatch, CuttingColourEntry, DepartmentStatus, UnitId, WorkForm } from '../../data/types'
import type { WorkTextKey } from '../../data/constants'

export default function UnitProduction() {
  const { id = '' } = useParams()
  const { db, user, receive, submitWork, reopenSubmittedWork, saveColourImage, recordDepartmentWork, updateConditionalRouteProgress } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const toast = useToast()
  const unit = user!.role as UnitId

  const p = db.productions.find((x) => x.id === id)
  const step = p && stepOf(p, unit)
  const initPieces = p ? piecesOf(db, p) : []
  const savedInit = loadDraft(id, unit) ?? step?.form
  const assignedColour = [p?.colour, p?.style.colour].find((x) => x?.trim())?.trim() ?? ''
  const hasMeaningfulCutting = Boolean(
    savedInit && (savedInit.prodQty?.trim() || savedInit.consumed?.trim() || savedInit.cuttingBatches?.length || savedInit.colourCuttings?.length),
  )
  const autoInitCutColours =
    unit === 'cutting' && !hasMeaningfulCutting && !!p && !p.closedAt && step?.status === 'received' && initPieces.length > 0
      ? buildColourCuttingsFromPieces(initPieces, assignedColour)
      : undefined

  const [form, setForm] = useState<WorkForm>(() => {
    if (savedInit) {
      if (autoInitCutColours && !savedInit.colourCuttings?.length) {
        return { ...savedInit, colourCuttings: autoInitCutColours }
      }
      return savedInit
    }
    const initReceived = p && unit !== 'cutting' ? String(step?.issuedQty ?? defaultIssuedQty(p) ?? '') : ''
    return {
      ...EMPTY_FORM,
      ...(autoInitCutColours ? { colourCuttings: autoInitCutColours } : {}),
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
  const initSelectedLumps = (() => {
    if (unit === 'cutting' && savedInit && !savedInit.cuttingBatches?.length && toNum(savedInit.consumed) > 0) {
      const targetQty = toNum(savedInit.consumed)
      const matched = initPieces.find((r) => Math.abs(r.takenQty - targetQty) < 0.005)
      if (matched) return [matched.piece.id]
    }
    return []
  })()

  const [error, setError] = useState('')
  const [gridError, setGridError] = useState('')
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [selectedLumpIds, setSelectedLumpIds] = useState<string[]>(initSelectedLumps)
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null)
  const [cuttingMode, setCuttingMode] = useState<'colour' | 'classic'>(() =>
    savedInit?.cuttingBatches?.length && !savedInit?.colourCuttings?.length ? 'classic' : 'colour',
  )
  const [prodQtyManual, setProdQtyManual] = useState(false)
  const [consumedManual, setConsumedManual] = useState(() => Boolean(toNum(savedInit?.consumed ?? '') > 0))
  const cutEntries = p ? cuttingEntriesOf(p) : []
  const multiCutting = unit === 'cutting' && (p?.cuttingEntries?.length ?? 0) > 1
  const [activeCutEntryId, setActiveCutEntryId] = useState<string>(() => cutEntries[0]?.id ?? '')
  const [masterFilter, setMasterFilter] = useState<string>('all')
  const assignedMasters = [...new Set(cutEntries.map((e) => e.assignedMaster?.trim()).filter(Boolean) as string[])]
  const visibleCutEntries = masterFilter === 'all' ? cutEntries : cutEntries.filter((e) => e.assignedMaster?.trim() === masterFilter)
  const [entryForms, setEntryForms] = useState<Record<string, WorkForm>>(() => {
    if (!p || unit !== 'cutting' || (p.cuttingEntries?.length ?? 0) <= 1) return {}
    const savedMulti = loadDraft(`${id}__entries`, unit) as unknown as Record<string, WorkForm> | null
    const out: Record<string, WorkForm> = {}
    for (const e of p.cuttingEntries ?? []) {
      const existing = savedMulti?.[e.id] ?? e.cuttingForm
      if (existing && (existing.prodQty?.trim() || existing.consumed?.trim() || existing.colourCuttings?.length)) {
        out[e.id] = existing
      } else {
        const entryPieces = takesPiecesOf(db, e.takes)
        const entryCol = [e.style.colour, p.colour].find((x) => x?.trim())?.trim() ?? ''
        const cc = entryPieces.length > 0 ? buildColourCuttingsFromPieces(entryPieces, entryCol) : []
        out[e.id] = {
          ...EMPTY_FORM,
          colourCuttings: cc,
          processDate: todayISO(),
        }
      }
    }
    return out
  })
  const packing = unit === 'packing'
  const [grid, setGrid] = useState<GridDraft>(
    () => loadGridDraft<GridDraft>(id, unit) ?? (step?.packedGrid?.length ? draftFromGrid(step.packedGrid) : emptyGrid(p ? cuttingSizes(p) : [])),
  )

  const didAutoPickInitial = useRef(Boolean(autoInitCutColours))

  // Keep the draft on every change so a refresh does not lose it
  const working = !!p && !p.closedAt && step?.status === 'received'
  useEffect(() => {
    if (!working || unit !== 'cutting' || didAutoPickInitial.current) return
    didAutoPickInitial.current = true
    if (!(form.colourCuttings?.length) && !(form.cuttingBatches?.length) && initPieces.length > 0) {
      setForm((prev) => {
        if (prev.colourCuttings?.length) return prev
        return { ...prev, colourCuttings: buildColourCuttingsFromPieces(initPieces, assignedColour) }
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [working, unit, id])
  useEffect(() => {
    if (working) saveDraft(id, unit, form)
  }, [working, id, unit, form])
  useEffect(() => {
    if (working && multiCutting) saveDraft(`${id}__entries`, unit, entryForms as unknown as WorkForm)
  }, [working, multiCutting, id, unit, entryForms])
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

  const updateCuttingField = (key: WorkTextKey, v: string) => {
    let nextProdManual = prodQtyManual
    let nextConsManual = consumedManual
    if (key === 'prodQty') nextProdManual = v.trim() !== ''
    if (key === 'consumed') {
      nextConsManual = v.trim() !== ''
      if (v.trim() !== '') nextProdManual = false
    }
    setProdQtyManual(nextProdManual)
    setConsumedManual(nextConsManual)
    if (key === 'consumed') setSelectedLumpIds([])

    setForm((prev) => {
      const next: WorkForm =
        key === 'wastage' ? { ...prev, wastage: v, scrapWastage: v } : { ...prev, [key]: v }

      if (key === 'laySize') {
        const sizeCount = parseLaySizes(v).length
        if (sizeCount > 0) {
          const avg = toNum(next.layAvg)
          if (avg > 0) next.onePiece = String(calcOnePieceAvg(avg, sizeCount))
        }
      } else if (key === 'layAvg') {
        const avg = toNum(v)
        const lq = parseLaySizes(next.laySize).length || toNum(next.layQty)
        if (lq > 0) next.onePiece = avg > 0 ? String(calcOnePieceAvg(avg, lq)) : ''
      } else if (key === 'layQty') {
        const avg = toNum(next.layAvg)
        const lq = toNum(v) || parseLaySizes(next.laySize).length
        if (avg > 0 && lq > 0) next.onePiece = String(calcOnePieceAvg(avg, lq))
      }

      const onePc = toNum(next.onePiece)
      const scrap = toNum(next.wastage || next.scrapWastage || '')

      if (key === 'prodQty') {
        if (!nextConsManual && onePc > 0) {
          const pcs = toNum(v)
          next.consumed = pcs > 0 ? String(round3(pcs * onePc)) : ''
        }
      } else if (key === 'consumed' || key === 'wastage' || key === 'laySize' || key === 'layAvg' || key === 'layQty' || key === 'onePiece') {
        const raw = toNum(next.consumed)
        if (onePc > 0 && raw > 0 && !nextProdManual) {
          next.prodQty = String(calcCuttingFromRaw(raw, onePc, scrap).pieces)
        } else if (key === 'consumed' && v.trim() === '' && !nextProdManual) {
          next.prodQty = ''
        } else if ((key === 'onePiece' || key === 'layAvg' || key === 'layQty' || key === 'laySize') && !nextConsManual && toNum(next.prodQty) > 0 && onePc > 0) {
          next.consumed = String(round3(toNum(next.prodQty) * onePc))
        }
      }
      return next
    })
    if (key === 'prodQty' || key === 'consumed') setError('')
  }

  const toggleCutLump = (pieceId: string) => {
    if (!isCutting || !working) return
    const nextIds = selectedLumpIds.includes(pieceId)
      ? selectedLumpIds.filter((x) => x !== pieceId)
      : [...selectedLumpIds, pieceId]
    setSelectedLumpIds(nextIds)
    const sum = round3(
      pieces.filter((r) => nextIds.includes(r.piece.id)).reduce((s, r) => s + r.takenQty, 0),
    )
    const val = sum > 0 ? String(sum) : ''
    setConsumedManual(val !== '')
    setProdQtyManual(false)
    setForm((prev) => {
      const next = { ...prev, consumed: val }
      const onePc = toNum(next.onePiece)
      const scrap = toNum(next.wastage || next.scrapWastage || '')
      if (onePc > 0) {
        next.prodQty = sum > 0 ? String(calcCuttingFromRaw(sum, onePc, scrap).pieces) : ''
      }
      return next
    })
    setError('')
  }

  const savedBatches = form.cuttingBatches ?? []

  const buildCurrentCutSection = (batchIndex: number): CuttingBatch | null => {
    const pcs = toNum(form.prodQty)
    const rawEntered = toNum(form.consumed)
    const onePc = toNum(form.onePiece)
    const scrap = toNum(form.wastage || form.scrapWastage || '')
    if (!(pcs > 0) && !(rawEntered > 0)) return null
    const garmentConsumed = onePc > 0 && pcs > 0 ? round3(pcs * onePc) : rawEntered
    const remainderBalance = onePc > 0 && pcs > 0 && rawEntered > 0 ? round3(Math.max(0, rawEntered - scrap - garmentConsumed)) : 0
    const rawQty = rawEntered > 0 ? rawEntered : round3(garmentConsumed + scrap)
    const usedIdsOther = new Set(
      savedBatches.filter((b) => b.id !== editingBatchId).flatMap((b) => b.pieceIds ?? []),
    )
    let linkedIds = selectedLumpIds
    if (linkedIds.length === 0 && rawQty > 0) {
      const matched = pieces.find((r) => !usedIdsOther.has(r.piece.id) && Math.abs(r.takenQty - rawQty) < 0.005)
      if (matched) linkedIds = [matched.piece.id]
    }
    const pieceLabel =
      linkedIds.length > 0
        ? pieces
            .filter((r) => linkedIds.includes(r.piece.id))
            .map((r) => `${r.piece.type} ${num(r.takenQty)}`)
            .join(' + ')
        : undefined
    return {
      id: editingBatchId ?? uid(),
      batchNo: `Cut #${batchIndex}`,
      sizes: form.laySize.trim() || undefined,
      rawQty,
      onePiece: onePc > 0 ? onePc : undefined,
      pieceLabel,
      ...(linkedIds.length > 0 ? { pieceIds: [...linkedIds] } : {}),
      pieces: pcs,
      consumed: garmentConsumed,
      scrapWastage: scrap,
      reusableLeftover: remainderBalance,
    }
  }

  const saveCutSection = () => {
    const pcs = toNum(form.prodQty)
    if (!(pcs > 0)) {
      setError('Enter Cutting Quantity or Raw Qty first')
      document.getElementById('f-prodQty')?.focus()
      return
    }
    const existingIdx = editingBatchId ? savedBatches.findIndex((b) => b.id === editingBatchId) : -1
    const batch = buildCurrentCutSection(existingIdx >= 0 ? existingIdx + 1 : savedBatches.length + 1)
    if (!batch) return
    const nextBatches =
      existingIdx >= 0
        ? savedBatches.map((b, idx) => (idx === existingIdx ? { ...batch, batchNo: b.batchNo } : b))
        : [...savedBatches, batch]

    const usedPieceIds = new Set(nextBatches.flatMap((b) => b.pieceIds ?? []))
    const nextUncut = pieces.find((r) => !usedPieceIds.has(r.piece.id))
    const nextConsumed = nextUncut ? String(nextUncut.takenQty) : ''
    const onePc = toNum(form.onePiece)
    const nextProd = nextUncut && onePc > 0 ? String(calcCuttingFromRaw(nextUncut.takenQty, onePc, 0).pieces) : ''

    setForm((prev) => ({
      ...prev,
      cuttingBatches: nextBatches,
      prodQty: nextProd,
      consumed: nextConsumed,
      wastage: '',
      scrapWastage: '',
    }))
    setEditingBatchId(null)
    setSelectedLumpIds(nextUncut ? [nextUncut.piece.id] : [])
    setProdQtyManual(false)
    setConsumedManual(Boolean(nextUncut))
    setError('')
    toast.ok(`${batch.batchNo} saved (${num(batch.pieces)} pcs) ✓`)
  }

  const editCutSection = (b: CuttingBatch) => {
    const sizeList = parseLaySizes(b.sizes ?? '')
    setEditingBatchId(b.id)
    setProdQtyManual(true)
    setConsumedManual(true)
    setSelectedLumpIds(b.pieceIds ?? [])
    setForm((prev) => ({
      ...prev,
      laySize: b.sizes ?? prev.laySize,
      ...(sizeList.length > 0 ? { layQty: String(sizeList.length) } : {}),
      ...(b.onePiece ? { onePiece: String(b.onePiece) } : {}),
      prodQty: String(b.pieces),
      consumed: String(b.rawQty ?? round3(b.consumed + b.scrapWastage + b.reusableLeftover)),
      wastage: b.scrapWastage ? String(b.scrapWastage) : '',
      scrapWastage: b.scrapWastage ? String(b.scrapWastage) : '',
    }))
  }

  const removeCutSection = (batchId: string) => {
    const nextBatches = savedBatches
      .filter((b) => b.id !== batchId)
      .map((b, idx) => ({ ...b, batchNo: `Cut #${idx + 1}` }))
    setForm((prev) => ({ ...prev, cuttingBatches: nextBatches }))
    if (editingBatchId === batchId) setEditingBatchId(null)
  }

  const updateColourCuttings = (entries: CuttingColourEntry[]) => {
    const sum = summarizeColourCuttings(entries)
    const firstRawSize = entries.find((c) => c.laySize.trim())?.laySize.trim() ?? ''
    const singleAvg = sum.perColour.length === 1 && sum.perColour[0].hasLayAvg ? String(sum.perColour[0].layAvgKg) : ''
    setForm((prev) => ({
      ...prev,
      colourCuttings: entries,
      laySize: prev.laySize.trim() ? prev.laySize : firstRawSize,
      layQty: sum.totalLayQty > 0 ? String(sum.totalLayQty) : '',
      layAvg: singleAvg,
      onePiece: sum.overallOnePieceKg > 0 ? String(sum.overallOnePieceKg) : '',
      prodQty: sum.totalProdQty > 0 ? String(sum.totalProdQty) : '',
      consumed: sum.totalConsumedQty > 0 ? String(sum.totalConsumedQty) : '',
      reusableLeftover: entries.length > 0 ? String(sum.totalReusableBalance) : '',
      scrapWastage: entries.length > 0 ? String(sum.totalScrapWastage) : '',
      wastage: entries.length > 0 ? String(sum.totalScrapWastage) : '',
    }))
    setError('')
  }

  const doReceive = () => {
    if (run(() => receive(p.id, unit), `${p.no} received ✓`)) navigate('/u/working')
  }
  const applyOwnerCutDefaults = (
    ce: CuttingColourEntry,
    ownerEntry: (typeof cutEntries)[number] | undefined,
    fallbackLaySize: string,
  ): CuttingColourEntry => {
    const ownerGridStr = formatLayMarkingGrid(ownerEntry?.layMarkingGrid)
    const effSize = ownerGridStr || fallbackLaySize.trim() || ce.laySize
    const colKey = ce.colour.trim().toLowerCase()
    const ownerAvg = ownerEntry?.colourLayAvgs?.[colKey] || ownerEntry?.colourLayAvgs?.default || ''
    const effAvg = ownerAvg || ce.layAvgKg
    return {
      ...ce,
      laySize: effSize,
      layAvgKg: effAvg,
      rows: (ce.rows ?? []).map((r) => ({
        ...r,
        laySize: ownerGridStr || r.laySize || effSize,
        layAvgKg: ownerAvg || r.layAvgKg || effAvg,
      })),
    }
  }

  const doSubmit = () => {
    if (multiCutting && p.cuttingEntries?.length) {
      const cuttingFormsByEntry: Record<string, WorkForm> = {}
      let totalAllPieces = 0
      for (const e of p.cuttingEntries) {
        const ef = entryForms[e.id] ?? EMPTY_FORM
        const rawEntries = ef.colourCuttings ?? []
        const stripped = stripEmptyCuttingRows(rawEntries).map((ce) => applyOwnerCutDefaults(ce, e, ef.laySize))
        const sum = summarizeColourCuttings(stripped)
        if (!(sum.totalProdQty > 0)) {
          setActiveCutEntryId(e.id)
          setError(`Enter Lay Marking Size and Lay QTY for ${e.name} so Cutting Quantity is greater than 0`)
          return
        }
        const firstRawSize =
          formatLayMarkingGrid(e.layMarkingGrid) || ef.laySize.trim() || stripped.find((c) => c.laySize.trim())?.laySize.trim() || ''
        const singleAvg = sum.perColour.length === 1 && sum.perColour[0].hasLayAvg ? String(sum.perColour[0].layAvgKg) : ''
        totalAllPieces += sum.totalProdQty
        cuttingFormsByEntry[e.id] = {
          ...ef,
          colourCuttings: stripped,
          cuttingBatches: undefined,
          laySize: firstRawSize,
          layQty: String(sum.totalLayQty),
          layAvg: singleAvg,
          onePiece: sum.overallOnePieceKg > 0 ? String(sum.overallOnePieceKg) : '',
          prodQty: String(sum.totalProdQty),
          consumed: String(sum.totalConsumedQty),
          reusableLeftover: String(sum.totalReusableBalance),
          scrapWastage: String(sum.totalScrapWastage),
          wastage: String(sum.totalScrapWastage),
        }
      }
      const sameMeasureEntries = p.cuttingEntries.filter((e) => e.measure === p.measure)
      const aggConsumed = round3(sameMeasureEntries.reduce((s, e) => s + toNum(cuttingFormsByEntry[e.id]?.consumed ?? ''), 0))
      const aggWastage = round3(sameMeasureEntries.reduce((s, e) => s + toNum(cuttingFormsByEntry[e.id]?.scrapWastage ?? ''), 0))
      const aggLeftover = round3(sameMeasureEntries.reduce((s, e) => s + toNum(cuttingFormsByEntry[e.id]?.reusableLeftover ?? ''), 0))
      const aggLayQty = sameMeasureEntries.reduce((s, e) => s + toNum(cuttingFormsByEntry[e.id]?.layQty ?? ''), 0)
      const aggSizes = [...new Set(p.cuttingEntries.map((e) => cuttingFormsByEntry[e.id]?.laySize).filter(Boolean))].join(', ')
      const payload: WorkForm = {
        ...EMPTY_FORM,
        laySize: aggSizes,
        layQty: aggLayQty > 0 ? String(aggLayQty) : '',
        prodQty: String(totalAllPieces),
        consumed: String(aggConsumed),
        reusableLeftover: String(aggLeftover),
        scrapWastage: String(aggWastage),
        wastage: String(aggWastage),
        processDate: todayISO(),
      }
      if (run(() => submitWork(p.id, unit, payload, undefined, cuttingFormsByEntry), `${p.no} submitted ✓ · waiting for owner`)) {
        navigate('/u/done')
      }
      return
    }

    if (isCutting && cuttingMode === 'colour') {
      const rawEntries = form.colourCuttings ?? []
      if (rawEntries.length === 0) {
        setError('Add at least one colour entry before submitting')
        return
      }
      const entries = stripEmptyCuttingRows(rawEntries).map((e) => applyOwnerCutDefaults(e, cutEntries[0], form.laySize))
      const sum = summarizeColourCuttings(entries)
      if (!(sum.totalProdQty > 0)) {
        setError('Enter Lay Marking Size and Lay QTY so Cutting Quantity is greater than 0')
        return
      }
      const firstRawSize =
        formatLayMarkingGrid(cutEntries[0]?.layMarkingGrid) || form.laySize.trim() || entries.find((c) => c.laySize.trim())?.laySize.trim() || ''
      const singleAvg = sum.perColour.length === 1 && sum.perColour[0].hasLayAvg ? String(sum.perColour[0].layAvgKg) : ''
      const payload: WorkForm = {
        ...form,
        colourCuttings: entries,
        cuttingBatches: undefined,
        laySize: firstRawSize,
        layQty: String(sum.totalLayQty),
        layAvg: singleAvg,
        onePiece: sum.overallOnePieceKg > 0 ? String(sum.overallOnePieceKg) : '',
        prodQty: String(sum.totalProdQty),
        consumed: String(sum.totalConsumedQty),
        reusableLeftover: String(sum.totalReusableBalance),
        scrapWastage: String(sum.totalScrapWastage),
        wastage: String(sum.totalScrapWastage),
      }
      if (run(() => submitWork(p.id, unit, payload), `${p.no} submitted ✓ · waiting for owner`)) navigate('/u/done')
      return
    }

    const currentCut = isCutting ? buildCurrentCutSection(savedBatches.length + 1) : null
    const allCutBatches = isCutting
      ? editingBatchId
        ? savedBatches.map((b) => (b.id === editingBatchId && currentCut ? { ...currentCut, batchNo: b.batchNo } : b))
        : currentCut
          ? [...savedBatches, currentCut]
          : savedBatches
      : []

    if (isCutting && allCutBatches.length === 0 && !form.prodQty.trim()) {
      setError('Cutting Quantity is required')
      document.getElementById('f-prodQty')?.focus()
      return
    }
    if (!isCutting && !form.prodQty.trim()) {
      setError('Cutting Quantity is required')
      document.getElementById('f-prodQty')?.focus()
      return
    }
    const cutTotals = allCutBatches.length > 0 ? summarizeCuttingBatches(allCutBatches) : null
    const goodQty = cutTotals ? cutTotals.pieces : toNum(form.prodQty)
    if (!(goodQty > 0)) {
      setError('Cutting Quantity is required')
      document.getElementById('f-prodQty')?.focus()
      return
    }
    const rejQty = toNum(form.rejectedQty ?? '')
    const recQty = toNum(form.receivedQty ?? '') || step.issuedQty || 0
    if (!isCutting && recQty > 0 && goodQty + rejQty > recQty) {
      setError(`Completed (${num(goodQty)}) + Rejected (${num(rejQty)}) cannot exceed Received (${num(recQty)})`)
      return
    }
    const cells = packing ? gridFromDraft(grid) : undefined
    if (packing) {
      const total = gridTotal(cells)
      if (round2(total) !== round2(goodQty)) {
        toast.error(`Colour & size total ${num(total)} ≠ Cutting Quantity ${num(goodQty)}`)
        return
      }
      if (cells!.some((c) => !c.colour || !c.size)) {
        setGridError('Every row needs a colour and every column a size')
        return
      }
    }
    let payload: WorkForm = form
    if (isCutting && cutTotals) {
      const uniqueSizes = [...new Set(allCutBatches.flatMap((b) => parseLaySizes(b.sizes ?? '')))]
      payload = {
        ...form,
        laySize: uniqueSizes.length > 0 ? uniqueSizes.join(', ') : form.laySize,
        onePiece: cutTotals.avgPerPiece > 0 ? String(cutTotals.avgPerPiece) : form.onePiece,
        prodQty: String(cutTotals.pieces),
        consumed: String(cutTotals.consumed),
        reusableLeftover: String(cutTotals.reusableLeftover),
        wastage: String(cutTotals.scrapWastage),
        scrapWastage: String(cutTotals.scrapWastage),
        ...(allCutBatches.length > 1 || savedBatches.length > 0 ? { cuttingBatches: allCutBatches } : { cuttingBatches: undefined }),
      }
    }
    if (run(() => submitWork(p.id, unit, payload, cells), `${p.no} submitted ✓ · waiting for owner`)) navigate('/u/done')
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
          <Card
            title={isCutting ? 'Cutting entry & reconciliation' : 'Department work & reconciliation'}
            action={
              isCutting ? (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setCuttingMode('colour')}
                      className={cx(
                        'rounded-md px-2.5 py-1 transition',
                        cuttingMode === 'colour' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900',
                      )}
                    >
                      Colour-wise Cutting
                    </button>
                    <button
                      type="button"
                      onClick={() => setCuttingMode('classic')}
                      className={cx(
                        'rounded-md px-2.5 py-1 transition',
                        cuttingMode === 'classic' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900',
                      )}
                    >
                      Quick / Lump Cut
                    </button>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    className="!min-h-8 !px-2.5 text-xs"
                    onClick={() => {
                      saveDraft(id, unit, form)
                      toast.ok('Cutting draft saved ✓')
                    }}
                  >
                    Save Draft
                  </Button>
                </div>
              ) : (
                <span className="text-xs text-slate-500">Draft saved automatically</span>
              )
            }
          >
            {multiCutting && p.cuttingEntries ? (() => {
              const curEntry = p.cuttingEntries.find((e) => e.id === activeCutEntryId) ?? p.cuttingEntries[0]
              const curForm = entryForms[curEntry.id] ?? EMPTY_FORM
              const curPieces = takesPiecesOf(db, curEntry.takes)
              const curCol = [curEntry.style.colour, p.colour].find((x) => x?.trim())?.trim() ?? ''
              const updateCurColourCuttings = (entries: CuttingColourEntry[]) => {
                const sum = summarizeColourCuttings(entries)
                const firstRawSize = entries.find((c) => c.laySize.trim())?.laySize.trim() ?? ''
                const singleAvg = sum.perColour.length === 1 && sum.perColour[0].hasLayAvg ? String(sum.perColour[0].layAvgKg) : ''
                setEntryForms((prev) => ({
                  ...prev,
                  [curEntry.id]: {
                    ...(prev[curEntry.id] ?? EMPTY_FORM),
                    colourCuttings: entries,
                    laySize: (prev[curEntry.id]?.laySize ?? '').trim() ? prev[curEntry.id]!.laySize : firstRawSize,
                    layQty: sum.totalLayQty > 0 ? String(sum.totalLayQty) : '',
                    layAvg: singleAvg,
                    onePiece: sum.overallOnePieceKg > 0 ? String(sum.overallOnePieceKg) : '',
                    prodQty: sum.totalProdQty > 0 ? String(sum.totalProdQty) : '',
                    consumed: sum.totalConsumedQty > 0 ? String(sum.totalConsumedQty) : '',
                    reusableLeftover: entries.length > 0 ? String(sum.totalReusableBalance) : '',
                    scrapWastage: entries.length > 0 ? String(sum.totalScrapWastage) : '',
                    wastage: entries.length > 0 ? String(sum.totalScrapWastage) : '',
                  },
                }))
                setError('')
              }
              return (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-2.5">
                    <span className="text-xs font-bold uppercase tracking-wide text-indigo-900">Cutting Entries:</span>
                    {p.cuttingEntries.map((ce) => {
                      const ceForm = entryForms[ce.id]
                      const cePcs = toNum(ceForm?.prodQty ?? '')
                      const isAct = ce.id === curEntry.id
                      return (
                        <button
                          key={ce.id}
                          type="button"
                          onClick={() => {
                            setActiveCutEntryId(ce.id)
                            setError('')
                          }}
                          className={cx(
                            'rounded-lg border px-3 py-1.5 text-left text-xs font-semibold transition',
                            isAct
                              ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                              : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400',
                          )}
                        >
                          <span>
                            {ce.name} · {ce.style.styleName}
                          </span>
                          <span className={cx('ml-1.5 text-[11px]', isAct ? 'text-indigo-100' : 'text-slate-500')}>
                            ({ce.measure.toUpperCase()}
                            {cePcs > 0 ? ` · ${num(cePcs)} pcs` : ''})
                          </span>
                        </button>
                      )
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <div>
                      <b>{curEntry.name}</b> · Style: <b>{curEntry.style.styleName}</b>
                      {curEntry.style.styleId ? ` / ${curEntry.style.styleId}` : ''} · Method:{' '}
                      <b>{curEntry.manufacturingMethod === 'outside' ? 'Outside' : 'In-house'}</b>
                      {curEntry.assignedMaster && <> · Master: <b>{curEntry.assignedMaster}</b></>}
                      {curEntry.productCategory && <> · Category: <b>{curEntry.productCategory}</b></>}
                    </div>
                    <Badge tone={curEntry.measure === 'm' ? 'amber' : 'indigo'}>{curEntry.measure.toUpperCase()} entry</Badge>
                  </div>

                  {curEntry.layMarkingGrid && curEntry.layMarkingGrid.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        Owner Lay Marking Size Grid (read-only)
                      </div>
                      <LayMarkingGrid value={curEntry.layMarkingGrid} readOnly compact />
                    </div>
                  )}

                  {curEntry.ownerInstructions && (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <b>Owner Instructions:</b> {curEntry.ownerInstructions}
                    </p>
                  )}

                  <ColourCuttingPanel
                    key={curEntry.id}
                    entries={curForm.colourCuttings ?? []}
                    pieces={curPieces}
                    colourImages={db.colourImages ?? {}}
                    assignedColour={curCol}
                    unitLaySize={curForm.laySize}
                    unitMeasure={curEntry.measure}
                    readOnlyOwnerValues={Boolean(curEntry.layMarkingGrid?.length || Object.keys(curEntry.colourLayAvgs ?? {}).length)}
                    ownerLayGrid={curEntry.layMarkingGrid}
                    ownerColourLayAvgs={curEntry.colourLayAvgs}
                    onUnitLaySizeChange={(nextSize) => {
                      setEntryForms((prev) => ({
                        ...prev,
                        [curEntry.id]: { ...(prev[curEntry.id] ?? EMPTY_FORM), laySize: nextSize },
                      }))
                      setError('')
                    }}
                    onChange={updateCurColourCuttings}
                    onSaveColourImage={(col, url) => saveColourImage(col, url)}
                  />
                  {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
                </div>
              )
            })() : isCutting && cuttingMode === 'colour' ? (
              <div className="space-y-3">
                {cutEntries[0]?.layMarkingGrid && cutEntries[0].layMarkingGrid.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      Owner Lay Marking Size Grid (read-only)
                    </div>
                    <LayMarkingGrid value={cutEntries[0].layMarkingGrid} readOnly compact />
                  </div>
                )}
                {cutEntries[0]?.ownerInstructions && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <b>Owner Instructions:</b> {cutEntries[0].ownerInstructions}
                  </p>
                )}
                <ColourCuttingPanel
                  entries={form.colourCuttings ?? []}
                  pieces={pieces}
                  colourImages={db.colourImages ?? {}}
                  assignedColour={assignedColour}
                  unitLaySize={form.laySize}
                  unitMeasure={cutEntries[0]?.measure ?? p.measure}
                  readOnlyOwnerValues={Boolean(cutEntries[0]?.layMarkingGrid?.length || Object.keys(cutEntries[0]?.colourLayAvgs ?? {}).length)}
                  ownerLayGrid={cutEntries[0]?.layMarkingGrid}
                  ownerColourLayAvgs={cutEntries[0]?.colourLayAvgs}
                  onUnitLaySizeChange={(nextSize) => {
                    setForm((prev) => ({ ...prev, laySize: nextSize }))
                    setError('')
                  }}
                  onChange={updateColourCuttings}
                  onSaveColourImage={(col, url) => saveColourImage(col, url)}
                />
                {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
              </div>
            ) : isCutting ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {WORK_FIELDS.map((f) => {
                    const val = f.key === 'wastage' ? form.wastage || form.scrapWastage || '' : form[f.key]
                    return (
                      <Field key={f.key} label={f.label} required={f.required} error={f.required ? error : undefined}>
                        {f.numeric ? (
                          <NumInput id={`f-${f.key}`} value={val} onValue={(v) => updateCuttingField(f.key, v)} />
                        ) : (
                          <Input
                            id={`f-${f.key}`}
                            value={val}
                            placeholder={f.key === 'laySize' ? 'e.g. M, L, XL or L, M, XL, 2XL, 3XL' : undefined}
                            onChange={(e) => updateCuttingField(f.key, e.target.value)}
                          />
                        )}
                      </Field>
                    )
                  })}
                </div>
                {(() => {
                  const sizes = parseLaySizes(form.laySize)
                  const onePc = toNum(form.onePiece)
                  const pcs = toNum(form.prodQty)
                  const raw = toNum(form.consumed)
                  const scrap = toNum(form.wastage || form.scrapWastage || '')
                  const currentSection = buildCurrentCutSection(savedBatches.length + 1)
                  const previewAll = editingBatchId
                    ? savedBatches.map((b) => (b.id === editingBatchId && currentSection ? { ...currentSection, batchNo: b.batchNo } : b))
                    : currentSection
                      ? [...savedBatches, currentSection]
                      : savedBatches
                  const overall = previewAll.length > 0 ? summarizeCuttingBatches(previewAll) : null
                  const garmentConsumed = onePc > 0 && pcs > 0 ? round3(pcs * onePc) : raw
                  const remainderBal = onePc > 0 && pcs > 0 && raw > 0 ? round3(Math.max(0, raw - scrap - garmentConsumed)) : 0
                  const usedSoFar = overall ? overall.consumed : garmentConsumed
                  const scrapSoFar = overall ? overall.scrapWastage : scrap
                  const totalAfterBal = totalQty > 0 ? round3(Math.max(0, totalQty - usedSoFar - scrapSoFar)) : 0
                  const leftoverCuts = previewAll.filter((b) => b.reusableLeftover > 0)

                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          {sizes.length > 0 && (
                            <span>
                              Sizes: <b>{sizes.length}</b> ({sizes.join(', ')})
                            </span>
                          )}
                          {onePc > 0 && (
                            <span>
                              · 1 pc avg: <b>{onePc} {p.measure}</b>
                            </span>
                          )}
                          {pcs > 0 && (
                            <span>
                              · This cut: <b>{num(pcs)} pcs</b> ({qty(garmentConsumed, p.measure)})
                            </span>
                          )}
                          {remainderBal > 0 && (
                            <span className="font-semibold text-emerald-700">
                              · Leftover: +{qty(remainderBal, p.measure)}
                              {p.measure === 'kg' ? ` (${Math.round(remainderBal * 1000)} g)` : ''}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {editingBatchId && (
                            <Button
                              variant="secondary"
                              className="!min-h-9 !px-3 text-xs"
                              onClick={() => {
                                setEditingBatchId(null)
                                setForm((prev) => ({ ...prev, prodQty: '', consumed: '', wastage: '', scrapWastage: '' }))
                                setProdQtyManual(false)
                                setConsumedManual(false)
                              }}
                            >
                              Cancel Edit
                            </Button>
                          )}
                          <Button variant="secondary" className="!min-h-9 !px-3 text-xs" onClick={saveCutSection}>
                            {editingBatchId ? 'Update Cut Section' : '+ Add Cut Section (Next Lump / Lay)'}
                          </Button>
                        </div>
                      </div>

                      {savedBatches.length > 0 && (
                        <div className="overflow-x-auto rounded-lg border border-slate-200">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 uppercase tracking-wide text-slate-500">
                              <tr>
                                <th className="px-3 py-2 font-semibold">Cut Section</th>
                                <th className="px-3 py-2 font-semibold">Sizes</th>
                                <th className="px-3 py-2 text-right font-semibold">Raw Taken</th>
                                <th className="px-3 py-2 text-right font-semibold">Pieces</th>
                                <th className="px-3 py-2 text-right font-semibold">Consumed</th>
                                <th className="px-3 py-2 text-right font-semibold">Scrap</th>
                                <th className="px-3 py-2 text-right font-semibold">Leftover Cloth</th>
                                <th className="px-3 py-2 text-right font-semibold">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white">
                              {savedBatches.map((b) => (
                                <tr key={b.id} className={editingBatchId === b.id ? 'bg-amber-50/60' : undefined}>
                                  <td className="px-3 py-2 font-semibold text-slate-900">
                                    {b.batchNo}
                                    {b.pieceLabel && <span className="block text-[10px] font-normal text-slate-500">{b.pieceLabel}</span>}
                                  </td>
                                  <td className="px-3 py-2 text-slate-700">
                                    {b.sizes || '—'}
                                    {b.onePiece ? <span className="block text-[10px] text-slate-500">{b.onePiece} /pc</span> : null}
                                  </td>
                                  <td className="px-3 py-2 text-right">{qty(b.rawQty ?? round3(b.consumed + b.scrapWastage + b.reusableLeftover), p.measure)}</td>
                                  <td className="px-3 py-2 text-right font-bold text-slate-900">{num(b.pieces)}</td>
                                  <td className="px-3 py-2 text-right">{qty(b.consumed, p.measure)}</td>
                                  <td className="px-3 py-2 text-right text-red-700">{qty(b.scrapWastage, p.measure)}</td>
                                  <td className="px-3 py-2 text-right font-semibold text-emerald-700">
                                    {b.reusableLeftover > 0 ? (
                                      <>
                                        {qty(b.reusableLeftover, p.measure)}
                                        {p.measure === 'kg' && <span className="block text-[10px] font-normal">({Math.round(b.reusableLeftover * 1000)} g)</span>}
                                      </>
                                    ) : (
                                      '0'
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => editCutSection(b)}
                                      className="mr-2 font-semibold text-indigo-700 hover:underline"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => removeCutSection(b.id)}
                                      className="font-semibold text-red-600 hover:underline"
                                    >
                                      ×
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {overall && (
                        <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-slate-700">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                              <span>
                                Overall ({previewAll.length} cut{previewAll.length === 1 ? '' : 's'}): <b>{num(overall.pieces)} pcs</b>
                              </span>
                              <span>
                                Garment consumed: <b>{qty(overall.consumed, p.measure)}</b>
                                {overall.avgPerPiece > 0 && ` (Avg ${overall.avgPerPiece} ${p.measure}/pc)`}
                              </span>
                              <span className="font-semibold text-emerald-800">
                                Leftover Cloth Showcase (Balance, not wastage):{' '}
                                <b>
                                  {qty(overall.reusableLeftover, p.measure)}
                                  {p.measure === 'kg' && overall.reusableLeftover > 0 ? ` (${Math.round(overall.reusableLeftover * 1000)} g)` : ''}
                                </b>
                              </span>
                              <span>
                                Scrap wastage: <b>{qty(overall.scrapWastage, p.measure)}</b>
                              </span>
                            </div>
                            {totalQty > 0 && (
                              <span className="font-bold text-indigo-950">
                                Remaining Balance: {qty(totalAfterBal, p.measure)} / {qty(totalQty, p.measure)}
                              </span>
                            )}
                          </div>
                          {leftoverCuts.length > 0 && (
                            <p className="mt-1.5 border-t border-indigo-200/70 pt-1.5 text-[11px] text-emerald-900">
                              Leftover cloth breakdown:{' '}
                              {leftoverCuts
                                .map(
                                  (b) =>
                                    `${b.batchNo}: ${qty(b.reusableLeftover, p.measure)}${p.measure === 'kg' ? ` (${Math.round(b.reusableLeftover * 1000)} g)` : ''}`,
                                )
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  )
                })()}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Downstream 3-Section Operational View: A. Panels · B. Job Card · C. Issued & Received QTY */}
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-indigo-900">
                      A. Panels (Technical Info from Cutting)
                    </h3>
                    <Link
                      to={`/u/p/${p.id}/jobcard`}
                      className="rounded-md border border-indigo-300 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                    >
                      B. Open Printable Job Card 🖨
                    </Link>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {cutEntries.map((ce) => {
                      const deptAssign = ce.departmentAssignments?.find((a) => a.unit === unit)
                      const routedHere = (ce.conditionalRoutes ?? []).filter((r) => r.toUnit === unit)
                      const skippedHere = Boolean(ce.applicableUnits?.length && !ce.applicableUnits.includes(unit))
                      const colText = ce.colours?.join(', ') || ce.style.colour || '—'
                      const sizeText =
                        ce.sizePlan?.map((s) => `${s.label}:${s.qty}`).join(', ') ||
                        formatLayMarkingGrid(ce.layMarkingGrid) ||
                        ce.cuttingForm?.laySize ||
                        '—'
                      return (
                        <div key={ce.id} className={cx('rounded-lg border bg-white p-2.5 text-xs', skippedHere ? 'border-slate-200 opacity-60' : 'border-slate-200')}>
                          <div className="flex items-center justify-between gap-1 font-bold text-slate-900">
                            <span>{ce.name} · {ce.style.styleName}</span>
                            {skippedHere && <Badge tone="grey">Skipped</Badge>}
                          </div>
                          <div className="mt-1 space-y-0.5 text-slate-600">
                            <div>Product: <b>{ce.productType || ce.style.product || '—'}</b> · Colour: <b>{colText}</b></div>
                            <div>Sizes: <b>{sizeText}</b></div>
                            {deptAssign && (
                              <div className="text-indigo-700">
                                Assigned: <b>{deptAssign.worker}</b> · Issued <b>{num(deptAssign.issuedQty ?? 0)}</b> · Recd <b>{num(deptAssign.receivedQty ?? 0)}</b>
                              </div>
                            )}
                            {routedHere.map((r) => (
                              <div key={r.id} className="mt-1 flex items-center justify-between rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                                <span>
                                  <b>{r.groupLabel}</b> ({num(r.qty)} pcs)
                                </span>
                                {r.status !== 'completed' ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      run(
                                        () => updateConditionalRouteProgress(p.id, ce.id, r.id, { receivedQty: r.qty, status: 'completed' }),
                                        `${r.groupLabel} completed ✓`,
                                      )
                                    }
                                    className="font-bold text-emerald-700 hover:underline"
                                  >
                                    Done
                                  </button>
                                ) : (
                                  <span className="font-bold text-emerald-700">✓</span>
                                )}
                              </div>
                            ))}
                            {!skippedHere && deptAssign && !p.closedAt && (
                              <button
                                type="button"
                                onClick={() =>
                                  run(
                                    () =>
                                      recordDepartmentWork(p.id, unit, ce.id, {
                                        receivedQty: deptAssign.issuedQty ?? toNum(ce.cuttingForm?.prodQty ?? ''),
                                        status: 'completed' as DepartmentStatus,
                                      }),
                                    `${ce.name} marked completed in ${unit} ✓`,
                                  )
                                }
                                className="mt-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                              >
                                Mark {ce.name} Completed ({DEPT_STATUS_META[deptAssign.status]?.label ?? deptAssign.status})
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  C. Issued QTY &amp; Received QTY
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Issued QTY (pcs)">
                    <NumInput
                      id="f-receivedQty"
                      value={form.receivedQty ?? (step.issuedQty != null ? String(step.issuedQty) : '')}
                      onValue={(v) => setForm((x) => ({ ...x, receivedQty: v }))}
                      placeholder={step.issuedQty != null ? String(step.issuedQty) : '0'}
                    />
                  </Field>
                  <Field label="Received / Completed QTY (pcs)" required error={error}>
                    <NumInput
                      id="f-prodQty"
                      value={form.prodQty}
                      onValue={(v) => {
                        setForm((x) => ({ ...x, prodQty: v }))
                        setError('')
                      }}
                    />
                  </Field>
                  <Field label="Rejected / Damaged QTY (pcs)">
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
          <Card title="Packed pieces by colour & size" action={<span className="text-xs text-slate-500">Total must equal Cutting Quantity</span>}>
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
          <Card
            title="What you submitted"
            action={
              isCutting && step.status === 'submitted' && !p.closedAt ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="!min-h-8 !px-3 text-xs"
                  onClick={() => {
                    if (run(() => reopenSubmittedWork(p.id, unit), 'Reopened cutting entry for editing')) {
                      if (step.form) {
                        setForm(step.form)
                        if (step.form.colourCuttings?.length) setCuttingMode('colour')
                      }
                    }
                  }}
                >
                  Edit Cutting Entry
                </Button>
              ) : undefined
            }
          >
            <WorkFormView form={step.form} colourImages={db.colourImages} />
            {packing && <StageExtras step={step} />}
          </Card>
        )}

        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <Card
            title="Materials to check"
            action={
              isCutting && working ? (
                <div className="flex items-center gap-2">
                  {pieces.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const usedIds = new Set(savedBatches.flatMap((b) => b.pieceIds ?? []))
                        const uncut = pieces.filter((r) => !usedIds.has(r.piece.id))
                        const target = uncut.length > 0 ? uncut : pieces
                        const ids = target.map((r) => r.piece.id)
                        const sum = round3(target.reduce((s, r) => s + r.takenQty, 0))
                        setSelectedLumpIds(ids)
                        setConsumedManual(true)
                        setProdQtyManual(false)
                        setForm((prev) => {
                          const onePc = toNum(prev.onePiece)
                          const scrap = toNum(prev.wastage || prev.scrapWastage || '')
                          return {
                            ...prev,
                            consumed: sum > 0 ? String(sum) : '',
                            ...(onePc > 0 && sum > 0 ? { prodQty: String(calcCuttingFromRaw(sum, onePc, scrap).pieces) } : {}),
                          }
                        })
                        setError('')
                      }}
                      className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      All uncut lumps
                    </button>
                  )}
                </div>
              ) : undefined
            }
          >
            <p className="mb-2 text-sm text-slate-600">
              {pieces.length} pieces · {lumps} lump{lumps === 1 ? '' : 's'} · {pieces.length - lumps} roll{pieces.length - lumps === 1 ? '' : 's'} · <b>{qty(totalQty, p.measure)}</b>
            </p>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {pieces.map((r, i) => {
                const lumpPicked = selectedLumpIds.includes(r.piece.id)
                const cutDone = savedBatches.find((b) => b.pieceIds?.includes(r.piece.id))
                return (
                  <li key={r.piece.id}>
                    <button
                      type="button"
                      disabled={!(isCutting && working)}
                      onClick={() => toggleCutLump(r.piece.id)}
                      className={cx(
                        'w-full rounded-lg border px-3 py-2 text-left text-sm transition',
                        isCutting && working ? 'cursor-pointer hover:border-indigo-400' : 'cursor-default',
                        lumpPicked
                          ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200'
                          : cutDone
                            ? 'border-emerald-300 bg-emerald-50/50'
                            : 'border-slate-200',
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>
                          <span className="text-slate-400">{i + 1}.</span> {r.piece.type}
                        </span>
                        {cutDone && <span className="text-[10px] font-bold text-emerald-700">✓ {cutDone.batchNo}</span>}
                      </div>
                      <b>{num(r.takenQty)} {p.measure}</b>
                      <span className="block text-[11px] text-slate-500">
                        {r.inward.no}
                        {r.piece.parcelNo ? ` · Bale No. ${r.piece.parcelNo}` : ''}
                      </span>
                    </button>
                  </li>
                )
              })}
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
                    <WorkFormView form={s.form} colourImages={db.colourImages} />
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
      {isCutting && cutEntries.length > 0 && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Cutting Summary Cards ({visibleCutEntries.length})
            </h2>
            {assignedMasters.length > 0 && (
              <Select
                value={masterFilter}
                onChange={(e) => setMasterFilter(e.target.value)}
                className="!min-h-9 w-48 text-xs"
              >
                <option value="all">All Cutting Masters ({cutEntries.length})</option>
                {assignedMasters.map((mName) => (
                  <option key={mName} value={mName}>
                    {mName}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <CuttingSummaryCards
            production={p}
            entries={visibleCutEntries}
            mode="cuttingMaster"
            onOpenEntry={multiCutting ? (ce) => setActiveCutEntryId(ce.id) : undefined}
          />
          <ProductionCuttingSummary production={p} />
        </div>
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
