import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { CameraCaptureModal, CameraIcon } from '../../components/CameraCaptureModal'
import { QuickAddFabricModal, QuickAddSupplierModal, QuickAddTransportModal } from '../../components/MasterQuickAddModals'
import { BackLink, CheckLine } from '../../components/shared'
import { ActionBar, Button, Card, Combo, cx, EmptyState, Field, Input, NumInput, PageTitle, Segmented, useRun } from '../../components/ui'
import { nextInwardNo, uid } from '../../data/api'
import { inwardDate, inwardFabricOfPiece, inwardUnit, pieceColour, pieceUnit, pieceUsed, withUsed } from '../../data/derived'
import { fmtDate, money, round2, round3, toNum, todayISO } from '../../data/format'
import { ensureMasters } from '../../data/mastersSeed'
import { supplierTransportsList } from '../../data/purchaseStats'
import { useData } from '../../data/store'
import type { FabricMaster, Inward, Measure, PieceType, SupplierMaster, TransportMaster } from '../../data/types'

type MasterPrompt =
  | { kind: 'supplier'; name: string }
  | { kind: 'transport'; name: string }
  | { kind: 'fabric'; name: string; rowId: string }

interface SaveOverrides {
  supplier?: string
  supplierLocation?: string
  transport?: string
  fabrics?: Record<string, { name?: string; price?: string; gsm?: string; width?: string; image?: string }>
}

interface EntryRow {
  id: string
  existingId?: string
  usedQty?: number
  fabricId: string
  fabricName: string
  price: string
  gsm: string
  width: string
  colour: string
  image?: string
  type: PieceType
  unit: Measure
  pcsCount: string
  qty: string
  parcelNo: string
  altQty?: number
  altMeasure?: Measure
  remarks: string
}

const parsePcsCount = (raw: string): number => {
  const n = Math.round(parseFloat(raw.trim()))
  return Number.isFinite(n) && n >= 1 ? n : 1
}

const fmtClean = (n: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(round3(n))

const parsePastedWeights = (raw: string): number[] =>
  raw
    .split(/[\s,;|\t\n]+/)
    .map((s) => parseFloat(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0)
    .map((n) => round3(n))

function makeBlankRow(unit: Measure, from?: Partial<EntryRow>): EntryRow {
  return {
    id: uid(),
    fabricId: uid(),
    fabricName: from?.fabricName ?? '',
    price: from?.price ?? '',
    gsm: from?.gsm ?? '',
    width: from?.width ?? '',
    colour: from?.colour ?? '',
    image: from?.image,
    type: from?.type ?? 'Roll',
    unit: from?.unit ?? unit,
    pcsCount: from?.pcsCount || '1',
    qty: '',
    parcelNo: '',
    remarks: '',
  }
}

function buildInitialRows(existing: Inward | undefined, defaultUnit: Measure): EntryRow[] {
  if (!existing?.pieces?.length) {
    const firstFab = existing?.fabrics?.[0]
    return [
      makeBlankRow(defaultUnit, {
        fabricId: firstFab?.id || uid(),
        fabricName: firstFab?.name ?? existing?.fabric ?? '',
        price: firstFab?.price ? String(firstFab.price) : '',
        gsm: firstFab?.gsm ?? '',
        width: firstFab?.width ?? '',
        colour: firstFab?.colour ?? '',
        image: firstFab?.image,
      }),
    ]
  }
  const rows: EntryRow[] = existing.pieces.map((p) => {
    const fab = inwardFabricOfPiece(existing, p)
    return {
      id: p.id,
      existingId: p.id,
      usedQty: pieceUsed(p),
      fabricId: p.fabricId ?? fab.id,
      fabricName: fab.name ?? '',
      price: fab.price ? String(fab.price) : '',
      gsm: fab.gsm ?? '',
      width: fab.width ?? '',
      colour: pieceColour(existing, p) || fab.colour?.trim() || '',
      image: fab.image,
      type: p.type,
      unit: pieceUnit(existing, p),
      pcsCount: String(Math.max(1, Math.round(p.pcsCount ?? 1))),
      qty: p.qty ? String(round3(p.qty)) : '',
      parcelNo: p.parcelNo ?? '',
      altQty: p.altQty,
      altMeasure: p.altMeasure,
      remarks: p.remarks ?? '',
    }
  })
  const last = rows[rows.length - 1]
  rows.push(makeBlankRow(last?.unit ?? defaultUnit, last))
  return rows
}

const cellInputCls =
  '!min-h-8 h-8 w-full !rounded-none !border-0 !bg-transparent !px-2 !text-xs !shadow-none focus:!bg-indigo-50/50 focus:!ring-1 focus:!ring-inset focus:!ring-indigo-400'

export default function InwardNew() {
  const { id } = useParams()
  const { db, addInward, updateInward, saveColourImage, markPurchaseOrderReceived, linkTransportToSupplier } = useData()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const run = useRun()

  const existing = id ? db.inwards.find((i) => i.id === id) : undefined
  const poId = !existing ? searchParams.get('poId') : null
  const sourcePo = poId ? ensureMasters(db.masters).purchaseOrders?.find((p) => p.id === poId) : undefined
  const poUnit: Measure = sourcePo?.items[0]?.unit ?? 'kg'
  const poTotalQty = sourcePo ? round3(sourcePo.items.filter((x) => x.unit === poUnit).reduce((s, x) => s + x.qty, 0)) : 0
  const existingUnit = existing ? inwardUnit(existing) : poUnit
  const anyPieceUsed = existing ? existing.pieces.some((p) => pieceUsed(p) > 0.004 || Boolean(p.usedIn)) : false

  const [f, setF] = useState(() =>
    existing
      ? {
          grd: inwardDate(existing),
          no: existing.no,
          supplier: existing.supplier,
          supplierLocation: existing.supplierLocation ?? existing.location ?? '',
          transport: existing.transport ?? '',
          transportFreight: existing.transportFreight != null && existing.transportFreight > 0 ? String(existing.transportFreight) : '',
          transportFreightPaid: existing.transportFreightPaid ? 'yes' : 'no',
          lrNo: existing.lrNo ?? '',
          lot: existing.lot != null ? String(existing.lot) : existing.bags != null ? String(existing.bags) : '',
          billNo: existing.billNo ?? '',
          billDate: existing.billDate || inwardDate(existing),
          billAmount: existing.billAmount ? String(existing.billAmount) : '',
          billQty: existing.billQty ? String(existing.billQty) : '',
          billUnit: existingUnit,
        }
      : {
          grd: todayISO(),
          no: nextInwardNo(db),
          supplier: sourcePo?.supplierName ?? '',
          supplierLocation: sourcePo?.supplierLocation ?? '',
          transport: sourcePo?.transportName ?? '',
          transportFreight: '',
          transportFreightPaid: 'no',
          lrNo: '',
          lot: '',
          billNo: '',
          billDate: todayISO(),
          billAmount: '',
          billQty: poTotalQty > 0 ? String(poTotalQty) : '',
          billUnit: poUnit,
        },
  )

  const [rows, setRows] = useState<EntryRow[]>(() => {
    if (!existing && sourcePo?.items.length) {
      const poRows: EntryRow[] = sourcePo.items.map((item) => ({
        id: uid(),
        fabricId: uid(),
        fabricName: item.fabricName,
        price: item.rate ? String(item.rate) : '',
        gsm: item.gsm ?? '',
        width: item.width ?? '',
        colour: item.colour ?? '',
        image: item.image,
        type: 'Roll',
        unit: item.unit,
        pcsCount: '1',
        qty: String(item.qty),
        parcelNo: '',
        remarks: `PO ${sourcePo.poNo}`,
      }))
      const last = poRows[poRows.length - 1]
      poRows.push(makeBlankRow(last.unit, last))
      return poRows
    }
    return buildInitialRows(existing, existingUnit)
  })

  const [showSpecs, setShowSpecs] = useState(() => Boolean(existing?.fabrics?.some((x) => x.gsm?.trim() || x.width?.trim())))
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [photoMenuRowId, setPhotoMenuRowId] = useState<string | null>(null)
  const [previewImg, setPreviewImg] = useState<{ src: string; alt: string } | null>(null)
  const [cameraRowId, setCameraRowId] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [standalonePrompt, setStandalonePrompt] = useState<MasterPrompt | null>(null)
  const [saveQueue, setSaveQueue] = useState<{ items: MasterPrompt[]; index: number; openPrint: boolean; overrides: SaveOverrides } | null>(null)

  const baleRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const qtyRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const focusNext = useRef<{ rowId: string; field: 'bale' | 'qty' } | null>(null)

  const masters = ensureMasters(db.masters)
  const findSupplier = (name: string) => {
    const k = name.trim().toLowerCase()
    return k ? masters.suppliers.find((s) => s.name.trim().toLowerCase() === k) : undefined
  }
  const findTransport = (name: string) => {
    const k = name.trim().toLowerCase()
    return k ? masters.transports.find((t) => t.name.trim().toLowerCase() === k) : undefined
  }
  const findFabric = (name: string) => {
    const k = name.trim().toLowerCase()
    return k ? masters.fabrics.find((x) => x.name.trim().toLowerCase() === k) : undefined
  }

  useEffect(() => {
    if (!focusNext.current) return
    const { rowId, field } = focusNext.current
    const el = field === 'bale' ? baleRefs.current[rowId] : qtyRefs.current[rowId]
    if (el) {
      el.focus()
      focusNext.current = null
    }
  }, [rows])

  useEffect(() => {
    if (!photoMenuRowId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPhotoMenuRowId(null)
    }
    const onClick = () => setPhotoMenuRowId(null)
    window.addEventListener('keydown', onKey)
    window.addEventListener('click', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('click', onClick)
    }
  }, [photoMenuRowId])

  useEffect(() => {
    if (!previewImg) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewImg(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [previewImg])

  if (id && !existing) {
    return (
      <>
        <BackLink to="/inward" label="Inward" />
        <EmptyState title="Inward not found" />
      </>
    )
  }

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((prev) => {
      const next = { ...prev, [k]: v }
      if (k === 'supplier') {
        const supName = String(v).trim()
        const supKey = supName.toLowerCase()
        const matched = findSupplier(supName)
        const pastBills = supKey
          ? [...db.inwards]
              .filter((i) => i.kind !== 'balanceReturn' && i.supplier.trim().toLowerCase() === supKey)
              .sort((a, b) => inwardDate(b).localeCompare(inwardDate(a)) || b.createdAt.localeCompare(a.createdAt))
          : []
        const latestBill = pastBills[0]
        const supTrs = supKey ? supplierTransportsList(matched, db.inwards, supName) : []

        if (matched || latestBill) {
          const autoLoc = (matched?.city || latestBill?.supplierLocation || latestBill?.location || '').trim()
          if (autoLoc) next.supplierLocation = autoLoc

          if (supTrs.length === 1) {
            next.transport = supTrs[0]
            const trMaster = findTransport(supTrs[0])
            if (trMaster?.fixedParcelRate?.trim() && !prev.transportFreight.trim()) {
              next.transportFreight = trMaster.fixedParcelRate.trim()
            } else if (latestBill?.transportFreight && latestBill.transportFreight > 0 && !prev.transportFreight.trim()) {
              next.transportFreight = String(latestBill.transportFreight)
            }
          } else if (supTrs.length > 1) {
            const curMatch = supTrs.some((t) => t.toLowerCase() === prev.transport.trim().toLowerCase())
            if (!curMatch) next.transport = ''
          }
        }
      } else if (k === 'transport') {
        const trMaster = findTransport(String(v))
        if (trMaster?.fixedParcelRate?.trim() && !prev.transportFreight.trim()) {
          next.transportFreight = trMaster.fixedParcelRate.trim()
        }
      }
      return next
    })
    setErrors((e) => ({ ...e, [k]: '' }))
    if (k === 'billUnit' && !existing) {
      const nextUnit = v as Measure
      setRows((prev) =>
        prev.map((r) => (!r.qty.trim() && !(r.usedQty && r.usedQty > 0.004) ? { ...r, unit: nextUnit } : r)),
      )
    }
  }

  const updateRow = (rowId: string, patch: Partial<EntryRow>, opts?: { skipTrailing?: boolean }) => {
    setRows((prev) => {
      const targetRow = prev.find((r) => r.id === rowId)
      const matchedFab = patch.fabricName !== undefined ? findFabric(patch.fabricName) : undefined
      const resolvedFabricName = patch.fabricName ?? targetRow?.fabricName ?? ''
      const fabKey = resolvedFabricName.trim().toLowerCase()

      let next = prev.map((r, idx) => {
        if (r.id !== rowId) {
          // Smart photo sharing: setting a photo applies to same-fabric rows that don't have one yet
          if (patch.image && fabKey && r.fabricName.trim().toLowerCase() === fabKey && !r.image) {
            return { ...r, image: patch.image }
          }
          // When filling Row N left-to-right (entering Rate/Type/Unit/PCS/Fabric after Qty spawned the blank trailing row),
          // keep that trailing blank row in sync so the next bale inherits all values automatically.
          const isTrailingBlankAfterEdited =
            idx === prev.length - 1 &&
            prev[idx - 1]?.id === rowId &&
            !r.qty.trim() &&
            !r.parcelNo.trim() &&
            !r.existingId
          if (isTrailingBlankAfterEdited) {
            return {
              ...r,
              ...(patch.fabricName !== undefined ? { fabricName: patch.fabricName } : {}),
              ...(patch.price !== undefined ? { price: patch.price } : {}),
              ...(patch.gsm !== undefined ? { gsm: patch.gsm } : {}),
              ...(patch.width !== undefined ? { width: patch.width } : {}),
              ...(patch.image !== undefined ? { image: patch.image } : {}),
              ...(patch.type !== undefined ? { type: patch.type } : {}),
              ...(patch.unit !== undefined ? { unit: patch.unit } : {}),
              ...(patch.pcsCount !== undefined ? { pcsCount: patch.pcsCount } : {}),
              ...(matchedFab && patch.fabricName !== undefined
                ? {
                    ...(!r.price.trim() && matchedFab.purchaseRate > 0 ? { price: String(matchedFab.purchaseRate) } : {}),
                    ...(!r.gsm.trim() && matchedFab.gsm.trim() ? { gsm: matchedFab.gsm.trim() } : {}),
                    ...(!r.width.trim() && matchedFab.width.trim() ? { width: matchedFab.width.trim() } : {}),
                    ...(!r.image && matchedFab.image ? { image: matchedFab.image } : {}),
                  }
                : {}),
            }
          }
          return r
        }
        const updated: EntryRow = { ...r, ...patch }
        if (patch.fabricName !== undefined && matchedFab) {
          if (!r.price.trim() && matchedFab.purchaseRate > 0) updated.price = String(matchedFab.purchaseRate)
          if (!r.gsm.trim() && matchedFab.gsm.trim()) updated.gsm = matchedFab.gsm.trim()
          if (!r.width.trim() && matchedFab.width.trim()) updated.width = matchedFab.width.trim()
          if (!r.image && matchedFab.image) updated.image = matchedFab.image
        }
        // When selecting a fabric on a row that has no photo yet, inherit from another row with the same fabric
        if (patch.fabricName !== undefined && !updated.image && fabKey) {
          const siblingWithImg = prev.find((x) => x.id !== rowId && x.fabricName.trim().toLowerCase() === fabKey && x.image)
          if (siblingWithImg?.image) updated.image = siblingWithImg.image
        }
        return updated
      })

      if (!opts?.skipTrailing) {
        // Trim extra consecutive trailing blank rows (keep at most 1 blank row ready for input)
        while (
          next.length >= 2 &&
          !next[next.length - 1].qty.trim() &&
          !next[next.length - 1].parcelNo.trim() &&
          !next[next.length - 1].existingId &&
          !next[next.length - 2].qty.trim() &&
          !next[next.length - 2].parcelNo.trim() &&
          !next[next.length - 2].existingId
        ) {
          next = next.slice(0, -1)
        }
        // Auto-append a fresh row inheriting Fabric/Image/Rate/Type/Unit/PCS once user types a qty into the last row
        const last = next[next.length - 1]
        if (last && last.qty.trim() !== '') {
          next = [...next, makeBlankRow(last.unit, last)]
        }
      }
      return next
    })
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const addRow = (fromRow?: EntryRow) => {
    const src = fromRow ?? rows[rows.length - 1]
    const nextRow = makeBlankRow(src?.unit ?? f.billUnit, src)
    focusNext.current = { rowId: nextRow.id, field: 'bale' }
    setRows((prev) => [...prev, nextRow])
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const removeRow = (rowId: string) => {
    setRows((prev) => {
      if (prev.length <= 1) return [makeBlankRow(f.billUnit)]
      const target = prev.find((r) => r.id === rowId)
      if (target?.usedQty && target.usedQty > 0.004) return prev
      return prev.filter((r) => r.id !== rowId)
    })
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const applyImageToRow = (rowId: string, dataUrl: string) => {
    const target = rows.find((r) => r.id === rowId)
    updateRow(rowId, { image: dataUrl }, { skipTrailing: true })
    const colourKey = target?.colour.trim().toLowerCase()
    if (target && colourKey) saveColourImage(target.colour, dataUrl)
  }

  const removeImageFromRow = (rowId: string) => {
    const target = rows.find((r) => r.id === rowId)
    setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, image: undefined } : r)))
    const colourKey = target?.colour.trim().toLowerCase()
    if (target && colourKey) saveColourImage(target.colour, '')
  }

  const onImageFilePick = (rowId: string, file: File | undefined) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        applyImageToRow(rowId, reader.result)
      }
    }
    reader.readAsDataURL(file)
  }

  const applyPasteWeights = () => {
    const weights = parsePastedWeights(pasteText)
    if (weights.length === 0) return
    setRows((prev) => {
      const template = [...prev].reverse().find((r) => r.fabricName.trim() || r.qty.trim()) ?? prev[prev.length - 1]
      const nonEmpty = prev.filter((r) => r.qty.trim() !== '' || Boolean(r.existingId) || r.parcelNo.trim() !== '')
      const created: EntryRow[] = weights.map((w) => ({
        ...makeBlankRow(template?.unit ?? f.billUnit, template),
        qty: String(w),
      }))
      const last = created[created.length - 1]
      return [...nonEmpty, ...created, makeBlankRow(last.unit, last)]
    })
    setPasteText('')
    setPasteOpen(false)
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const u = f.billUnit === 'kg' ? 'kg' : 'm'
  const isTrailingBlankRow = (r: EntryRow, idx: number) =>
    idx === rows.length - 1 && !r.qty.trim() && !r.parcelNo.trim() && !r.existingId

  const validRows = rows.filter((r) => toNum(r.qty) > 0)
  const totalPhysicalPcs = validRows.reduce((s, r) => s + parsePcsCount(r.pcsCount), 0)
  const distinctFabrics = new Set(validRows.map((r) => r.fabricName.trim().toLowerCase()).filter(Boolean))
  const overallKg = round3(rows.reduce((s, r) => (r.unit === 'kg' ? s + Math.max(0, toNum(r.qty)) : s), 0))
  const overallM = round3(rows.reduce((s, r) => (r.unit === 'm' ? s + Math.max(0, toNum(r.qty)) : s), 0))
  const billCompareTotal = f.billUnit === 'kg' ? overallKg : overallM

  const totalValue = round2(validRows.reduce((s, r) => s + toNum(r.qty) * toNum(r.price), 0))
  const billAmt = toNum(f.billAmount)
  const valueDiff = round2(totalValue - billAmt)

  const commitInward = (openPrint: boolean, overrides?: SaveOverrides) => {
    const resolvedSupplier = (overrides?.supplier ?? f.supplier).trim()
    const resolvedLocation = (overrides?.supplierLocation ?? f.supplierLocation).trim()
    const resolvedTransport = (overrides?.transport ?? f.transport).trim()
    const resolvedRows = validRows.map((r) => {
      const fabOv = overrides?.fabrics?.[r.fabricName.trim().toLowerCase()]
      if (!fabOv) return r
      return {
        ...r,
        fabricName: fabOv.name ?? r.fabricName,
        price: fabOv.price !== undefined && !r.price.trim() ? fabOv.price : r.price,
        gsm: fabOv.gsm !== undefined && !r.gsm.trim() ? fabOv.gsm : r.gsm,
        width: fabOv.width !== undefined && !r.width.trim() ? fabOv.width : r.width,
        image: fabOv.image !== undefined && !r.image ? fabOv.image : r.image,
      }
    })

    // Deduplicate fabric specs across rows so 9 bales of the same fabric create 1 InwardFabric spec & 9 Pieces
    const fabricBySpec = new Map<string, { id: string; name: string; price: number; gsm?: string; width?: string; image?: string }>()
    const fabricIdByRow = new Map<string, string>()
    for (const r of resolvedRows) {
      const name = r.fabricName.trim()
      const price = toNum(r.price)
      const gsm = r.gsm.trim()
      const width = r.width.trim()
      const img = r.image || undefined
      const specKey = `${name.toLowerCase()}|${round2(price)}|${gsm.toLowerCase()}|${width.toLowerCase()}|${img ? img.slice(-24) : ''}`
      let entry = fabricBySpec.get(specKey)
      if (!entry) {
        entry = {
          id: r.fabricId || uid(),
          name,
          price,
          ...(gsm ? { gsm } : {}),
          ...(width ? { width } : {}),
          ...(img ? { image: img } : {}),
        }
        fabricBySpec.set(specKey, entry)
      }
      fabricIdByRow.set(r.id, entry.id)
    }

    let saved: Inward | null = null
    const payload = {
      grd: f.grd,
      no: f.no.trim(),
      supplier: resolvedSupplier,
      supplierLocation: resolvedLocation,
      transport: resolvedTransport,
      transportFreight: f.transportFreight.trim() ? round2(toNum(f.transportFreight)) : undefined,
      transportFreightPaid: f.transportFreightPaid === 'yes',
      lrNo: f.lrNo.trim(),
      lot: f.lot.trim() ? parseInt(f.lot, 10) : undefined,
      billNo: f.billNo.trim(),
      billDate: f.billDate,
      billAmount: billAmt,
      billUnit: f.billUnit,
      billQty: toNum(f.billQty),
      fabrics: [...fabricBySpec.values()],
      pieces: resolvedRows.map((r) => ({
        ...(r.existingId ? { id: r.existingId } : {}),
        fabricId: fabricIdByRow.get(r.id) ?? r.fabricId,
        type: r.type,
        qty: round3(toNum(r.qty)),
        ...(parsePcsCount(r.pcsCount) > 1 ? { pcsCount: parsePcsCount(r.pcsCount) } : {}),
        unit: r.unit,
        colour: r.colour.trim(),
        ...(r.parcelNo.trim() ? { parcelNo: r.parcelNo.trim() } : {}),
        ...(r.altQty && r.altQty > 0 ? { altQty: r.altQty, altMeasure: r.altMeasure } : {}),
        remarks: r.remarks.trim(),
      })),
    }
    const ok = run(
      () => {
        saved = existing ? updateInward(existing.id, payload) : addInward(payload)
        if (!existing && sourcePo && saved) {
          markPurchaseOrderReceived(sourcePo.id, (saved as Inward).id, (saved as Inward).no)
        }
      },
      existing
        ? `Inward ${f.no.trim()} updated ✓`
        : `Inward ${f.no.trim()} saved ✓ · ${totalPhysicalPcs} ${totalPhysicalPcs === 1 ? 'piece' : 'pieces'} (${resolvedRows.length} ${resolvedRows.length === 1 ? 'entry' : 'entries'})`,
    )
    if (ok && saved) {
      navigate(openPrint ? `/inward/${(saved as Inward).id}/packing-slip` : existing ? `/inward/${(saved as Inward).id}` : '/inward')
    }
  }

  const submit = (openPrint: boolean) => {
    const e: Record<string, string> = {}
    if (!f.grd.trim()) e.grd = 'Required'
    if (!f.no.trim()) e.no = 'Required'
    if (!f.supplier.trim()) e.supplier = 'Required'
    if (!(toNum(f.billQty) > 0)) e.billQty = 'Enter the bill quantity'

    const invalidRow = rows.some((r, idx) => {
      if (isTrailingBlankRow(r, idx)) return false
      return !(toNum(r.qty) > 0)
    })
    const missingFabric = validRows.find((r) => !r.fabricName.trim())

    if (validRows.length === 0) {
      e.pieces = 'Add at least one fabric row with quantity'
    } else if (missingFabric) {
      e.pieces = 'Enter Fabric Name for every entered row'
    } else if (invalidRow) {
      e.pieces = 'Every entered row must have quantity greater than 0 (delete unwanted blank rows)'
    }

    setErrors(e)
    if (Object.values(e).some(Boolean)) return

    // Prompt to save any new Supplier / Transport / Fabric Name to Masters
    const queue: MasterPrompt[] = []
    const matchedSupForCheck = findSupplier(f.supplier)
    const supTrsForCheck = supplierTransportsList(matchedSupForCheck, db.inwards, f.supplier)
    if (f.supplier.trim() && !matchedSupForCheck) {
      queue.push({ kind: 'supplier', name: f.supplier.trim() })
    }
    if (f.transport.trim()) {
      const inTransportMaster = !!findTransport(f.transport)
      const inSupplierList = supTrsForCheck.some((t) => t.toLowerCase() === f.transport.trim().toLowerCase())
      if (!inTransportMaster || (matchedSupForCheck && supTrsForCheck.length > 0 && !inSupplierList)) {
        queue.push({ kind: 'transport', name: f.transport.trim() })
      }
    }
    const seenFabs = new Set<string>()
    for (const r of validRows) {
      const fn = r.fabricName.trim()
      const fk = fn.toLowerCase()
      if (fn && !seenFabs.has(fk) && !findFabric(fn)) {
        seenFabs.add(fk)
        queue.push({ kind: 'fabric', name: fn, rowId: r.id })
      }
    }
    if (queue.length > 0) {
      setSaveQueue({ items: queue, index: 0, openPrint, overrides: {} })
      return
    }
    commitInward(openPrint)
  }

  const advanceSaveQueue = (nextOverrides?: SaveOverrides) => {
    if (!saveQueue) return
    const merged: SaveOverrides = {
      ...saveQueue.overrides,
      ...nextOverrides,
      fabrics: { ...(saveQueue.overrides.fabrics ?? {}), ...(nextOverrides?.fabrics ?? {}) },
    }
    const nextIdx = saveQueue.index + 1
    if (nextIdx >= saveQueue.items.length) {
      const openPrint = saveQueue.openPrint
      setSaveQueue(null)
      commitInward(openPrint, merged)
      return
    }
    setSaveQueue({ ...saveQueue, index: nextIdx, overrides: merged })
  }

  const applySupplierSaved = (saved: SupplierMaster, fromQueue: boolean) => {
    const loc = f.supplierLocation.trim() || saved.city.trim()
    const tr = f.transport.trim() || saved.transportName.trim()
    setF((prev) => ({
      ...prev,
      supplier: saved.name,
      supplierLocation: prev.supplierLocation.trim() || saved.city.trim(),
      transport: prev.transport.trim() || saved.transportName.trim(),
    }))
    if (fromQueue) {
      advanceSaveQueue({ supplier: saved.name, supplierLocation: loc, transport: tr })
    } else {
      setStandalonePrompt(null)
    }
  }

  const applyTransportSaved = (saved: TransportMaster, fromQueue: boolean) => {
    setF((prev) => ({ ...prev, transport: saved.name }))
    if (f.supplier.trim()) {
      linkTransportToSupplier(f.supplier.trim(), saved.name)
    }
    if (fromQueue) {
      advanceSaveQueue({ transport: saved.name })
    } else {
      setStandalonePrompt(null)
    }
  }

  const applyFabricSaved = (saved: FabricMaster, oldName: string, fromQueue: boolean) => {
    const oldKey = oldName.trim().toLowerCase()
    setRows((prev) =>
      prev.map((r) => {
        if (r.fabricName.trim().toLowerCase() !== oldKey) return r
        return {
          ...r,
          fabricName: saved.name,
          price: !r.price.trim() && saved.purchaseRate > 0 ? String(saved.purchaseRate) : r.price,
          gsm: !r.gsm.trim() && saved.gsm.trim() ? saved.gsm.trim() : r.gsm,
          width: !r.width.trim() && saved.width.trim() ? saved.width.trim() : r.width,
          image: !r.image && saved.image ? saved.image : r.image,
        }
      }),
    )
    if (fromQueue) {
      advanceSaveQueue({
        fabrics: {
          [oldKey]: {
            name: saved.name,
            ...(saved.purchaseRate > 0 ? { price: String(saved.purchaseRate) } : {}),
            ...(saved.gsm.trim() ? { gsm: saved.gsm.trim() } : {}),
            ...(saved.width.trim() ? { width: saved.width.trim() } : {}),
            ...(saved.image ? { image: saved.image } : {}),
          },
        },
      })
    } else {
      setStandalonePrompt(null)
    }
  }

  const activePrompt = saveQueue ? saveQueue.items[saveQueue.index] : standalonePrompt
  const activeFromQueue = !!saveQueue
  const activeSubtitle = saveQueue
    ? `Step ${saveQueue.index + 1} of ${saveQueue.items.length} — New ${activePrompt?.kind} entered in this inward. Save full details to ${activePrompt?.kind === 'supplier' ? 'Party Master' : activePrompt?.kind === 'transport' ? 'Transport Master' : 'Fabric Master'}.`
    : undefined
  const activeFabricRow =
    activePrompt?.kind === 'fabric'
      ? rows.find((r) => r.id === activePrompt.rowId) ?? rows.find((r) => r.fabricName.trim().toLowerCase() === activePrompt.name.toLowerCase())
      : undefined

  const matchedSupplier = findSupplier(f.supplier)
  const supplierTransports = supplierTransportsList(matchedSupplier, db.inwards, f.supplier)
  const isNewSupplier = !!f.supplier.trim() && !matchedSupplier
  const isTransportLinkedToSup =
    !f.transport.trim() ||
    !matchedSupplier ||
    supplierTransports.length === 0 ||
    supplierTransports.some((t) => t.toLowerCase() === f.transport.trim().toLowerCase())
  const isNewTransport = !!f.transport.trim() && (!findTransport(f.transport) || !isTransportLinkedToSup)

  const suppliers = withUsed(
    [],
    [...masters.suppliers.map((s) => s.name), ...db.inwards.filter((i) => i.kind !== 'balanceReturn').map((i) => i.supplier)],
  )
  const locations = withUsed(
    [],
    [...masters.suppliers.map((s) => s.city), ...db.inwards.map((i) => i.supplierLocation ?? i.location)],
  )
  const allTransports = withUsed(
    [],
    [...masters.transports.map((t) => t.name), ...db.inwards.map((i) => i.transport)],
  )
  const transports = supplierTransports.length > 0 && (matchedSupplier || f.supplier.trim()) ? supplierTransports : allTransports
  const knownFabrics = withUsed(
    [],
    [
      ...masters.fabrics.map((x) => x.name),
      ...db.inwards.flatMap((i) => (i.fabrics ?? []).map((x) => x.name)),
      ...db.inwards.map((i) => i.fabric),
      ...db.styles.map((s) => s.fabric),
    ],
  )
  const colourImages = db.colourImages ?? {}
  const newFabricsCount = new Set(
    validRows
      .map((r) => r.fabricName.trim())
      .filter((fn) => fn && !findFabric(fn))
      .map((fn) => fn.toLowerCase()),
  ).size

  return (
    <>
      <BackLink to={existing ? `/inward/${existing.id}` : '/inward'} label={existing ? existing.no : 'Inward'} />
      <PageTitle
        title={existing ? `Edit ${existing.no}` : 'New Inward'}
        sub={existing ? `${existing.supplier} · GRD ${fmtDate(inwardDate(existing))}` : 'Fabric bought · Invoice-Style Roll & Lump Entry'}
      />

      {/* 1. Bill & transport details */}
      <Card title="Bill & transport details">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Goods Received Date (GRD)" required error={errors.grd}>
            <Input type="date" value={f.grd} onChange={(e) => set('grd', e.target.value)} />
          </Field>
          <Field label="Inward No" required error={errors.no}>
            <Input value={f.no} onChange={(e) => set('no', e.target.value)} />
          </Field>
          <Field label="Supplier Name" required error={errors.supplier}>
            <Combo
              value={f.supplier}
              options={suppliers}
              onValue={(v) => set('supplier', v)}
              placeholder="e.g. Tirupathi"
              addNewLabel="Party Master"
              onAddNew={(v) => setStandalonePrompt({ kind: 'supplier', name: v })}
            />
            {isNewSupplier && (
              <button
                type="button"
                onClick={() => setStandalonePrompt({ kind: 'supplier', name: f.supplier.trim() })}
                className="mt-1 text-left text-[11px] font-semibold text-indigo-700 hover:underline"
              >
                New supplier · Save full details →
              </button>
            )}
          </Field>
          <Field label="Supplier Location">
            <Combo value={f.supplierLocation} options={locations} onValue={(v) => set('supplierLocation', v)} placeholder="e.g. Tiruppur" />
          </Field>
          <Field label="Transport Name">
            <Combo
              value={f.transport}
              options={transports}
              onValue={(v) => set('transport', v)}
              placeholder={
                supplierTransports.length > 1
                  ? `Select from ${supplierTransports.length} transports…`
                  : 'e.g. VRL Logistics'
              }
              addNewLabel={matchedSupplier ? `Transport Master (${matchedSupplier.name})` : 'Transport Master'}
              onAddNew={(v) => setStandalonePrompt({ kind: 'transport', name: v })}
            />
            {f.supplier.trim() && supplierTransports.length > 0 && !isNewTransport && (
              <span className={cx('mt-1 block text-[11px]', supplierTransports.length === 1 ? 'text-emerald-700' : 'text-slate-500')}>
                {supplierTransports.length === 1 ? (
                  <>
                    Auto-filled for <b>{matchedSupplier?.name ?? f.supplier.trim()}</b>
                  </>
                ) : (
                  <>
                    Choose from {supplierTransports.length} transports for <b>{matchedSupplier?.name ?? f.supplier.trim()}</b>
                  </>
                )}
              </span>
            )}
            {isNewTransport && (
              <button
                type="button"
                onClick={() => setStandalonePrompt({ kind: 'transport', name: f.transport.trim() })}
                className="mt-1 text-left text-[11px] font-semibold text-indigo-700 hover:underline"
              >
                {matchedSupplier
                  ? `New transport for ${matchedSupplier.name} · Save full details →`
                  : 'New transport · Save full details →'}
              </button>
            )}
          </Field>
          <Field label="LR No">
            <Input value={f.lrNo} onChange={(e) => set('lrNo', e.target.value)} placeholder="e.g. LR 44812" />
          </Field>
          <Field label="LOT (parcels)">
            <NumInput inputMode="numeric" value={f.lot} onValue={(v) => set('lot', v.replace('.', ''))} placeholder="e.g. 6" />
          </Field>
          <Field label="Bill No">
            <Input value={f.billNo} onChange={(e) => set('billNo', e.target.value)} />
          </Field>
          <Field label="Bill Date">
            <Input type="date" value={f.billDate} onChange={(e) => set('billDate', e.target.value)} />
          </Field>
          <Field label="Bill Amount (₹)">
            <NumInput value={f.billAmount} onValue={(v) => set('billAmount', v)} placeholder="e.g. 55800" />
          </Field>
          <Field label="Bill Quantity" required error={errors.billQty} className="sm:col-span-2">
            <div className="flex gap-2">
              <NumInput value={f.billQty} onValue={(v) => set('billQty', v)} placeholder="e.g. 310" className="min-w-0 flex-1" />
              <Segmented
                value={f.billUnit}
                onChange={(v) => {
                  if (anyPieceUsed && v !== f.billUnit) return
                  set('billUnit', v)
                }}
                options={[
                  { value: 'kg', label: 'Kgs' },
                  { value: 'm', label: 'Meters' },
                ]}
              />
            </div>
          </Field>
          <Field label="Transport Freight (₹)" className="sm:col-span-2">
            <div className="flex items-center gap-2">
              <NumInput
                value={f.transportFreight}
                onValue={(v) => set('transportFreight', v)}
                placeholder="e.g. 1200"
                className="min-w-0 flex-1"
              />
              <div className="shrink-0">
                <Segmented
                  value={f.transportFreightPaid}
                  onChange={(v) => set('transportFreightPaid', v)}
                  options={[
                    { value: 'yes', label: 'Yes' },
                    { value: 'no', label: 'No' },
                  ]}
                />
              </div>
            </div>
            <span className="mt-1 block text-[11px] text-slate-500">
              Payment done? <b>{f.transportFreightPaid === 'yes' ? 'Yes · Paid' : 'No · Pending'}</b>
            </span>
          </Field>
        </div>
      </Card>

      {/* 2. Smart Compact Invoice Table */}
      <Card
        className="mt-4"
        title="Invoice details"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSpecs((v) => !v)}
              className={cx(
                'min-h-8 rounded-lg border px-2.5 text-xs font-semibold transition',
                showSpecs
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
              )}
            >
              {showSpecs ? 'Hide GSM / Width' : '+ GSM / Width'}
            </button>
            <Button
              variant="secondary"
              className="!min-h-8 !px-2.5 text-xs font-semibold"
              onClick={() => setPasteOpen((v) => !v)}
            >
              {pasteOpen ? 'Close Paste' : 'Paste Qty'}
            </Button>
            <Button variant="secondary" className="!min-h-8 !px-3 text-xs font-semibold" onClick={() => addRow()}>
              + Add Row
            </Button>
          </div>
        }
      >
        {pasteOpen && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/60 p-2.5">
            <Input
              value={pasteText}
              placeholder="Paste quantities separated by spaces/commas/lines: 195.2, 192.8, 188.8, 206.2"
              onChange={(e) => setPasteText(e.target.value)}
              className="!min-h-8 h-8 flex-1 text-xs"
            />
            <Button className="!min-h-8 h-8 px-3 text-xs" onClick={applyPasteWeights}>
              Add Rows
            </Button>
          </div>
        )}

        <div className="overflow-x-auto lg:overflow-visible rounded-lg border border-slate-300 bg-white">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs lg:min-w-0">
            <thead className="border-b border-slate-300 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              <tr className="whitespace-nowrap">
                <th className="w-9 border-r border-slate-200 px-1.5 py-2 text-center">#</th>
                <th className="w-12 border-r border-slate-200 px-1 py-2 text-center">Photo</th>
                <th className="w-24 min-w-[88px] border-r border-slate-200 px-2 py-2">Bale No</th>
                <th className="min-w-44 border-r border-slate-200 px-2 py-2">
                  Fabric Name <span className="text-red-600">*</span>
                </th>
                {showSpecs && (
                  <>
                    <th className="w-14 border-r border-slate-200 px-1.5 py-2">GSM</th>
                    <th className="w-14 border-r border-slate-200 px-1.5 py-2">Width</th>
                  </>
                )}
                <th className="w-20 border-r border-slate-200 px-1.5 py-2 text-center">Type</th>
                <th className="w-16 border-r border-slate-200 px-1.5 py-2 text-center">Unit</th>
                <th className="w-12 border-r border-slate-200 px-1 py-2 text-center" title="Number of lumps/rolls combined in this row">
                  Pcs
                </th>
                <th className="w-24 border-r border-slate-200 px-2 py-2 text-right">Quantity</th>
                <th className="w-20 border-r border-slate-200 px-2 py-2 text-right">Rate (₹)</th>
                <th className="w-24 border-r border-slate-200 px-2 py-2 text-right">Amount (₹)</th>
                <th className="w-8 px-1 py-2 text-center" aria-label="Delete" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r, idx) => {
                const rowUsed = (r.usedQty ?? 0) > 0.004
                const qtyVal = toNum(r.qty)
                const rateVal = toNum(r.price)
                const rowAmt = round2(qtyVal * rateVal)
                const trailing = isTrailingBlankRow(r, idx)
                const invalidQty = !!errors.pieces && !trailing && !(qtyVal > 0)
                const invalidFab = !!errors.pieces && qtyVal > 0 && !r.fabricName.trim()
                const colourKey = r.colour.trim().toLowerCase()
                const savedImg = r.image || (colourKey ? colourImages[colourKey] : undefined)
                const menuOpen = photoMenuRowId === r.id

                return (
                  <tr
                    key={r.id}
                    className={cx(
                      invalidQty || invalidFab ? 'bg-red-50/40' : 'hover:bg-slate-50/60',
                      rowUsed && 'bg-amber-50/30',
                    )}
                  >
                    <td className="border-r border-slate-200 px-1.5 py-1 text-center font-semibold text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>

                    {/* Smart compact Photo cell */}
                    <td className="relative border-r border-slate-200 px-1 py-1 text-center">
                      <button
                        type="button"
                        aria-label={`Cloth photo for row ${idx + 1}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          setPhotoMenuRowId(menuOpen ? null : r.id)
                        }}
                        title={savedImg ? 'Click to view, change, or capture photo' : 'Add cloth photo (Upload / Camera)'}
                        className={cx(
                          'mx-auto flex size-7 items-center justify-center overflow-hidden rounded-md border transition',
                          savedImg
                            ? 'border-slate-300 bg-white hover:ring-2 hover:ring-indigo-300'
                            : 'border-dashed border-slate-300 bg-slate-50 text-slate-400 hover:border-indigo-400 hover:text-indigo-600',
                        )}
                      >
                        {savedImg ? (
                          <img src={savedImg} alt={`Cloth row ${idx + 1}`} className="size-full object-cover" />
                        ) : (
                          <CameraIcon className="size-3.5" />
                        )}
                      </button>

                      {menuOpen && (
                        <>
                          <div className="fixed inset-0 z-40 bg-slate-900/20" onClick={() => setPhotoMenuRowId(null)} />
                          <div
                            role="dialog"
                            aria-label={`Photo options for row ${idx + 1}`}
                            onClick={(e) => e.stopPropagation()}
                            className="fixed left-1/2 top-1/2 z-50 w-56 -translate-x-1/2 -translate-y-1/2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xl"
                          >
                            <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-800">
                              <span className="truncate">{r.fabricName.trim() || `Row ${idx + 1} Photo`}</span>
                              <button
                                type="button"
                                onClick={() => setPhotoMenuRowId(null)}
                                className="rounded px-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              >
                                ×
                              </button>
                            </div>
                            {savedImg && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewImg({ src: savedImg, alt: r.fabricName.trim() || `Row ${idx + 1}` })
                                  setPhotoMenuRowId(null)
                                }}
                                className="mb-2 block w-full overflow-hidden rounded-lg border border-slate-200"
                                title="Click to enlarge"
                              >
                                <img src={savedImg} alt="Preview" className="h-28 w-full object-cover" />
                              </button>
                            )}
                            <div className="flex flex-col gap-1.5">
                              <label className="flex cursor-pointer items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="sr-only"
                                  onChange={(e) => {
                                    onImageFilePick(r.id, e.target.files?.[0])
                                    e.target.value = ''
                                    setPhotoMenuRowId(null)
                                  }}
                                />
                                {savedImg ? 'Upload / Replace' : 'Upload Photo'}
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  setPhotoMenuRowId(null)
                                  setCameraRowId(r.id)
                                }}
                                className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                <CameraIcon className="size-3.5" />
                                Live Camera
                              </button>
                              {savedImg && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    removeImageFromRow(r.id)
                                    setPhotoMenuRowId(null)
                                  }}
                                  className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                                >
                                  Remove Photo
                                </button>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </td>

                    {/* Bale / Case No */}
                    <td className="border-r border-slate-200 p-0">
                      <Input
                        ref={(el) => {
                          baleRefs.current[r.id] = el
                        }}
                        aria-label={`Row ${idx + 1} Bale No`}
                        value={r.parcelNo}
                        placeholder="e.g. 5402"
                        onChange={(e) => updateRow(r.id, { parcelNo: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            qtyRefs.current[r.id]?.focus()
                          }
                        }}
                        className={`${cellInputCls} font-mono font-medium`}
                      />
                    </td>

                    {/* Fabric Name */}
                    <td className="border-r border-slate-200 p-0">
                      <Combo
                        aria-label={`Row ${idx + 1} Fabric Name`}
                        value={r.fabricName}
                        options={knownFabrics}
                        placeholder="e.g. MINI LACHKA"
                        onValue={(v) => updateRow(r.id, { fabricName: v })}
                        addNewLabel="Fabric Master"
                        onAddNew={(v) => setStandalonePrompt({ kind: 'fabric', name: v, rowId: r.id })}
                        className={`${cellInputCls} !pr-8 font-semibold`}
                      />
                    </td>

                    {/* Optional GSM & Width */}
                    {showSpecs && (
                      <>
                        <td className="border-r border-slate-200 p-0">
                          <Input
                            aria-label={`Row ${idx + 1} GSM`}
                            value={r.gsm}
                            placeholder="220"
                            onChange={(e) => updateRow(r.id, { gsm: e.target.value })}
                            className={cellInputCls}
                          />
                        </td>
                        <td className="border-r border-slate-200 p-0">
                          <Input
                            aria-label={`Row ${idx + 1} Width`}
                            value={r.width}
                            placeholder='58"'
                            onChange={(e) => updateRow(r.id, { width: e.target.value })}
                            className={cellInputCls}
                          />
                        </td>
                      </>
                    )}

                    {/* Type: Roll / Lump */}
                    <td className="border-r border-slate-200 p-0">
                      <select
                        aria-label={`Row ${idx + 1} Type`}
                        value={r.type}
                        disabled={rowUsed}
                        onChange={(e) => updateRow(r.id, { type: e.target.value as PieceType })}
                        className="h-8 w-full bg-transparent px-1.5 text-center text-xs font-semibold text-slate-700 focus:bg-indigo-50/50 focus:outline-none disabled:opacity-50"
                      >
                        <option value="Roll">Roll</option>
                        <option value="Lump">Lump</option>
                      </select>
                    </td>

                    {/* Unit: KG / MTR */}
                    <td className="border-r border-slate-200 p-0">
                      <select
                        aria-label={`Row ${idx + 1} Unit`}
                        value={r.unit}
                        disabled={rowUsed}
                        onChange={(e) => updateRow(r.id, { unit: e.target.value as Measure })}
                        className="h-8 w-full bg-transparent px-1 text-center text-xs font-bold text-slate-700 focus:bg-indigo-50/50 focus:outline-none disabled:opacity-50"
                      >
                        <option value="kg">KG</option>
                        <option value="m">MTR</option>
                      </select>
                    </td>

                    {/* PCS (number of lumps/rolls combined in this row) */}
                    <td className="border-r border-slate-200 p-0">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Row ${idx + 1} Pcs`}
                        value={r.pcsCount}
                        placeholder="1"
                        title="Number of lumps/rolls (1, 2, 3…)"
                        onChange={(e) => updateRow(r.id, { pcsCount: e.target.value.replace(/[^0-9]/g, '') })}
                        onBlur={() => {
                          if (!r.pcsCount.trim() || parsePcsCount(r.pcsCount) < 1) {
                            updateRow(r.id, { pcsCount: '1' }, { skipTrailing: true })
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            qtyRefs.current[r.id]?.focus()
                          }
                        }}
                        className="h-8 w-full bg-transparent px-1 text-center text-xs font-bold tabular-nums text-indigo-700 focus:bg-indigo-50/50 focus:outline-none"
                      />
                    </td>

                    {/* Quantity */}
                    <td className="border-r border-slate-200 p-0">
                      <NumInput
                        ref={(el) => {
                          qtyRefs.current[r.id] = el
                        }}
                        aria-label={`Row ${idx + 1} Quantity`}
                        value={r.qty}
                        placeholder="0"
                        enterKeyHint="next"
                        onValue={(v) => updateRow(r.id, { qty: v })}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowDown') {
                            const nextRow = rows[idx + 1]
                            if (nextRow) {
                              e.preventDefault()
                              qtyRefs.current[nextRow.id]?.focus()
                            }
                            return
                          }
                          if (e.key === 'ArrowUp') {
                            const prevRow = rows[idx - 1]
                            if (prevRow) {
                              e.preventDefault()
                              qtyRefs.current[prevRow.id]?.focus()
                            }
                            return
                          }
                          if (e.key !== 'Enter') return
                          e.preventDefault()
                          const nextRow = rows[idx + 1]
                          if (nextRow) {
                            const target = baleRefs.current[nextRow.id]
                            if (target) target.focus()
                            else focusNext.current = { rowId: nextRow.id, field: 'bale' }
                          } else if (e.currentTarget.value.trim() !== '') {
                            addRow(r)
                          }
                        }}
                        className={`${cellInputCls} text-right font-bold tabular-nums`}
                      />
                    </td>

                    {/* Rate */}
                    <td className="border-r border-slate-200 p-0">
                      <NumInput
                        aria-label={`Row ${idx + 1} Rate`}
                        value={r.price}
                        placeholder="0"
                        onValue={(v) => updateRow(r.id, { price: v })}
                        className={`${cellInputCls} text-right font-medium tabular-nums`}
                      />
                    </td>

                    {/* Amount (Qty × Rate) */}
                    <td className="border-r border-slate-200 px-2 py-1 text-right font-semibold tabular-nums text-slate-900">
                      {rowAmt > 0 ? money(rowAmt) : '—'}
                    </td>

                    {/* Delete */}
                    <td className="px-1 py-1 text-center">
                      <button
                        type="button"
                        aria-label={`Delete row ${idx + 1}`}
                        disabled={rows.length <= 1 || rowUsed}
                        onClick={() => removeRow(r.id)}
                        title={rowUsed ? 'Already used in production' : 'Remove row'}
                        className="mx-auto grid size-6 place-items-center rounded text-sm text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="border-t border-slate-300 bg-slate-50 text-xs font-bold text-slate-900">
              <tr>
                <td className="border-r border-slate-200 px-2 py-2" colSpan={showSpecs ? 8 : 6}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Total: {validRows.length} {validRows.length === 1 ? 'row / bale' : 'rows / bales'}
                      {newFabricsCount > 0 && (
                        <span className="ml-2 font-medium text-indigo-700">
                          · {newFabricsCount} new {newFabricsCount === 1 ? 'fabric' : 'fabrics'} (will prompt on save)
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] font-normal text-slate-500">
                      Enter copies photo, fabric, type, unit, PCS &amp; rate
                    </span>
                  </div>
                </td>
                <td className="border-r border-slate-200 px-1 py-2 text-center tabular-nums text-indigo-700">
                  {totalPhysicalPcs}
                </td>
                <td className="border-r border-slate-200 px-2 py-2 text-right tabular-nums">
                  {[
                    overallKg > 0 ? <div key="kg" className="text-emerald-700">{fmtClean(overallKg)} KG</div> : null,
                    overallM > 0 ? <div key="m" className="text-indigo-700">{fmtClean(overallM)} MTR</div> : null,
                    overallKg === 0 && overallM === 0 ? <span key="0">—</span> : null,
                  ]}
                </td>
                <td className="border-r border-slate-200 px-2 py-2 text-right text-slate-400">—</td>
                <td className="border-r border-slate-200 px-2 py-2 text-right tabular-nums">
                  {money(totalValue)}
                </td>
                <td className="px-1 py-2" />
              </tr>
            </tfoot>
          </table>
        </div>

        {errors.pieces && <p className="mt-3 text-sm font-medium text-red-600">{errors.pieces}</p>}

        {/* Bottom Overall Totals Summary (KG and MTR completely separate) */}
        <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200/70">
              <div className="text-xs font-medium text-slate-500">Total Fabrics / Rows</div>
              <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                {distinctFabrics.size}
                <span className="ml-1.5 text-xs font-medium text-slate-500">({validRows.length} rows)</span>
              </div>
            </div>
            <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200/70">
              <div className="text-xs font-medium text-slate-500">Total Lumps / Rolls</div>
              <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                {totalPhysicalPcs}
                {totalPhysicalPcs > validRows.length && (
                  <span className="ml-1.5 text-xs font-medium text-slate-500">({validRows.length} entries)</span>
                )}
              </div>
            </div>
            <div className="rounded-lg bg-white p-3 ring-1 ring-emerald-200/80">
              <div className="text-xs font-medium text-emerald-700">Overall KG Total</div>
              <div className="mt-0.5 text-lg font-bold text-emerald-700 tabular-nums">{fmtClean(overallKg)} KG</div>
            </div>
            <div className="rounded-lg bg-white p-3 ring-1 ring-indigo-200/80">
              <div className="text-xs font-medium text-indigo-700">Overall Meters Total</div>
              <div className="mt-0.5 text-lg font-bold text-indigo-700 tabular-nums">{fmtClean(overallM)} MTR</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
            <span className="text-slate-700">
              Bill comparison ({u.toUpperCase()}): <b>{fmtClean(billCompareTotal)} {u.toUpperCase()}</b> vs Bill{' '}
              <b>{fmtClean(toNum(f.billQty))} {u.toUpperCase()}</b>
            </span>
            <CheckLine total={billCompareTotal} bill={toNum(f.billQty)} measure={f.billUnit} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
            <span>
              Estimated Value <b className="text-slate-900">{money(totalValue)}</b>
              {billAmt > 0 && (
                <>
                  {' '}
                  vs Bill Amount <b>{money(billAmt)}</b>{' '}
                  <span className="text-xs text-slate-500">
                    ({valueDiff === 0 ? 'exact match' : `${valueDiff > 0 ? '+' : '−'}${money(Math.abs(valueDiff))} info only`})
                  </span>
                </>
              )}
            </span>
          </div>
        </div>
      </Card>

      <ActionBar>
        <Button size="lg" variant="secondary" onClick={() => submit(false)}>
          Save Inward
        </Button>
        <Button size="lg" onClick={() => submit(true)}>
          Save &amp; Print Packing Slip
        </Button>
      </ActionBar>

      {/* Lightbox preview for cloth photo */}
      {previewImg && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setPreviewImg(null)}
        >
          <div className="relative max-h-[90vh] max-w-2xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <img src={previewImg.src} alt={previewImg.alt} className="max-h-[80vh] w-auto rounded-xl object-contain" />
            <div className="flex items-center justify-between px-2 py-2 text-sm">
              <span className="font-semibold text-slate-900">{previewImg.alt}</span>
              <button
                type="button"
                onClick={() => setPreviewImg(null)}
                className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <QuickAddSupplierModal
        open={activePrompt?.kind === 'supplier'}
        subtitle={activeSubtitle}
        initial={
          activePrompt?.kind === 'supplier'
            ? {
                name: activePrompt.name,
                city: f.supplierLocation.trim(),
                transportName: f.transport.trim(),
              }
            : undefined
        }
        onClose={() => (activeFromQueue ? setSaveQueue(null) : setStandalonePrompt(null))}
        onSkip={activeFromQueue ? () => advanceSaveQueue() : undefined}
        onSaved={(saved) => applySupplierSaved(saved, activeFromQueue)}
      />

      <QuickAddTransportModal
        open={activePrompt?.kind === 'transport'}
        subtitle={activeSubtitle}
        supplierInfo={
          matchedSupplier
            ? {
                name: matchedSupplier.name,
                mobile: matchedSupplier.mobile,
                city: matchedSupplier.city || f.supplierLocation.trim(),
                gstNo: matchedSupplier.gstNo,
                address: matchedSupplier.address,
                category: matchedSupplier.category,
              }
            : f.supplier.trim()
              ? { name: f.supplier.trim(), city: f.supplierLocation.trim() }
              : undefined
        }
        initial={activePrompt?.kind === 'transport' ? { name: activePrompt.name } : undefined}
        onClose={() => (activeFromQueue ? setSaveQueue(null) : setStandalonePrompt(null))}
        onSkip={activeFromQueue ? () => advanceSaveQueue() : undefined}
        onSaved={(saved) => applyTransportSaved(saved, activeFromQueue)}
      />

      <QuickAddFabricModal
        open={activePrompt?.kind === 'fabric'}
        subtitle={activeSubtitle}
        initial={
          activePrompt?.kind === 'fabric'
            ? {
                name: activePrompt.name,
                supplierName: f.supplier.trim(),
                purchaseUnit: activeFabricRow?.unit === 'm' ? 'mtr' : 'kgs',
                purchaseRate: activeFabricRow?.price ?? '',
                gsm: activeFabricRow?.gsm ?? '',
                width: activeFabricRow?.width ?? '',
                image: activeFabricRow?.image ?? '',
              }
            : undefined
        }
        onClose={() => (activeFromQueue ? setSaveQueue(null) : setStandalonePrompt(null))}
        onSkip={activeFromQueue ? () => advanceSaveQueue() : undefined}
        onSaved={(saved) => activePrompt?.kind === 'fabric' && applyFabricSaved(saved, activePrompt.name, activeFromQueue)}
      />

      <CameraCaptureModal
        open={cameraRowId !== null}
        title="Capture Cloth Photo"
        onClose={() => setCameraRowId(null)}
        onCapture={(dataUrl) => {
          if (!cameraRowId) return
          applyImageToRow(cameraRowId, dataUrl)
        }}
      />
    </>
  )
}
