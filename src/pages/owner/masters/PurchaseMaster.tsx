import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { QuickAddFabricModal, QuickAddSupplierModal, QuickAddTransportModal } from '../../../components/MasterQuickAddModals'
import { BackLink } from '../../../components/shared'
import {
  Badge,
  Button,
  Combo,
  DataList,
  EmptyState,
  Field,
  Input,
  Modal,
  NumInput,
  PageTitle,
  Segmented,
  Select,
  useRun,
} from '../../../components/ui'
import { nextPoNo, uid } from '../../../data/api'
import { inwardDate, inwardFabricTotals, inwardUnit, withUsed } from '../../../data/derived'
import { fmtDate, money, num3, round2, round3, todayISO, toNum } from '../../../data/format'
import { ensureMasters } from '../../../data/mastersSeed'
import { purchaseInwards } from '../../../data/purchaseStats'
import { useData } from '../../../data/store'
import type { Measure, PurchaseOrder, PurchaseOrderItem, PurchaseOrderStatus } from '../../../data/types'

const PO_STATUSES: PurchaseOrderStatus[] = ['Draft', 'Ordered', 'Partially Received', 'Received', 'Cancelled']

const poTone = (s: PurchaseOrderStatus) => {
  if (s === 'Received') return 'green' as const
  if (s === 'Ordered' || s === 'Partially Received') return 'indigo' as const
  if (s === 'Cancelled') return 'red' as const
  return 'grey' as const
}

interface PoFormItem {
  id: string
  fabricName: string
  colour: string
  gsm: string
  width: string
  qty: string
  unit: Measure
  rate: string
}

const blankItem = (unit: Measure = 'kg'): PoFormItem => ({
  id: uid(),
  fabricName: '',
  colour: '',
  gsm: '',
  width: '',
  qty: '',
  unit,
  rate: '',
})

export default function PurchaseMaster() {
  const { db, savePurchaseOrder, deletePurchaseOrder } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const [params] = useSearchParams()
  const initialTab = params.get('tab') === 'history' ? 'history' : 'pos'
  const [tab, setTab] = useState<'pos' | 'history'>(initialTab)
  const [q, setQ] = useState(params.get('q') ?? '')
  const [editing, setEditing] = useState<PurchaseOrder | 'new' | null>(null)

  const masters = ensureMasters(db.masters)
  const pos = masters.purchaseOrders ?? []
  const inwards = useMemo(
    () =>
      [...purchaseInwards(db.inwards)].sort(
        (a, b) => inwardDate(b).localeCompare(inwardDate(a)) || b.createdAt.localeCompare(a.createdAt),
      ),
    [db.inwards],
  )

  const filteredPos = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return pos
    return pos.filter((po) =>
      [po.poNo, po.supplierName, po.supplierLocation ?? '', po.transportName ?? '', po.status, ...po.items.map((x) => x.fabricName)].some((v) =>
        v.toLowerCase().includes(t),
      ),
    )
  }, [pos, q])

  const filteredInwards = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return inwards
    return inwards.filter((inw) =>
      [
        inw.no,
        inw.supplier,
        inw.supplierLocation ?? '',
        inw.transport ?? '',
        inw.billNo ?? '',
        inw.lrNo ?? '',
        ...(inw.fabrics ?? []).map((f) => f.name),
      ].some((v) => v.toLowerCase().includes(t)),
    )
  }, [inwards, q])

  const historyTotals = useMemo(() => {
    let kg = 0
    let m = 0
    let val = 0
    for (const inw of filteredInwards) {
      const s = inwardFabricTotals(inw)
      kg = round3(kg + s.totalKg)
      m = round3(m + s.totalM)
      val = round2(val + (inw.billAmount || s.totalValue || 0))
    }
    return { kg, m, val }
  }, [filteredInwards])

  const poTotals = (po: PurchaseOrder) => {
    let kg = 0
    let m = 0
    let val = 0
    for (const x of po.items) {
      if (x.unit === 'kg') kg = round3(kg + x.qty)
      else m = round3(m + x.qty)
      val = round2(val + x.qty * x.rate)
    }
    return { kg, m, val }
  }

  return (
    <>
      <BackLink to="/masters" label="Masters" />
      <PageTitle
        title="Purchase Master"
        sub="Manage Purchase Orders (PO) and track every inward purchase linked to Party, Transport & Fabric Masters"
        action={<Button onClick={() => setEditing('new')}>+ New Purchase Order</Button>}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pos', label: `Purchase Orders (${pos.length})` },
            { value: 'history', label: `Inward Purchases (${inwards.length})` },
          ]}
        />
        <Input
          className="w-full sm:max-w-xs"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={tab === 'pos' ? 'Search PO no, supplier, fabric…' : 'Search bill, supplier, transport, fabric…'}
        />
      </div>

      <div className="mb-4 flex md:hidden">
        <Button full onClick={() => setEditing('new')}>
          + New Purchase Order
        </Button>
      </div>

      {tab === 'pos' ? (
        filteredPos.length === 0 ? (
          <EmptyState
            title={pos.length === 0 ? 'No purchase orders yet' : 'No matching purchase orders'}
            text="Create a Purchase Order using your Suppliers, Transports & Fabrics — then convert it directly into an Inward bill."
            action={<Button onClick={() => setEditing('new')}>+ New Purchase Order</Button>}
          />
        ) : (
          <DataList
            rows={filteredPos}
            rowKey={(po) => po.id}
            onOpen={(po) => setEditing(po)}
            columns={[
              {
                label: 'PO No',
                cell: (po) => (
                  <div>
                    <div className="font-bold text-slate-900">{po.poNo}</div>
                    <div className="text-xs text-slate-500">{fmtDate(po.poDate)}</div>
                  </div>
                ),
              },
              {
                label: 'Supplier',
                cell: (po) => (
                  <div onClick={(e) => e.stopPropagation()}>
                    <Link
                      to={`/masters/party?tab=suppliers&q=${encodeURIComponent(po.supplierName)}`}
                      className="font-semibold text-indigo-700 hover:underline"
                    >
                      {po.supplierName}
                    </Link>
                    {po.supplierLocation && <div className="text-xs text-slate-500">{po.supplierLocation}</div>}
                  </div>
                ),
              },
              {
                label: 'Fabrics',
                cell: (po) => (
                  <div className="space-y-0.5 text-xs">
                    {po.items.map((x) => (
                      <div key={x.id}>
                        <b>{x.fabricName}</b>
                        {x.colour ? ` (${x.colour})` : ''} · {num3(x.qty)} {x.unit} @ {money(x.rate)}
                      </div>
                    ))}
                  </div>
                ),
              },
              {
                label: 'Total',
                className: 'text-right',
                cell: (po) => {
                  const t = poTotals(po)
                  return (
                    <div className="tabular-nums">
                      <div className="font-bold text-slate-900">{money(t.val)}</div>
                      <div className="text-xs text-slate-500">
                        {[t.kg > 0 ? `${num3(t.kg)} kg` : '', t.m > 0 ? `${num3(t.m)} m` : ''].filter(Boolean).join(' + ')}
                      </div>
                    </div>
                  )
                },
              },
              {
                label: 'Status',
                cell: (po) => (
                  <div className="space-y-1">
                    <Badge tone={poTone(po.status)}>{po.status}</Badge>
                    {po.linkedInwardId && po.linkedInwardNo && (
                      <div onClick={(e) => e.stopPropagation()}>
                        <Link to={`/inward/${po.linkedInwardId}`} className="text-xs font-semibold text-emerald-700 hover:underline">
                          → {po.linkedInwardNo}
                        </Link>
                      </div>
                    )}
                  </div>
                ),
              },
              {
                label: 'Actions',
                className: 'w-60 text-right',
                cell: (po) => (
                  <div className="flex flex-wrap justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {!po.linkedInwardId && po.status !== 'Cancelled' && (
                      <Button
                        className="!min-h-8 !px-2.5 text-xs"
                        onClick={() => navigate(`/inward/new?poId=${encodeURIComponent(po.id)}`)}
                      >
                        To Inward →
                      </Button>
                    )}
                    <Button variant="secondary" className="!min-h-8 !px-2.5 text-xs" onClick={() => setEditing(po)}>
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      className="!min-h-8 !px-2.5 text-xs"
                      onClick={() => {
                        if (!window.confirm(`Delete purchase order "${po.poNo}"?`)) return
                        run(() => deletePurchaseOrder(po.id), `${po.poNo} deleted`)
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                ),
              },
            ]}
            card={(po) => {
              const t = poTotals(po)
              return (
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">{po.poNo}</p>
                      <p className="text-sm font-medium text-indigo-700">{po.supplierName}</p>
                    </div>
                    <Badge tone={poTone(po.status)}>{po.status}</Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    {po.items.map((x) => `${x.fabricName} (${num3(x.qty)} ${x.unit})`).join(', ')}
                  </p>
                  <p className="text-xs font-bold text-slate-900">{money(t.val)} · {fmtDate(po.poDate)}</p>
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-2" onClick={(e) => e.stopPropagation()}>
                    {!po.linkedInwardId && po.status !== 'Cancelled' && (
                      <Button className="!min-h-8 flex-1 text-xs" onClick={() => navigate(`/inward/new?poId=${encodeURIComponent(po.id)}`)}>
                        To Inward →
                      </Button>
                    )}
                    <Button variant="secondary" className="!min-h-8 flex-1 text-xs" onClick={() => setEditing(po)}>
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      className="!min-h-8 flex-1 text-xs"
                      onClick={() => {
                        if (!window.confirm(`Delete purchase order "${po.poNo}"?`)) return
                        run(() => deletePurchaseOrder(po.id), `${po.poNo} deleted`)
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              )
            }}
          />
        )
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-xs font-medium text-slate-500">Total Bills</div>
              <div className="mt-0.5 text-base font-bold tabular-nums text-slate-900 xl:text-lg">{filteredInwards.length}</div>
            </div>
            <div className="min-w-0 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
              <div className="text-xs font-medium text-emerald-700">Total KG Bought</div>
              <div className="mt-0.5 break-words text-base font-bold tabular-nums text-emerald-800 xl:text-lg">{num3(historyTotals.kg)} kg</div>
            </div>
            <div className="min-w-0 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
              <div className="text-xs font-medium text-indigo-700">Total MTR Bought</div>
              <div className="mt-0.5 break-words text-base font-bold tabular-nums text-indigo-800 xl:text-lg">{num3(historyTotals.m)} m</div>
            </div>
            <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-xs font-medium text-slate-500">Total Value</div>
              <div className="mt-0.5 break-words text-base font-bold tabular-nums text-slate-900 xl:text-lg">{money(historyTotals.val)}</div>
            </div>
          </div>

          {filteredInwards.length === 0 ? (
            <EmptyState title="No inward purchases found" text="Save an Inward bill or clear the search filter." />
          ) : (
            <DataList
              rows={filteredInwards}
              rowKey={(inw) => inw.id}
              onOpen={(inw) => navigate(`/inward/${inw.id}`)}
              columns={[
                {
                  label: 'Inward No',
                  cell: (inw) => (
                    <div>
                      <div className="font-bold text-slate-900">{inw.no}</div>
                      <div className="text-xs text-slate-500">{fmtDate(inwardDate(inw))}</div>
                    </div>
                  ),
                },
                {
                  label: 'Supplier',
                  cell: (inw) => (
                    <div onClick={(e) => e.stopPropagation()}>
                      <Link
                        to={`/masters/party?tab=suppliers&q=${encodeURIComponent(inw.supplier)}`}
                        className="font-semibold text-indigo-700 hover:underline"
                      >
                        {inw.supplier}
                      </Link>
                      {(inw.supplierLocation || inw.location) && (
                        <div className="text-xs text-slate-500">{inw.supplierLocation ?? inw.location}</div>
                      )}
                    </div>
                  ),
                },
                {
                  label: 'Transport',
                  cell: (inw) =>
                    inw.transport ? (
                      <div onClick={(e) => e.stopPropagation()}>
                        <Link
                          to={`/masters/transport?q=${encodeURIComponent(inw.transport)}`}
                          className="font-medium text-sky-700 hover:underline"
                        >
                          {inw.transport}
                        </Link>
                        {inw.lrNo && <div className="text-xs text-slate-500">LR: {inw.lrNo}</div>}
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    ),
                },
                {
                  label: 'Fabrics',
                  cell: (inw) => (
                    <div className="flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
                      {(inw.fabrics ?? []).map((f) => (
                        <Link
                          key={f.id}
                          to={`/masters/fabric?q=${encodeURIComponent(f.name)}`}
                          className="rounded-full bg-purple-50 px-2 py-0.5 text-xs font-semibold text-purple-700 hover:bg-purple-100"
                        >
                          {f.name}
                        </Link>
                      ))}
                    </div>
                  ),
                },
                {
                  label: 'Qty',
                  className: 'text-right',
                  cell: (inw) => {
                    const s = inwardFabricTotals(inw)
                    const m = inwardUnit(inw)
                    return (
                      <span className="font-semibold tabular-nums text-slate-900">
                        {[s.totalKg > 0 ? `${num3(s.totalKg)} kg` : '', s.totalM > 0 ? `${num3(s.totalM)} m` : ''].filter(Boolean).join(' + ') ||
                          `${num3(inw.billQty)} ${m}`}
                      </span>
                    )
                  },
                },
                {
                  label: 'Amount',
                  className: 'text-right',
                  cell: (inw) => {
                    const s = inwardFabricTotals(inw)
                    return <span className="font-bold tabular-nums text-slate-900">{money(inw.billAmount || s.totalValue || 0)}</span>
                  },
                },
              ]}
              card={(inw) => {
                const s = inwardFabricTotals(inw)
                return (
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">{inw.no}</p>
                        <p className="text-sm font-medium text-indigo-700">{inw.supplier}</p>
                      </div>
                      <span className="font-bold text-slate-900">{money(inw.billAmount || s.totalValue || 0)}</span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {fmtDate(inwardDate(inw))}
                      {inw.transport ? ` · ${inw.transport}` : ''}
                    </p>
                  </div>
                )
              }}
            />
          )}
        </div>
      )}

      {editing !== null && (
        <PurchaseOrderModal
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            savePurchaseOrder(saved, editing === 'new' ? undefined : editing.id)
            setEditing(null)
          }}
          onDelete={
            editing !== 'new'
              ? () => {
                  if (!window.confirm(`Delete purchase order "${editing.poNo}"?`)) return
                  run(() => deletePurchaseOrder(editing.id), `${editing.poNo} deleted`)
                  setEditing(null)
                }
              : undefined
          }
        />
      )}
    </>
  )
}

function PurchaseOrderModal({
  initial,
  onClose,
  onSaved,
  onDelete,
}: {
  initial: PurchaseOrder | null
  onClose: () => void
  onSaved: (input: Omit<PurchaseOrder, 'id' | 'createdAt'>) => void
  onDelete?: () => void
}) {
  const { db } = useData()
  const run = useRun()
  const masters = ensureMasters(db.masters)

  const [poNo, setPoNo] = useState(initial?.poNo ?? nextPoNo(db))
  const [poDate, setPoDate] = useState(initial?.poDate ?? todayISO())
  const [expectedDate, setExpectedDate] = useState(initial?.expectedDate ?? '')
  const [supplierName, setSupplierName] = useState(initial?.supplierName ?? '')
  const [supplierLocation, setSupplierLocation] = useState(initial?.supplierLocation ?? '')
  const [gstStateCode, setGstStateCode] = useState(initial?.gstStateCode ?? '')
  const [transportName, setTransportName] = useState(initial?.transportName ?? '')
  const [status, setStatus] = useState<PurchaseOrderStatus>(initial?.status ?? 'Ordered')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [items, setItems] = useState<PoFormItem[]>(() =>
    initial?.items.length
      ? initial.items.map((x) => ({
          id: x.id,
          fabricName: x.fabricName,
          colour: x.colour ?? '',
          gsm: x.gsm ?? '',
          width: x.width ?? '',
          qty: String(x.qty),
          unit: x.unit,
          rate: x.rate ? String(x.rate) : '',
        }))
      : [blankItem('kg')],
  )
  const [quickAdd, setQuickAdd] = useState<
    | { kind: 'supplier'; name: string }
    | { kind: 'transport'; name: string }
    | { kind: 'fabric'; name: string; rowId: string }
    | null
  >(null)

  const supplierOpts = useMemo(
    () => withUsed([], [...masters.suppliers.map((s) => s.name), ...db.inwards.filter((i) => i.kind !== 'balanceReturn').map((i) => i.supplier)]),
    [masters.suppliers, db.inwards],
  )
  const transportOpts = useMemo(
    () => withUsed([], [...masters.transports.map((t) => t.name), ...db.inwards.map((i) => i.transport)]),
    [masters.transports, db.inwards],
  )
  const fabricOpts = useMemo(
    () => withUsed([], [...masters.fabrics.map((f) => f.name), ...db.inwards.flatMap((i) => (i.fabrics ?? []).map((x) => x.name))]),
    [masters.fabrics, db.inwards],
  )

  const pickSupplier = (name: string) => {
    setSupplierName(name)
    const sup = masters.suppliers.find((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase())
    if (sup) {
      if (!supplierLocation.trim() && sup.city.trim()) setSupplierLocation(sup.city.trim())
      if (!gstStateCode.trim() && sup.gstStateCode?.trim()) setGstStateCode(sup.gstStateCode.trim())
      if (!transportName.trim() && sup.transportName.trim()) setTransportName(sup.transportName.trim())
    }
  }

  const updateItem = (id: string, patch: Partial<PoFormItem>) => {
    setItems((rows) =>
      rows.map((r) => {
        if (r.id !== id) return r
        const next = { ...r, ...patch }
        if (patch.fabricName !== undefined) {
          const fab = masters.fabrics.find((f) => f.name.trim().toLowerCase() === patch.fabricName!.trim().toLowerCase())
          if (fab) {
            if (!r.rate.trim() && fab.purchaseRate > 0) next.rate = String(fab.purchaseRate)
            if (!r.gsm.trim() && fab.gsm.trim()) next.gsm = fab.gsm.trim()
            if (!r.width.trim() && fab.width.trim()) next.width = fab.width.trim()
            next.unit = fab.purchaseUnit.toLowerCase().startsWith('m') ? 'm' : 'kg'
          }
        }
        return next
      }),
    )
  }

  const totalValue = round2(items.reduce((s, x) => s + toNum(x.qty) * toNum(x.rate), 0))
  const totalKg = round3(items.filter((x) => x.unit === 'kg').reduce((s, x) => s + toNum(x.qty), 0))
  const totalM = round3(items.filter((x) => x.unit === 'm').reduce((s, x) => s + toNum(x.qty), 0))

  const submit = () => {
    const cleanItems: PurchaseOrderItem[] = items
      .map((x) => ({
        id: x.id,
        fabricName: x.fabricName.trim(),
        ...(x.colour.trim() ? { colour: x.colour.trim() } : {}),
        ...(x.gsm.trim() ? { gsm: x.gsm.trim() } : {}),
        ...(x.width.trim() ? { width: x.width.trim() } : {}),
        qty: round3(toNum(x.qty)),
        unit: x.unit,
        rate: round2(toNum(x.rate)),
      }))
      .filter((x) => x.fabricName && x.qty > 0)

    run(() => {
      if (!supplierName.trim()) throw new Error('Select or enter a supplier')
      if (!cleanItems.length) throw new Error('Add at least one fabric row with quantity > 0')
      onSaved({
        poNo: poNo.trim(),
        poDate,
        ...(expectedDate ? { expectedDate } : {}),
        supplierName: supplierName.trim(),
        ...(supplierLocation.trim() ? { supplierLocation: supplierLocation.trim() } : {}),
        ...(gstStateCode.trim() ? { gstStateCode: gstStateCode.trim() } : {}),
        ...(transportName.trim() ? { transportName: transportName.trim() } : {}),
        status,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(initial?.linkedInwardId ? { linkedInwardId: initial.linkedInwardId, linkedInwardNo: initial.linkedInwardNo } : {}),
        items: cleanItems,
      })
    }, initial ? `PO ${poNo} updated ✓` : `PO ${poNo} created ✓`)
  }

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={initial ? `Edit ${initial.poNo}` : 'New Purchase Order'}
        footer={
          <>
            {onDelete && (
              <Button variant="danger" onClick={onDelete}>
                Delete
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={submit}>Save Purchase Order</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="PO No" required>
              <Input value={poNo} onChange={(e) => setPoNo(e.target.value)} />
            </Field>
            <Field label="PO Date" required>
              <Input type="date" value={poDate} onChange={(e) => setPoDate(e.target.value)} />
            </Field>
            <Field label="Expected Delivery">
              <Input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
            </Field>
            <Field label="Status">
              <Select value={status} onChange={(e) => setStatus(e.target.value as PurchaseOrderStatus)}>
                {PO_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Supplier Name" required>
              <Combo
                value={supplierName}
                options={supplierOpts}
                onValue={pickSupplier}
                addNewLabel="Party Master"
                onAddNew={(v) => setQuickAdd({ kind: 'supplier', name: v })}
                placeholder="Pick from Party Master…"
              />
            </Field>
            <Field label="Supplier Location">
              <Input value={supplierLocation} onChange={(e) => setSupplierLocation(e.target.value)} placeholder="City" />
            </Field>
            <Field label="GST State Code">
              <Input
                value={gstStateCode}
                onChange={(e) => setGstStateCode(e.target.value)}
                placeholder="e.g. 33 / 24 / 36"
                inputMode="numeric"
                maxLength={2}
              />
            </Field>
            <Field label="Transport Name">
              <Combo
                value={transportName}
                options={transportOpts}
                onValue={setTransportName}
                addNewLabel="Transport Master"
                onAddNew={(v) => setQuickAdd({ kind: 'transport', name: v })}
                placeholder="Pick from Transport Master…"
              />
            </Field>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Fabric Items</span>
              <Button variant="secondary" className="!min-h-8 !px-2.5 text-xs" onClick={() => setItems((r) => [...r, blankItem(r[r.length - 1]?.unit ?? 'kg')])}>
                + Add Fabric Row
              </Button>
            </div>
            <div className="space-y-2">
              {items.map((row) => (
                <div key={row.id} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-[1.6fr_0.9fr_0.7fr_0.7fr_0.8fr_0.6fr_0.8fr_auto] sm:items-end">
                  <Field label="Fabric *" className="col-span-2 sm:col-span-1">
                    <Combo
                      value={row.fabricName}
                      options={fabricOpts}
                      onValue={(v) => updateItem(row.id, { fabricName: v })}
                      addNewLabel="Fabric Master"
                      onAddNew={(v) => setQuickAdd({ kind: 'fabric', name: v, rowId: row.id })}
                      className="!min-h-9 text-xs"
                      placeholder="Fabric name"
                    />
                  </Field>
                  <Field label="Colour">
                    <Input value={row.colour} onChange={(e) => updateItem(row.id, { colour: e.target.value })} className="!min-h-9 text-xs" placeholder="Opt." />
                  </Field>
                  <Field label="GSM">
                    <Input value={row.gsm} onChange={(e) => updateItem(row.id, { gsm: e.target.value })} className="!min-h-9 text-xs" />
                  </Field>
                  <Field label="Width">
                    <Input value={row.width} onChange={(e) => updateItem(row.id, { width: e.target.value })} className="!min-h-9 text-xs" />
                  </Field>
                  <Field label="Qty *">
                    <NumInput value={row.qty} onValue={(v) => updateItem(row.id, { qty: v })} className="!min-h-9 text-xs" placeholder="0" />
                  </Field>
                  <Field label="Unit">
                    <Select value={row.unit} onChange={(e) => updateItem(row.id, { unit: e.target.value as Measure })} className="!min-h-9 text-xs">
                      <option value="kg">kg</option>
                      <option value="m">m</option>
                    </Select>
                  </Field>
                  <Field label="Rate (₹)">
                    <NumInput value={row.rate} onValue={(v) => updateItem(row.id, { rate: v })} className="!min-h-9 text-xs" placeholder="0" />
                  </Field>
                  <button
                    type="button"
                    onClick={() => items.length > 1 && setItems((r) => r.filter((x) => x.id !== row.id))}
                    className="mb-1 rounded px-2 py-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    title="Remove row"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-4 pt-1 text-sm font-bold text-slate-900">
              {totalKg > 0 && <span className="text-emerald-700">{num3(totalKg)} kg</span>}
              {totalM > 0 && <span className="text-indigo-700">{num3(totalM)} m</span>}
              <span>Total: {money(totalValue)}</span>
            </div>
          </div>

          <Field label="Notes (optional)">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Payment terms, shade instructions, delivery note…" />
          </Field>
        </div>
      </Modal>

      <QuickAddSupplierModal
        open={quickAdd?.kind === 'supplier'}
        initial={quickAdd?.kind === 'supplier' ? { name: quickAdd.name, city: supplierLocation, transportName } : undefined}
        onClose={() => setQuickAdd(null)}
        onSaved={(sup) => {
          setSupplierName(sup.name)
          if (!supplierLocation.trim() && sup.city) setSupplierLocation(sup.city)
          if (!transportName.trim() && sup.transportName) setTransportName(sup.transportName)
          setQuickAdd(null)
        }}
      />
      <QuickAddTransportModal
        open={quickAdd?.kind === 'transport'}
        initial={quickAdd?.kind === 'transport' ? { name: quickAdd.name } : undefined}
        onClose={() => setQuickAdd(null)}
        onSaved={(tr) => {
          setTransportName(tr.name)
          setQuickAdd(null)
        }}
      />
      <QuickAddFabricModal
        open={quickAdd?.kind === 'fabric'}
        initial={quickAdd?.kind === 'fabric' ? { name: quickAdd.name, supplierName } : undefined}
        onClose={() => setQuickAdd(null)}
        onSaved={(fab) => {
          if (quickAdd?.kind === 'fabric') {
            updateItem(quickAdd.rowId, {
              fabricName: fab.name,
              rate: fab.purchaseRate > 0 ? String(fab.purchaseRate) : '',
              gsm: fab.gsm,
              width: fab.width,
              unit: fab.purchaseUnit.toLowerCase().startsWith('m') ? 'm' : 'kg',
            })
          }
          setQuickAdd(null)
        }}
      />
    </>
  )
}
