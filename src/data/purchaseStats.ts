import { inwardDate, inwardFabricTotals } from './derived'
import { round2, round3 } from './format'
import type { Inward, SupplierMaster } from './types'

export const purchaseInwards = (inwards: Inward[]) => inwards.filter((i) => i.kind !== 'balanceReturn')

/** Collect all unique transport names linked to a supplier (from Party Master + past Inwards). */
export function supplierTransportsList(
  sup: SupplierMaster | undefined,
  inwards: Inward[],
  supplierName?: string,
): string[] {
  const seen = new Map<string, string>()
  const add = (val: string | undefined) => {
    const clean = (val ?? '').trim()
    if (!clean) return
    const k = clean.toLowerCase()
    if (!seen.has(k)) seen.set(k, clean)
  }
  if (sup) {
    add(sup.transportName)
    for (const t of sup.transports ?? []) add(t)
    add(sup.crossingTransport)
  }
  const key = (sup?.name ?? supplierName ?? '').trim().toLowerCase()
  if (key) {
    for (const inw of purchaseInwards(inwards)) {
      if (inw.supplier.trim().toLowerCase() === key) add(inw.transport)
    }
  }
  return [...seen.values()]
}

export interface SupplierPurchaseStats {
  bills: number
  kgTotal: number
  mTotal: number
  value: number
  lastDate: string
}

export function supplierPurchaseStats(inwards: Inward[], supplierName: string): SupplierPurchaseStats {
  const key = supplierName.trim().toLowerCase()
  const matched = key ? purchaseInwards(inwards).filter((i) => i.supplier.trim().toLowerCase() === key) : []
  let kgTotal = 0
  let mTotal = 0
  let value = 0
  let lastDate = ''
  for (const inw of matched) {
    const t = inwardFabricTotals(inw)
    kgTotal = round3(kgTotal + t.totalKg)
    mTotal = round3(mTotal + t.totalM)
    value = round2(value + (inw.billAmount || t.totalValue || 0))
    const d = inwardDate(inw)
    if (d && d > lastDate) lastDate = d
  }
  return { bills: matched.length, kgTotal, mTotal, value, lastDate }
}

export interface TransportPurchaseStats {
  bills: number
  rolls: number
  kgTotal: number
  mTotal: number
  lastLr: string
  lastDate: string
}

export function transportPurchaseStats(inwards: Inward[], transportName: string): TransportPurchaseStats {
  const key = transportName.trim().toLowerCase()
  const matched = key
    ? purchaseInwards(inwards).filter((i) => (i.transport ?? '').trim().toLowerCase() === key)
    : []
  let rolls = 0
  let kgTotal = 0
  let mTotal = 0
  let lastLr = ''
  let lastDate = ''
  for (const inw of matched) {
    const t = inwardFabricTotals(inw)
    rolls += inw.pieces.length
    kgTotal = round3(kgTotal + t.totalKg)
    mTotal = round3(mTotal + t.totalM)
    const d = inwardDate(inw)
    if (!lastDate || d >= lastDate) {
      lastDate = d
      if (inw.lrNo?.trim()) lastLr = inw.lrNo.trim()
    }
  }
  return { bills: matched.length, rolls, kgTotal, mTotal, lastLr, lastDate }
}

export interface FabricPurchaseStats {
  inwards: number
  kgBought: number
  mBought: number
  lastRate: number
  lastDate: string
}

export function fabricPurchaseStats(inwards: Inward[], fabricName: string): FabricPurchaseStats {
  const key = fabricName.trim().toLowerCase()
  if (!key) return { inwards: 0, kgBought: 0, mBought: 0, lastRate: 0, lastDate: '' }
  let count = 0
  let kgBought = 0
  let mBought = 0
  let lastRate = 0
  let lastDate = ''
  for (const inw of purchaseInwards(inwards)) {
    const t = inwardFabricTotals(inw)
    const fabEntries = (inw.fabrics ?? []).filter((f) => f.name.trim().toLowerCase() === key)
    if (!fabEntries.length && (inw.fabric ?? '').trim().toLowerCase() !== key) continue
    count++
    for (const fe of fabEntries) {
      const sum = t.byFabric.find((x) => x.fabricId === fe.id)
      if (sum) {
        kgBought = round3(kgBought + sum.qtyKg)
        mBought = round3(mBought + sum.qtyM)
      }
    }
    const d = inwardDate(inw)
    if (!lastDate || d >= lastDate) {
      lastDate = d
      const r = fabEntries.find((x) => x.price > 0)?.price
      if (r) lastRate = r
    }
  }
  return { inwards: count, kgBought, mBought, lastRate, lastDate }
}
