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
  | { kind: 'fabric'; name: string; groupId: string }

interface SaveOverrides {
  supplier?: string
  supplierLocation?: string
  transport?: string
  fabrics?: Record<string, { name?: string; price?: string; gsm?: string; width?: string; image?: string }>
}

interface RollRow {
  id: string
  existingId?: string
  usedQty?: number
  type: PieceType
  qty: string
  unit: Measure
  parcelNo: string
  altQty?: number
  altMeasure?: Measure
  remarks: string
}

interface ColourGroup {
  id: string
  fabricId: string
  fabricName: string
  price: string
  gsm: string
  width: string
  colour: string
  image?: string
  rolls: RollRow[]
}

const fmtClean = (n: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(round3(n))

const parsePastedWeights = (raw: string): number[] =>
  raw
    .split(/[\s,;|\t\n]+/)
    .map((s) => parseFloat(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0)
    .map((n) => round3(n))

function buildInitialGroups(existing: Inward | undefined, defaultUnit: Measure): ColourGroup[] {
  if (!existing?.pieces?.length) {
    const firstFab = existing?.fabrics?.[0]
    return [
      {
        id: uid(),
        fabricId: firstFab?.id || uid(),
        fabricName: firstFab?.name ?? existing?.fabric ?? '',
        price: firstFab?.price ? String(firstFab.price) : '',
        gsm: firstFab?.gsm ?? '',
        width: firstFab?.width ?? '',
        colour: firstFab?.colour ?? '',
        image: firstFab?.image,
        rolls: [{ id: uid(), type: 'Roll', qty: '', unit: defaultUnit, parcelNo: '', remarks: '' }],
      },
    ]
  }
  const groups: ColourGroup[] = []
  const byKey = new Map<string, ColourGroup>()
  for (const p of existing.pieces) {
    const fab = inwardFabricOfPiece(existing, p)
    const fabId = p.fabricId ?? fab.id
    const colourName = pieceColour(existing, p) || fab.colour?.trim() || ''
    const key = `${fabId}::${colourName.trim().toLowerCase()}`
    let g = byKey.get(key)
    if (!g) {
      g = {
        id: uid(),
        fabricId: fabId,
        fabricName: fab.name ?? '',
        price: fab.price ? String(fab.price) : '',
        gsm: fab.gsm ?? '',
        width: fab.width ?? '',
        colour: colourName,
        image: fab.image,
        rolls: [],
      }
      byKey.set(key, g)
      groups.push(g)
    }
    const unit = pieceUnit(existing, p)
    g.rolls.push({
      id: p.id,
      existingId: p.id,
      usedQty: pieceUsed(p),
      type: p.type,
      qty: p.qty ? String(round3(p.qty)) : '',
      unit,
      parcelNo: p.parcelNo ?? '',
      altQty: p.altQty,
      altMeasure: p.altMeasure,
      remarks: p.remarks ?? '',
    })
  }
  for (const g of groups) {
    const last = g.rolls[g.rolls.length - 1]
    g.rolls.push({ id: uid(), type: last?.type ?? 'Roll', qty: '', unit: last?.unit ?? defaultUnit, parcelNo: '', remarks: '' })
  }
  return groups
}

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

  const [colourGroups, setColourGroups] = useState<ColourGroup[]>(() => {
    if (!existing && sourcePo?.items.length) {
      return sourcePo.items.map((item) => ({
        id: uid(),
        fabricId: uid(),
        fabricName: item.fabricName,
        price: item.rate ? String(item.rate) : '',
        gsm: item.gsm ?? '',
        width: item.width ?? '',
        colour: item.colour ?? '',
        rolls: [{ id: uid(), type: 'Roll', qty: String(item.qty), unit: item.unit, parcelNo: '', remarks: `PO ${sourcePo.poNo}` }],
      }))
    }
    return buildInitialGroups(existing, existingUnit)
  })

  const [pasteGroupId, setPasteGroupId] = useState<string | null>(null)
  const [cameraGroupId, setCameraGroupId] = useState<string | null>(null)
  const [pasteText, setPasteText] = useState('')
  const [pasteUnit, setPasteUnit] = useState<Measure>(existingUnit)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [standalonePrompt, setStandalonePrompt] = useState<MasterPrompt | null>(null)
  const [saveQueue, setSaveQueue] = useState<{ items: MasterPrompt[]; index: number; openPrint: boolean; overrides: SaveOverrides } | null>(null)
  const qtyRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const focusNext = useRef<string | null>(null)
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
    if (focusNext.current) {
      qtyRefs.current[focusNext.current]?.focus()
      focusNext.current = null
    }
  }, [colourGroups])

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
          // Auto-fill Supplier Location from Party Master or latest inward
          const autoLoc = (matched?.city || latestBill?.supplierLocation || latestBill?.location || '').trim()
          if (autoLoc) next.supplierLocation = autoLoc

          if (supTrs.length === 1) {
            // Single transport: auto-fill Transport Name & default freight rate if available
            next.transport = supTrs[0]
            const trMaster = findTransport(supTrs[0])
            if (trMaster?.fixedParcelRate?.trim() && !prev.transportFreight.trim()) {
              next.transportFreight = trMaster.fixedParcelRate.trim()
            } else if (latestBill?.transportFreight && latestBill.transportFreight > 0 && !prev.transportFreight.trim()) {
              next.transportFreight = String(latestBill.transportFreight)
            }
          } else if (supTrs.length > 1) {
            // Multiple transports: let the user choose from that supplier's dropdown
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
      setColourGroups((gs) =>
        gs.map((g) => ({
          ...g,
          rolls: g.rolls.map((r) => (!r.qty.trim() && !(r.usedQty && r.usedQty > 0.004) ? { ...r, unit: nextUnit } : r)),
        })),
      )
    }
  }

  const setGroup = (groupId: string, patch: Partial<ColourGroup>) => {
    setColourGroups((gs) =>
      gs.map((g) => {
        if (g.id !== groupId) return g
        const next = { ...g, ...patch }
        if (patch.fabricName !== undefined) {
          const matched = findFabric(patch.fabricName)
          if (matched) {
            if (!g.price.trim() && matched.purchaseRate > 0) next.price = String(matched.purchaseRate)
            if (!g.gsm.trim() && matched.gsm.trim()) next.gsm = matched.gsm.trim()
            if (!g.width.trim() && matched.width.trim()) next.width = matched.width.trim()
            if (!g.image && matched.image) next.image = matched.image
          }
        }
        return next
      }),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const addColourGroup = () => {
    const prevGroup = colourGroups[colourGroups.length - 1]
    const rollId = uid()
    focusNext.current = rollId
    setColourGroups((gs) => [
      ...gs,
      {
        id: uid(),
        fabricId: uid(),
        fabricName: prevGroup?.fabricName ?? '',
        price: prevGroup?.price ?? '',
        gsm: prevGroup?.gsm ?? '',
        width: prevGroup?.width ?? '',
        colour: '',
        rolls: [{ id: rollId, type: prevGroup?.rolls[0]?.type ?? 'Roll', qty: '', unit: prevGroup?.rolls[0]?.unit ?? f.billUnit, parcelNo: '', remarks: '' }],
      },
    ])
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const removeColourGroup = (groupId: string) => {
    if (colourGroups.length <= 1) return
    const target = colourGroups.find((g) => g.id === groupId)
    if (!target) return
    if (target.rolls.some((r) => (r.usedQty ?? 0) > 0.004)) return
    setColourGroups((gs) => gs.filter((g) => g.id !== groupId))
    if (pasteGroupId === groupId) setPasteGroupId(null)
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const setRoll = (groupId: string, rollId: string, patch: Partial<RollRow>) => {
    setColourGroups((gs) =>
      gs.map((g) => {
        if (g.id !== groupId) return g
        const nextRolls = g.rolls.map((r) => (r.id === rollId ? { ...r, ...patch } : r))
        while (
          nextRolls.length >= 2 &&
          !nextRolls[nextRolls.length - 1].qty.trim() &&
          !nextRolls[nextRolls.length - 1].existingId &&
          !nextRolls[nextRolls.length - 2].qty.trim() &&
          !nextRolls[nextRolls.length - 2].existingId
        ) {
          nextRolls.pop()
        }
        const last = nextRolls[nextRolls.length - 1]
        if (last && last.qty.trim() !== '') {
          nextRolls.push({
            id: uid(),
            type: last.type ?? 'Roll',
            qty: '',
            unit: last.unit ?? f.billUnit,
            parcelNo: last.parcelNo ?? '',
            remarks: '',
          })
        }
        return { ...g, rolls: nextRolls }
      }),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const setGroupUnit = (groupId: string, nextUnit: Measure) => {
    setColourGroups((gs) =>
      gs.map((g) =>
        g.id === groupId
          ? { ...g, rolls: g.rolls.map((r) => ((r.usedQty ?? 0) > 0.004 ? r : { ...r, unit: nextUnit })) }
          : g,
      ),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const setGroupType = (groupId: string, nextType: PieceType) => {
    setColourGroups((gs) =>
      gs.map((g) =>
        g.id === groupId
          ? { ...g, rolls: g.rolls.map((r) => ((r.usedQty ?? 0) > 0.004 ? r : { ...r, type: nextType })) }
          : g,
      ),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const setGroupParcel = (groupId: string, parcelNo: string) => {
    setColourGroups((gs) =>
      gs.map((g) => (g.id === groupId ? { ...g, rolls: g.rolls.map((r) => ({ ...r, parcelNo })) } : g)),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const addRoll = (groupId: string, fromRoll?: RollRow) => {
    const group = colourGroups.find((g) => g.id === groupId)
    const prev = fromRoll ?? group?.rolls[group.rolls.length - 1]
    const rollId = uid()
    focusNext.current = rollId
    setColourGroups((gs) =>
      gs.map((g) =>
        g.id === groupId
          ? {
              ...g,
              rolls: [
                ...g.rolls,
                {
                  id: rollId,
                  type: prev?.type ?? 'Roll',
                  qty: '',
                  unit: prev?.unit ?? f.billUnit,
                  parcelNo: prev?.parcelNo ?? '',
                  remarks: '',
                },
              ],
            }
          : g,
      ),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const removeRoll = (groupId: string, rollId: string) => {
    setColourGroups((gs) =>
      gs.map((g) => {
        if (g.id !== groupId || g.rolls.length <= 1) return g
        const target = g.rolls.find((r) => r.id === rollId)
        if (target?.usedQty && target.usedQty > 0.004) return g
        return { ...g, rolls: g.rolls.filter((r) => r.id !== rollId) }
      }),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const applyPasteRolls = (groupId: string) => {
    const weights = parsePastedWeights(pasteText)
    if (weights.length === 0) return
    const targetGroup = colourGroups.find((g) => g.id === groupId)
    const pasteType: PieceType = targetGroup?.rolls[0]?.type ?? 'Roll'
    const created: RollRow[] = weights.map((w) => ({
      id: uid(),
      type: pasteType,
      qty: String(w),
      unit: pasteUnit,
      parcelNo: '',
      remarks: '',
    }))
    setColourGroups((gs) =>
      gs.map((g) => {
        if (g.id !== groupId) return g
        const nonEmpty = g.rolls.filter((r) => r.qty.trim() !== '' || Boolean(r.existingId))
        const nextRolls = [
          ...nonEmpty,
          ...created,
          { id: uid(), type: pasteType, qty: '', unit: pasteUnit, parcelNo: '', remarks: '' },
        ]
        return { ...g, rolls: nextRolls }
      }),
    )
    setPasteText('')
    setPasteGroupId(null)
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const u = f.billUnit === 'kg' ? 'kg' : 'm'

  const allRolls = colourGroups.flatMap((g) => g.rolls.map((r) => ({ group: g, roll: r })))
  const validRolls = allRolls.filter(({ roll }) => toNum(roll.qty) > 0)
  const overallKg = round3(allRolls.reduce((s, { roll }) => (roll.unit === 'kg' ? s + Math.max(0, toNum(roll.qty)) : s), 0))
  const overallM = round3(allRolls.reduce((s, { roll }) => (roll.unit === 'm' ? s + Math.max(0, toNum(roll.qty)) : s), 0))
  const billCompareTotal = f.billUnit === 'kg' ? overallKg : overallM

  const totalValue = round2(
    validRolls.reduce((s, { group, roll }) => s + toNum(roll.qty) * toNum(group.price), 0),
  )
  const billAmt = toNum(f.billAmount)
  const valueDiff = round2(totalValue - billAmt)

  const commitInward = (openPrint: boolean, overrides?: SaveOverrides) => {
    const resolvedSupplier = (overrides?.supplier ?? f.supplier).trim()
    const resolvedLocation = (overrides?.supplierLocation ?? f.supplierLocation).trim()
    const resolvedTransport = (overrides?.transport ?? f.transport).trim()
    const resolvedGroups = colourGroups.map((g) => {
      const fabOv = overrides?.fabrics?.[g.fabricName.trim().toLowerCase()]
      if (!fabOv) return g
      return {
        ...g,
        fabricName: fabOv.name ?? g.fabricName,
        price: fabOv.price !== undefined && !g.price.trim() ? fabOv.price : g.price,
        gsm: fabOv.gsm !== undefined && !g.gsm.trim() ? fabOv.gsm : g.gsm,
        width: fabOv.width !== undefined && !g.width.trim() ? fabOv.width : g.width,
        image: fabOv.image !== undefined && !g.image ? fabOv.image : g.image,
      }
    })

    // Deduplicate fabric specs across cloth boxes while preserving distinct rates/fabrics/GSM/widths/images
    const fabricBySpec = new Map<string, { id: string; name: string; price: number; gsm?: string; width?: string; image?: string }>()
    const fabricIdByGroup = new Map<string, string>()
    for (const g of resolvedGroups) {
      const name = g.fabricName.trim()
      const price = toNum(g.price)
      const gsm = g.gsm.trim()
      const width = g.width.trim()
      const img = g.image || undefined
      const specKey = `${name.toLowerCase()}|${round2(price)}|${gsm.toLowerCase()}|${width.toLowerCase()}|${img ? img.slice(-24) : ''}`
      let entry = fabricBySpec.get(specKey)
      if (!entry) {
        entry = {
          id: g.fabricId || uid(),
          name,
          price,
          ...(gsm ? { gsm } : {}),
          ...(width ? { width } : {}),
          ...(img ? { image: img } : {}),
        }
        fabricBySpec.set(specKey, entry)
      }
      fabricIdByGroup.set(g.id, entry.id)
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
      pieces: validRolls.map(({ group, roll }) => ({
        ...(roll.existingId ? { id: roll.existingId } : {}),
        fabricId: fabricIdByGroup.get(group.id) ?? group.fabricId,
        type: roll.type,
        qty: round3(toNum(roll.qty)),
        unit: roll.unit,
        colour: group.colour.trim(),
        ...(roll.parcelNo.trim() ? { parcelNo: roll.parcelNo.trim() } : {}),
        ...(roll.altQty && roll.altQty > 0 ? { altQty: roll.altQty, altMeasure: roll.altMeasure } : {}),
        remarks: roll.remarks.trim(),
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
        : `Inward ${f.no.trim()} saved ✓ · ${validRolls.length} rolls across ${colourGroups.length} colours added`,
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

    const emptyColourGroup = colourGroups.find((g) => !g.rolls.some((r) => toNum(r.qty) > 0))
    const invalidRoll = colourGroups.some((g) =>
      g.rolls.some((r, idx) => {
        const isTrailingBlank = idx === g.rolls.length - 1 && !r.qty.trim() && !r.existingId
        if (isTrailingBlank) return false
        return !(toNum(r.qty) > 0)
      }),
    )
    const missingFabric = colourGroups.find((g) => !g.fabricName.trim())

    if (colourGroups.length === 0 || validRolls.length === 0) {
      e.pieces = 'Add at least one cloth group and roll weight'
    } else if (missingFabric) {
      e.pieces = `Enter Fabric Name for ${missingFabric.colour.trim() || 'every cloth'}`
    } else if (emptyColourGroup) {
      e.pieces = `Enter at least one roll quantity for ${emptyColourGroup.colour.trim() || 'every cloth'}`
    } else if (invalidRoll) {
      e.pieces = 'Every entered roll must be greater than 0 (delete any unwanted blank rows)'
    }

    setErrors(e)
    if (Object.values(e).some(Boolean)) return

    // Check if Supplier / Transport / any Fabric Name is missing from Masters → prompt to save full details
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
    for (const g of colourGroups) {
      const fn = g.fabricName.trim()
      const fk = fn.toLowerCase()
      if (fn && !seenFabs.has(fk) && !findFabric(fn)) {
        seenFabs.add(fk)
        queue.push({ kind: 'fabric', name: fn, groupId: g.id })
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
    setColourGroups((gs) =>
      gs.map((g) => {
        if (g.fabricName.trim().toLowerCase() !== oldKey) return g
        return {
          ...g,
          fabricName: saved.name,
          price: !g.price.trim() && saved.purchaseRate > 0 ? String(saved.purchaseRate) : g.price,
          gsm: !g.gsm.trim() && saved.gsm.trim() ? saved.gsm.trim() : g.gsm,
          width: !g.width.trim() && saved.width.trim() ? saved.width.trim() : g.width,
          image: !g.image && saved.image ? saved.image : g.image,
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
  const activeFabricGroup =
    activePrompt?.kind === 'fabric'
      ? colourGroups.find((g) => g.id === activePrompt.groupId) ?? colourGroups.find((g) => g.fabricName.trim().toLowerCase() === activePrompt.name.toLowerCase())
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
  // When an existing supplier has linked transports, show ONLY that supplier's transports in the dropdown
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

  return (
    <>
      <BackLink to={existing ? `/inward/${existing.id}` : '/inward'} label={existing ? existing.no : 'Inward'} />
      <PageTitle
        title={existing ? `Edit ${existing.no}` : 'New Inward'}
        sub={existing ? `${existing.supplier} · GRD ${fmtDate(inwardDate(existing))}` : 'Fabric bought · Cloth Image & Roll Entry'}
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

      {/* 2. Colour-wise Fabric Roll Details */}
      <Card
        className="mt-4"
        title="Fabric Roll Details"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200">
              Cloth Image
            </span>
            <Button variant="secondary" className="!min-h-9 !px-3 text-xs font-semibold" onClick={addColourGroup}>
              + Add Cloth
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {colourGroups.map((group, gIdx) => {
            const hasUsedRoll = group.rolls.some((r) => (r.usedQty ?? 0) > 0.004)
            const groupUnit: Measure = group.rolls[0]?.unit ?? f.billUnit
            const groupType: PieceType = group.rolls[0]?.type ?? 'Roll'
            const groupUnitCode = groupUnit === 'kg' ? 'kg' : 'm'
            const groupKg = round3(group.rolls.reduce((s, r) => (r.unit === 'kg' ? s + Math.max(0, toNum(r.qty)) : s), 0))
            const groupM = round3(group.rolls.reduce((s, r) => (r.unit === 'm' ? s + Math.max(0, toNum(r.qty)) : s), 0))
            const colourKey = group.colour.trim().toLowerCase()
            const savedImg = group.image || (colourKey ? colourImages[colourKey] : undefined)
            const isPasteOpen = pasteGroupId === group.id
            const onClothImagePick = (file: File | undefined) => {
              if (!file) return
              const reader = new FileReader()
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  setGroup(group.id, { image: reader.result })
                  if (colourKey) saveColourImage(group.colour, reader.result)
                }
              }
              reader.readAsDataURL(file)
            }

            return (
              <div key={group.id} className="flex flex-col rounded-xl border border-slate-200 bg-white">
                {/* Cloth Image uploader on the left | 4 Fabric Fields on the right */}
                <div className="flex items-start gap-3 rounded-t-xl border-b border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex w-36 shrink-0 flex-col items-center gap-1.5">
                    <div className="relative">
                      <span className="absolute -left-1.5 -top-1.5 z-10 grid size-5 place-items-center rounded-full bg-indigo-600 text-[10px] font-bold text-white shadow-xs">
                        {gIdx + 1}
                      </span>
                      <label className="group relative flex size-24 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white text-center transition hover:border-indigo-400 hover:bg-indigo-50/30">
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          aria-label={`Upload cloth image ${gIdx + 1}`}
                          onChange={(e) => {
                            onClothImagePick(e.target.files?.[0])
                            e.target.value = ''
                          }}
                        />
                        {savedImg ? (
                          <img src={savedImg} alt={`Cloth ${gIdx + 1}`} className="size-full object-cover" />
                        ) : (
                          <span className="flex flex-col items-center px-1.5 text-[11px] font-semibold leading-tight text-slate-500 group-hover:text-indigo-700">
                            <CameraIcon className="size-5 text-slate-400 group-hover:text-indigo-600" />
                            <span className="mt-1 block">Add Cloth Photo</span>
                          </span>
                        )}
                      </label>
                    </div>
                    <div className="flex w-full flex-wrap items-center justify-center gap-1">
                      <label className="cursor-pointer rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100">
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) => {
                            onClothImagePick(e.target.files?.[0])
                            e.target.value = ''
                          }}
                        />
                        {savedImg ? 'Change' : 'Upload'}
                      </label>
                      <button
                        type="button"
                        onClick={() => setCameraGroupId(group.id)}
                        aria-label={`Capture live photo for cloth ${gIdx + 1}`}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <CameraIcon className="size-3" />
                        Camera
                      </button>
                      {savedImg && (
                        <button
                          type="button"
                          onClick={() => {
                            setGroup(group.id, { image: undefined })
                            if (colourKey) saveColourImage(group.colour, '')
                          }}
                          className="rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-100"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-0.5 block text-[11px] font-medium text-slate-600">
                          Fabric Name <span className="text-red-600">*</span>
                        </label>
                        <Combo
                          aria-label={`Colour ${gIdx + 1} fabric name`}
                          value={group.fabricName}
                          options={knownFabrics}
                          placeholder="e.g. ZURIC 4 way lycra"
                          onValue={(v) => setGroup(group.id, { fabricName: v })}
                          addNewLabel="Fabric Master"
                          onAddNew={(v) => setStandalonePrompt({ kind: 'fabric', name: v, groupId: group.id })}
                          className="!min-h-8 h-8 text-xs font-medium"
                        />
                        {group.fabricName.trim() && !findFabric(group.fabricName) && (
                          <button
                            type="button"
                            onClick={() => setStandalonePrompt({ kind: 'fabric', name: group.fabricName.trim(), groupId: group.id })}
                            className="mt-0.5 block text-left text-[10px] font-semibold text-indigo-700 hover:underline"
                          >
                            New fabric · Save full details →
                          </button>
                        )}
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] font-medium text-slate-600">
                          Unit Price (₹/{groupUnitCode})
                        </label>
                        <NumInput
                          aria-label={`Colour ${gIdx + 1} unit price`}
                          value={group.price}
                          placeholder="245"
                          onValue={(v) => setGroup(group.id, { price: v })}
                          className="!min-h-8 h-8 text-xs font-medium"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] font-medium text-slate-600">GSM</label>
                        <Input
                          aria-label={`Colour ${gIdx + 1} GSM`}
                          value={group.gsm}
                          placeholder="220"
                          onChange={(e) => setGroup(group.id, { gsm: e.target.value })}
                          className="!min-h-8 h-8 text-xs font-medium"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] font-medium text-slate-600">Width</label>
                        <Input
                          aria-label={`Colour ${gIdx + 1} Width`}
                          value={group.width}
                          placeholder="58"
                          onChange={(e) => setGroup(group.id, { width: e.target.value })}
                          className="!min-h-8 h-8 text-xs font-medium"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="mb-0.5 block text-[11px] font-medium text-slate-600">Bale / Parcel No.</label>
                        <Input
                          aria-label={`Colour ${gIdx + 1} Bale No`}
                          value={group.rolls[0]?.parcelNo ?? ''}
                          placeholder="e.g. 1"
                          onChange={(e) => setGroupParcel(group.id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter') return
                            e.preventDefault()
                            const firstRoll = group.rolls[0]
                            if (firstRoll) qtyRefs.current[firstRoll.id]?.focus()
                          }}
                          className="!min-h-8 h-8 text-xs font-medium"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div
                          role="radiogroup"
                          aria-label={`Colour ${gIdx + 1} type`}
                          className="inline-flex rounded border border-slate-300 bg-white p-0.5"
                        >
                          {(['Lump', 'Roll'] as const).map((tp) => (
                            <button
                              key={tp}
                              type="button"
                              role="radio"
                              aria-checked={groupType === tp}
                              disabled={hasUsedRoll && groupType !== tp}
                              onClick={() => setGroupType(group.id, tp)}
                              className={cx(
                                'h-5 rounded px-1.5 text-[10px] font-bold transition disabled:opacity-40',
                                groupType === tp ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100',
                              )}
                            >
                              {tp}
                            </button>
                          ))}
                        </div>
                        <div
                          role="radiogroup"
                          aria-label={`Colour ${gIdx + 1} unit`}
                          className="inline-flex rounded border border-slate-300 bg-white p-0.5"
                        >
                          {(
                            [
                              { value: 'kg', label: 'KG' },
                              { value: 'm', label: 'MTR' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              role="radio"
                              aria-checked={groupUnit === opt.value}
                              disabled={hasUsedRoll && groupUnit !== opt.value}
                              onClick={() => setGroupUnit(group.id, opt.value)}
                              className={cx(
                                'h-5 rounded px-1.5 text-[10px] font-bold transition disabled:opacity-40',
                                groupUnit === opt.value ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100',
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPasteGroupId(isPasteOpen ? null : group.id)
                            setPasteText('')
                            setPasteUnit(groupUnit)
                          }}
                          className="font-semibold text-indigo-600 hover:underline"
                        >
                          {isPasteOpen ? 'Close' : 'Paste'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete colour ${group.colour || gIdx + 1}`}
                          disabled={colourGroups.length <= 1 || hasUsedRoll}
                          onClick={() => removeColourGroup(group.id)}
                          title={hasUsedRoll ? 'Used in production' : colourGroups.length <= 1 ? 'At least one colour required' : 'Delete colour'}
                          className="font-semibold text-red-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-300 disabled:no-underline"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {isPasteOpen && (
                  <div className="flex items-center gap-1.5 border-b border-indigo-200 bg-indigo-50/60 px-2.5 py-2">
                    <Input
                      value={pasteText}
                      placeholder="26, 25.2, 26.2, 25.5"
                      onChange={(e) => setPasteText(e.target.value)}
                      className="!min-h-7 h-7 flex-1 text-xs"
                    />
                    <Button className="!min-h-7 h-7 px-2.5 text-xs" onClick={() => applyPasteRolls(group.id)}>
                      Add
                    </Button>
                  </div>
                )}

                {/* Plain single-colour data entry table */}
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      <th className="w-16 border-r border-slate-200 px-2 py-1.5 text-center">Sl No</th>
                      <th className="px-2.5 py-1.5 text-left">
                        {groupUnit === 'kg' ? 'Weight (KG)' : 'Length (MTR)'}
                      </th>
                      <th className="w-8 px-1 py-1.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {group.rolls.map((r, rIdx) => {
                      const rowUsed = (r.usedQty ?? 0) > 0.004
                      const qtyVal = toNum(r.qty)
                      const isTrailingBlank = rIdx === group.rolls.length - 1 && !r.qty.trim() && !r.existingId
                      const invalidEmpty = errors.pieces && !isTrailingBlank && !(qtyVal > 0)
                      return (
                        <tr key={r.id} className={invalidEmpty ? 'bg-red-50/40' : 'hover:bg-slate-50/50'}>
                          <td className="border-r border-slate-200 px-2 py-0.5 text-center text-xs font-semibold text-slate-500 whitespace-nowrap tabular-nums">
                            {r.type} {rIdx + 1}
                          </td>
                          <td className="p-0">
                            <NumInput
                              aria-label={`${group.colour || `Colour ${gIdx + 1}`} Roll ${rIdx + 1}`}
                              ref={(el) => {
                                qtyRefs.current[r.id] = el
                              }}
                              value={r.qty}
                              enterKeyHint="next"
                              placeholder="0"
                              onValue={(v) => setRoll(group.id, r.id, { qty: v })}
                              onKeyDown={(e) => {
                                if (e.key === 'ArrowDown') {
                                  const nextRoll = group.rolls[rIdx + 1]
                                  if (nextRoll) {
                                    e.preventDefault()
                                    qtyRefs.current[nextRoll.id]?.focus()
                                  }
                                  return
                                }
                                if (e.key === 'ArrowUp') {
                                  const prevRoll = group.rolls[rIdx - 1]
                                  if (prevRoll) {
                                    e.preventDefault()
                                    qtyRefs.current[prevRoll.id]?.focus()
                                  }
                                  return
                                }
                                if (e.key !== 'Enter') return
                                e.preventDefault()
                                const nextRoll = group.rolls[rIdx + 1]
                                if (nextRoll) {
                                  const nextEl = qtyRefs.current[nextRoll.id]
                                  if (nextEl) nextEl.focus()
                                  else focusNext.current = nextRoll.id
                                } else if (e.currentTarget.value.trim() !== '') {
                                  addRoll(group.id, r)
                                }
                              }}
                              className="!min-h-8 h-8 w-full !rounded-none !border-0 bg-transparent px-2.5 text-sm font-semibold tabular-nums focus:bg-indigo-50/40 focus:!ring-0"
                            />
                          </td>
                          <td className="px-1 text-center">
                            <button
                              type="button"
                              aria-label={`Delete Roll ${rIdx + 1} of ${group.colour || `Colour ${gIdx + 1}`}`}
                              disabled={group.rolls.length <= 1 || rowUsed}
                              onClick={() => removeRoll(group.id, r.id)}
                              className="grid size-6 place-items-center rounded text-sm text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              ×
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>

                {/* Table footer */}
                <div className="mt-auto flex items-center justify-between rounded-b-xl border-t border-slate-200 bg-slate-50 px-2.5 py-2 text-xs">
                  <span className="text-[11px] text-slate-500">
                    {group.rolls.filter((r) => toNum(r.qty) > 0).length} filled · Enter to next row
                  </span>
                  <div className="flex items-center gap-1.5 font-bold tabular-nums">
                    {(groupKg > 0 || groupM === 0) && (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">{fmtClean(groupKg)} KG</span>
                    )}
                    {groupM > 0 && <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700">{fmtClean(groupM)} MTR</span>}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {errors.pieces && <p className="mt-3 text-sm font-medium text-red-600">{errors.pieces}</p>}

        {/* Bottom Overall Totals Summary (KG and MTR completely separate) */}
        <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200/70">
              <div className="text-xs font-medium text-slate-500">Total Colours</div>
              <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">{colourGroups.length}</div>
            </div>
            <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200/70">
              <div className="text-xs font-medium text-slate-500">Total Rolls</div>
              <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">{validRolls.length}</div>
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
                purchaseUnit: activeFabricGroup?.rolls[0]?.unit === 'm' ? 'mtr' : 'kgs',
                purchaseRate: activeFabricGroup?.price ?? '',
                gsm: activeFabricGroup?.gsm ?? '',
                width: activeFabricGroup?.width ?? '',
                image: activeFabricGroup?.image ?? '',
              }
            : undefined
        }
        onClose={() => (activeFromQueue ? setSaveQueue(null) : setStandalonePrompt(null))}
        onSkip={activeFromQueue ? () => advanceSaveQueue() : undefined}
        onSaved={(saved) => activePrompt?.kind === 'fabric' && applyFabricSaved(saved, activePrompt.name, activeFromQueue)}
      />

      <CameraCaptureModal
        open={cameraGroupId !== null}
        title="Capture Cloth Photo"
        onClose={() => setCameraGroupId(null)}
        onCapture={(dataUrl) => {
          if (!cameraGroupId) return
          const target = colourGroups.find((g) => g.id === cameraGroupId)
          setGroup(cameraGroupId, { image: dataUrl })
          const key = target?.colour.trim().toLowerCase()
          if (target && key) saveColourImage(target.colour, dataUrl)
        }}
      />
    </>
  )
}
