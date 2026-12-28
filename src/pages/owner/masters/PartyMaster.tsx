import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { BackLink } from '../../../components/shared'
import {
  Badge,
  Button,
  Card,
  Combo,
  cx,
  DataList,
  EmptyState,
  Field,
  Input,
  Modal,
  PageTitle,
  Segmented,
  useRun,
} from '../../../components/ui'
import { withUsed } from '../../../data/derived'
import { fmtDate, num } from '../../../data/format'
import { ensureMasters, JOB_WORK_TYPES, SUPPLIER_CATEGORIES } from '../../../data/mastersSeed'
import { supplierPurchaseStats, supplierTransportsList } from '../../../data/purchaseStats'
import { useData } from '../../../data/store'
import type { CustomerMaster, JobUnitMaster, SupplierMaster } from '../../../data/types'

type PartyTab = 'suppliers' | 'customers' | 'jobUnits'

export default function PartyMaster() {
  const { db } = useData()
  const [params] = useSearchParams()
  const m = ensureMasters(db.masters)
  const initialTab = (params.get('tab') as PartyTab | null) ?? 'suppliers'
  const [tab, setTab] = useState<PartyTab>(
    initialTab === 'customers' || initialTab === 'jobUnits' ? initialTab : 'suppliers',
  )

  return (
    <>
      <BackLink to="/masters" label="Masters" />
      <PageTitle
        title="Party Master"
        sub="Manage Suppliers, Customers & Job Work Units"
      />
      <div className="mb-4 max-w-lg">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'suppliers', label: `Suppliers (${m.suppliers.length})` },
            { value: 'customers', label: `Customers (${m.customers.length})` },
            { value: 'jobUnits', label: `Job Units (${m.jobUnits.length})` },
          ]}
        />
      </div>

      {tab === 'suppliers' && <SuppliersSection />}
      {tab === 'customers' && <CustomersSection />}
      {tab === 'jobUnits' && <JobUnitsSection />}
    </>
  )
}

/* ==================== Suppliers ==================== */

const EMPTY_SUPPLIER: Omit<SupplierMaster, 'id'> = {
  name: '',
  mobile: '',
  category: '',
  address: '',
  city: '',
  pinNo: '',
  state: '',
  gstNo: '',
  gstStateCode: '',
  transportName: '',
  crossingTransport: '',
  transports: [],
}

function SuppliersSection() {
  const { db, saveSupplier, deleteSupplier } = useData()
  const run = useRun()
  const m = ensureMasters(db.masters)
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [extraTr, setExtraTr] = useState('')
  const [editing, setEditing] = useState<SupplierMaster | 'new' | null>(null)
  const [form, setForm] = useState(EMPTY_SUPPLIER)

  const transportOpts = useMemo(
    () =>
      withUsed(
        [],
        [...m.transports.map((t) => t.name), ...db.inwards.map((i) => i.transport ?? '')],
      ),
    [m.transports, db.inwards],
  )
  const categoryOpts = useMemo(
    () => withUsed(SUPPLIER_CATEGORIES, m.suppliers.map((s) => s.category)),
    [m.suppliers],
  )

  const rows = m.suppliers.filter((s) => {
    if (!q.trim()) return true
    const t = q.trim().toLowerCase()
    return [s.name, s.mobile, s.category, s.city, s.state, s.gstNo, s.transportName].some((v) =>
      v.toLowerCase().includes(t),
    )
  })

  const openNew = () => {
    setForm(EMPTY_SUPPLIER)
    setExtraTr('')
    setEditing('new')
  }
  const openEdit = (s: SupplierMaster) => {
    const linked = supplierTransportsList(s, db.inwards, s.name)
    setForm({
      name: s.name,
      mobile: s.mobile,
      category: s.category,
      address: s.address,
      city: s.city,
      pinNo: s.pinNo,
      state: s.state,
      gstNo: s.gstNo,
      gstStateCode: s.gstStateCode ?? '',
      transportName: s.transportName,
      crossingTransport: s.crossingTransport,
      transports: linked,
    })
    setExtraTr('')
    setEditing(s)
  }
  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined
    if (run(() => saveSupplier(form, id), id ? 'Supplier updated ✓' : 'Supplier added ✓')) {
      setEditing(null)
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search supplier name, GST, city, category…"
          className="max-w-sm"
        />
        <Button onClick={openNew}>+ Add Supplier</Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No suppliers yet"
          text="Add suppliers with mobile, category (woven/knitted/packing/accessories/labels & tags), GST & transport."
          action={<Button onClick={openNew}>+ Add Supplier</Button>}
        />
      ) : (
        <DataList
          rows={rows}
          rowKey={(r) => r.id}
          onOpen={openEdit}
          columns={[
            { label: 'Supplier Name', cell: (r) => <span className="font-semibold text-slate-900">{r.name}</span> },
            { label: 'Category', cell: (r) => (r.category ? <Badge tone="indigo">{r.category}</Badge> : '—') },
            { label: 'Mobile', cell: (r) => r.mobile || '—' },
            { label: 'City / State', cell: (r) => [r.city, r.state].filter(Boolean).join(', ') || '—' },
            {
              label: 'GST No',
              cell: (r) =>
                r.gstNo || r.gstStateCode ? (
                  <div className="text-xs">
                    <div>{r.gstNo || '—'}</div>
                    {r.gstStateCode && <div className="text-slate-500">State Code: {r.gstStateCode}</div>}
                  </div>
                ) : (
                  '—'
                ),
            },
            {
              label: 'Transport',
              cell: (r) => {
                const list = supplierTransportsList(r, db.inwards, r.name)
                if (!list.length) return '—'
                return (
                  <div className="flex flex-wrap gap-1">
                    {list.map((t) => (
                      <Badge key={t} tone="grey">
                        {t}
                      </Badge>
                    ))}
                  </div>
                )
              },
            },
            {
              label: 'Purchases',
              cell: (r) => {
                const st = supplierPurchaseStats(db.inwards, r.name)
                if (!st.bills) return <span className="text-slate-400">0 bills</span>
                return (
                  <div onClick={(e) => e.stopPropagation()} className="text-xs">
                    <Link
                      to={`/masters/purchase?tab=history&q=${encodeURIComponent(r.name)}`}
                      className="font-semibold text-indigo-700 hover:underline"
                    >
                      {st.bills} {st.bills === 1 ? 'bill' : 'bills'}
                    </Link>
                    <div className="text-slate-500">
                      {[st.kgTotal > 0 ? `${num(st.kgTotal)} kg` : '', st.mTotal > 0 ? `${num(st.mTotal)} m` : ''].filter(Boolean).join(' + ')}
                      {st.lastDate ? ` · ${fmtDate(st.lastDate)}` : ''}
                    </div>
                  </div>
                )
              },
            },
            {
              label: 'Actions',
              className: 'w-36 text-right',
              cell: (r) => (
                <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <Button variant="secondary" className="!min-h-8 !px-2.5 text-xs" onClick={() => openEdit(r)}>
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    className="!min-h-8 !px-2.5 text-xs"
                    onClick={() => {
                      if (!window.confirm(`Delete supplier "${r.name}"?`)) return
                      run(() => deleteSupplier(r.id), 'Supplier deleted')
                    }}
                  >
                    Delete
                  </Button>
                </div>
              ),
            },
          ]}
          card={(r) => (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-slate-900">{r.name}</p>
                {r.category && <Badge tone="indigo">{r.category}</Badge>}
              </div>
              <p className="text-sm text-slate-600">
                {[r.mobile, [r.city, r.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ') || '—'}
              </p>
              {r.gstNo && <p className="text-xs text-slate-500">GST: {r.gstNo}</p>}
              <div className="flex gap-2 border-t border-slate-100 pt-2" onClick={(e) => e.stopPropagation()}>
                <Button variant="secondary" className="!min-h-8 flex-1 text-xs" onClick={() => openEdit(r)}>Edit</Button>
                <Button
                  variant="danger"
                  className="!min-h-8 flex-1 text-xs"
                  onClick={() => {
                    if (!window.confirm(`Delete supplier "${r.name}"?`)) return
                    run(() => deleteSupplier(r.id), 'Supplier deleted')
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
          )}
        />
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add Supplier' : `Edit Supplier · ${editing?.name ?? ''}`}
        footer={
          <>
            {editing && editing !== 'new' && (
              <Button
                variant="danger"
                onClick={() => {
                  run(() => deleteSupplier(editing.id), 'Supplier deleted')
                  setEditing(null)
                }}
              >
                Delete
              </Button>
            )}
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={submit}>Save Supplier</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Supplier Name" required>
            <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
          </Field>
          <Field label="Mobile No">
            <Input value={form.mobile} onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))} />
          </Field>
          <Field label="Supplier Category" className="sm:col-span-2">
            <Combo
              value={form.category}
              options={categoryOpts}
              placeholder="Woven Fabric / Knitted Fabric / Packing Material…"
              onValue={(v) => setForm((p) => ({ ...p, category: v }))}
            />
          </Field>
          <Field label="Address" className="sm:col-span-2">
            <Input value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} />
          </Field>
          <Field label="City">
            <Input value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} />
          </Field>
          <Field label="Pin No">
            <Input value={form.pinNo} onChange={(e) => setForm((p) => ({ ...p, pinNo: e.target.value }))} />
          </Field>
          <Field label="State">
            <Input value={form.state} onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))} />
          </Field>
          <Field label="GST No">
            <Input
              value={form.gstNo}
              onChange={(e) => {
                const v = e.target.value
                const codeMatch = v.trim().match(/^(\d{2})/)
                setForm((p) => ({
                  ...p,
                  gstNo: v,
                  gstStateCode: !p.gstStateCode?.trim() && codeMatch ? codeMatch[1] : p.gstStateCode,
                }))
              }}
            />
          </Field>
          <Field label="GST State Code">
            <Input
              value={form.gstStateCode ?? ''}
              onChange={(e) => setForm((p) => ({ ...p, gstStateCode: e.target.value }))}
              placeholder="e.g. 33 / 24 / 36"
              inputMode="numeric"
              maxLength={2}
            />
          </Field>
          <Field label="Transport Name (Primary)">
            <Combo
              value={form.transportName}
              options={transportOpts}
              onValue={(v) => setForm((p) => ({ ...p, transportName: v }))}
            />
          </Field>
          <Field label="Crossing Transport">
            <Combo
              value={form.crossingTransport}
              options={transportOpts}
              onValue={(v) => setForm((p) => ({ ...p, crossingTransport: v }))}
            />
          </Field>
          <Field label="All Linked Transports (for this supplier)" className="sm:col-span-2">
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/50 p-2.5">
              {(form.transports ?? []).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {(form.transports ?? []).map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-indigo-800"
                    >
                      <span>{t}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            transports: (p.transports ?? []).filter((x) => x !== t),
                            transportName: p.transportName === t ? '' : p.transportName,
                          }))
                        }
                        className="text-slate-400 hover:text-red-600"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <Combo
                    value={extraTr}
                    options={transportOpts}
                    onValue={setExtraTr}
                    placeholder="Add another transport for this supplier…"
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="shrink-0"
                  onClick={() => {
                    const clean = extraTr.trim()
                    if (!clean) return
                    setForm((p) => {
                      const cur = p.transports ?? []
                      if (cur.some((x) => x.toLowerCase() === clean.toLowerCase())) return p
                      return {
                        ...p,
                        transports: [...cur, clean],
                        transportName: p.transportName.trim() ? p.transportName : clean,
                      }
                    })
                    setExtraTr('')
                  }}
                >
                  + Add
                </Button>
              </div>
            </div>
          </Field>
        </div>
      </Modal>
    </>
  )
}

/* ==================== Customers ==================== */

const EMPTY_CUSTOMER: Omit<CustomerMaster, 'id'> = {
  name: '',
  mobile: '',
  address: '',
  city: '',
  gstNo: '',
  state: '',
  transport: '',
  crossingTransport: '',
}

function CustomersSection() {
  const { db, saveCustomer, deleteCustomer } = useData()
  const run = useRun()
  const m = ensureMasters(db.masters)
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [editing, setEditing] = useState<CustomerMaster | 'new' | null>(null)
  const [form, setForm] = useState(EMPTY_CUSTOMER)

  const transportOpts = useMemo(
    () =>
      withUsed(
        [],
        [...m.transports.map((t) => t.name), ...db.inwards.map((i) => i.transport ?? '')],
      ),
    [m.transports, db.inwards],
  )

  const rows = m.customers.filter((c) => {
    if (!q.trim()) return true
    const t = q.trim().toLowerCase()
    return [c.name, c.mobile, c.city, c.state, c.gstNo, c.transport].some((v) =>
      v.toLowerCase().includes(t),
    )
  })

  const openNew = () => {
    setForm(EMPTY_CUSTOMER)
    setEditing('new')
  }
  const openEdit = (c: CustomerMaster) => {
    setForm({
      name: c.name,
      mobile: c.mobile,
      address: c.address,
      city: c.city,
      gstNo: c.gstNo,
      state: c.state,
      transport: c.transport,
      crossingTransport: c.crossingTransport,
    })
    setEditing(c)
  }
  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined
    if (run(() => saveCustomer(form, id), id ? 'Customer updated ✓' : 'Customer added ✓')) {
      setEditing(null)
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search customer name, GST, city…"
          className="max-w-sm"
        />
        <Button onClick={openNew}>+ Add Customer</Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No customers yet"
          text="Add customers with mobile, address, city, GST, state & transport preferences."
          action={<Button onClick={openNew}>+ Add Customer</Button>}
        />
      ) : (
        <DataList
          rows={rows}
          rowKey={(r) => r.id}
          onOpen={openEdit}
          columns={[
            { label: 'Customer Name', cell: (r) => <span className="font-semibold text-slate-900">{r.name}</span> },
            { label: 'Mobile', cell: (r) => r.mobile || '—' },
            { label: 'City / State', cell: (r) => [r.city, r.state].filter(Boolean).join(', ') || '—' },
            { label: 'GST No', cell: (r) => r.gstNo || '—' },
            { label: 'Transport', cell: (r) => r.transport || '—' },
            { label: 'Crossing', cell: (r) => r.crossingTransport || '—' },
            {
              label: 'Actions',
              className: 'w-36 text-right',
              cell: (r) => (
                <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <Button variant="secondary" className="!min-h-8 !px-2.5 text-xs" onClick={() => openEdit(r)}>
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    className="!min-h-8 !px-2.5 text-xs"
                    onClick={() => {
                      if (!window.confirm(`Delete customer "${r.name}"?`)) return
                      run(() => deleteCustomer(r.id), 'Customer deleted')
                    }}
                  >
                    Delete
                  </Button>
                </div>
              ),
            },
          ]}
          card={(r) => (
            <div className="space-y-1.5">
              <p className="font-bold text-slate-900">{r.name}</p>
              <p className="text-sm text-slate-600">
                {[r.mobile, [r.city, r.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ') || '—'}
              </p>
              {r.gstNo && <p className="text-xs text-slate-500">GST: {r.gstNo}</p>}
              <div className="flex gap-2 border-t border-slate-100 pt-2" onClick={(e) => e.stopPropagation()}>
                <Button variant="secondary" className="!min-h-8 flex-1 text-xs" onClick={() => openEdit(r)}>Edit</Button>
                <Button
                  variant="danger"
                  className="!min-h-8 flex-1 text-xs"
                  onClick={() => {
                    if (!window.confirm(`Delete customer "${r.name}"?`)) return
                    run(() => deleteCustomer(r.id), 'Customer deleted')
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
          )}
        />
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add Customer' : `Edit Customer · ${editing?.name ?? ''}`}
        footer={
          <>
            {editing && editing !== 'new' && (
              <Button
                variant="danger"
                onClick={() => {
                  run(() => deleteCustomer(editing.id), 'Customer deleted')
                  setEditing(null)
                }}
              >
                Delete
              </Button>
            )}
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={submit}>Save Customer</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Customer Name" required>
            <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
          </Field>
          <Field label="Mobile No">
            <Input value={form.mobile} onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))} />
          </Field>
          <Field label="Address" className="sm:col-span-2">
            <Input value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} />
          </Field>
          <Field label="City">
            <Input value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} />
          </Field>
          <Field label="State">
            <Input value={form.state} onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))} />
          </Field>
          <Field label="GST No" className="sm:col-span-2">
            <Input value={form.gstNo} onChange={(e) => setForm((p) => ({ ...p, gstNo: e.target.value }))} />
          </Field>
          <Field label="Transport">
            <Combo
              value={form.transport}
              options={transportOpts}
              onValue={(v) => setForm((p) => ({ ...p, transport: v }))}
            />
          </Field>
          <Field label="Crossing Transport">
            <Combo
              value={form.crossingTransport}
              options={transportOpts}
              onValue={(v) => setForm((p) => ({ ...p, crossingTransport: v }))}
            />
          </Field>
        </div>
      </Modal>
    </>
  )
}

/* ==================== Job Units ==================== */

const EMPTY_JOB_UNIT: Omit<JobUnitMaster, 'id'> = {
  code: '',
  unitName: '',
  workerName: '',
  mobile: '',
  address: '',
  city: '',
  gstNo: '',
  workTypes: [],
}

function JobUnitsSection() {
  const { db, saveJobUnit, deleteJobUnit } = useData()
  const run = useRun()
  const m = ensureMasters(db.masters)
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [editing, setEditing] = useState<JobUnitMaster | 'new' | null>(null)
  const [form, setForm] = useState(EMPTY_JOB_UNIT)
  const [newWorkType, setNewWorkType] = useState('')

  const allWorkTypes = useMemo(
    () =>
      withUsed(
        JOB_WORK_TYPES,
        [...m.jobUnits.flatMap((j) => j.workTypes), ...form.workTypes],
      ),
    [m.jobUnits, form.workTypes],
  )

  const addManualWorkType = () => {
    const label = newWorkType.trim().replace(/\s+/g, ' ')
    if (!label) return
    const existingMatch = allWorkTypes.find((wt) => wt.toLowerCase() === label.toLowerCase())
    const val = existingMatch ?? label
    setForm((p) => ({
      ...p,
      workTypes: p.workTypes.some((x) => x.toLowerCase() === val.toLowerCase())
        ? p.workTypes
        : [...p.workTypes, val],
    }))
    setNewWorkType('')
  }

  const rows = m.jobUnits.filter((j) => {
    if (!q.trim()) return true
    const t = q.trim().toLowerCase()
    return [j.code, j.unitName, j.workerName, j.mobile, j.city, j.gstNo, ...j.workTypes].some((v) =>
      v.toLowerCase().includes(t),
    )
  })

  const openNew = () => {
    setForm(EMPTY_JOB_UNIT)
    setEditing('new')
  }
  const openEdit = (j: JobUnitMaster) => {
    setForm({
      code: j.code,
      unitName: j.unitName,
      workerName: j.workerName,
      mobile: j.mobile,
      address: j.address,
      city: j.city,
      gstNo: j.gstNo,
      workTypes: [...j.workTypes],
    })
    setEditing(j)
  }
  const toggleWorkType = (wt: string) => {
    setForm((p) => ({
      ...p,
      workTypes: p.workTypes.includes(wt) ? p.workTypes.filter((x) => x !== wt) : [...p.workTypes, wt],
    }))
  }
  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined
    if (run(() => saveJobUnit(form, id), id ? 'Job unit updated ✓' : 'Job unit added ✓')) {
      setEditing(null)
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search unit code, name, worker, work type…"
          className="max-w-sm"
        />
        <Button onClick={openNew}>+ Add Job Unit</Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No job units yet"
          text="Add job work units with code, worker name, mobile, GST & work types (cutting, stitching, finishing, washing, printing, embroidery)."
          action={<Button onClick={openNew}>+ Add Job Unit</Button>}
        />
      ) : (
        <DataList
          rows={rows}
          rowKey={(r) => r.id}
          onOpen={openEdit}
          columns={[
            { label: 'Code', cell: (r) => r.code || '—' },
            { label: 'Unit Name', cell: (r) => <span className="font-semibold text-slate-900">{r.unitName}</span> },
            { label: 'Worker Name', cell: (r) => r.workerName || '—' },
            { label: 'Mobile', cell: (r) => r.mobile || '—' },
            { label: 'City', cell: (r) => r.city || '—' },
            {
              label: 'Job Work Types',
              cell: (r) => (
                <div className="flex flex-wrap gap-1">
                  {r.workTypes.length ? r.workTypes.map((wt) => <Badge key={wt} tone="green">{wt}</Badge>) : '—'}
                </div>
              ),
            },
            {
              label: 'Actions',
              className: 'w-36 text-right',
              cell: (r) => (
                <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <Button variant="secondary" className="!min-h-8 !px-2.5 text-xs" onClick={() => openEdit(r)}>
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    className="!min-h-8 !px-2.5 text-xs"
                    onClick={() => {
                      if (!window.confirm(`Delete job unit "${r.unitName}"?`)) return
                      run(() => deleteJobUnit(r.id), 'Job unit deleted')
                    }}
                  >
                    Delete
                  </Button>
                </div>
              ),
            },
          ]}
          card={(r) => (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-slate-900">{r.unitName}</p>
                {r.code && <Badge tone="grey">{r.code}</Badge>}
              </div>
              <p className="text-sm text-slate-600">
                {[r.workerName, r.mobile, r.city].filter(Boolean).join(' · ') || '—'}
              </p>
              {r.workTypes.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {r.workTypes.map((wt) => <Badge key={wt} tone="green">{wt}</Badge>)}
                </div>
              )}
              <div className="flex gap-2 border-t border-slate-100 pt-2" onClick={(e) => e.stopPropagation()}>
                <Button variant="secondary" className="!min-h-8 flex-1 text-xs" onClick={() => openEdit(r)}>Edit</Button>
                <Button
                  variant="danger"
                  className="!min-h-8 flex-1 text-xs"
                  onClick={() => {
                    if (!window.confirm(`Delete job unit "${r.unitName}"?`)) return
                    run(() => deleteJobUnit(r.id), 'Job unit deleted')
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
          )}
        />
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add Job Unit' : `Edit Job Unit · ${editing?.unitName ?? ''}`}
        footer={
          <>
            {editing && editing !== 'new' && (
              <Button
                variant="danger"
                onClick={() => {
                  run(() => deleteJobUnit(editing.id), 'Job unit deleted')
                  setEditing(null)
                }}
              >
                Delete
              </Button>
            )}
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={submit}>Save Job Unit</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Job Work Unit Code">
            <Input value={form.code} onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))} placeholder="e.g. JW-01" />
          </Field>
          <Field label="Job Work Unit Name" required>
            <Input value={form.unitName} onChange={(e) => setForm((p) => ({ ...p, unitName: e.target.value }))} />
          </Field>
          <Field label="Job Worker Name">
            <Input value={form.workerName} onChange={(e) => setForm((p) => ({ ...p, workerName: e.target.value }))} />
          </Field>
          <Field label="Mobile No">
            <Input value={form.mobile} onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))} />
          </Field>
          <Field label="Address" className="sm:col-span-2">
            <Input value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} />
          </Field>
          <Field label="City">
            <Input value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} />
          </Field>
          <Field label="GST No">
            <Input value={form.gstNo} onChange={(e) => setForm((p) => ({ ...p, gstNo: e.target.value }))} />
          </Field>
          <Field label="Job Work Types" className="sm:col-span-2">
            <Card className="!p-3 space-y-2.5">
              <div className="flex flex-wrap gap-2">
                {allWorkTypes.map((wt) => {
                  const active = form.workTypes.some((x) => x.toLowerCase() === wt.toLowerCase())
                  return (
                    <button
                      key={wt}
                      type="button"
                      onClick={() => toggleWorkType(wt)}
                      className={cx(
                        'min-h-9 rounded-full border px-3 text-sm font-semibold transition',
                        active
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
                      )}
                    >
                      {active ? '✓ ' : ''}
                      {wt}
                    </button>
                  )
                })}
              </div>
              <div className="flex flex-col gap-2 border-t border-slate-100 pt-2.5 sm:flex-row sm:items-center">
                <Input
                  className="flex-1"
                  value={newWorkType}
                  onChange={(e) => setNewWorkType(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addManualWorkType()
                    }
                  }}
                  placeholder="Add new job work type (e.g. Khaja Button, Steam Iron, Checking)"
                />
                <Button
                  type="button"
                  variant="secondary"
                  className="shrink-0"
                  onClick={addManualWorkType}
                >
                  + Add Type
                </Button>
              </div>
            </Card>
          </Field>
        </div>
      </Modal>
    </>
  )
}
