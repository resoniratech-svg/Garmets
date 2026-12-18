import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, Card, Combo, DataList, EmptyState, Field, Icon, Input, NumInput, PageTitle, Segmented, useRun } from '../../components/ui'
import { BOM_UNITS } from '../../data/constants'
import { fabricSummaries } from '../../data/derived'
import { measureName, money, num, qty, toNum } from '../../data/format'
import { useData } from '../../data/store'

export default function Stock() {
  const { db, saveMaterial, deleteMaterial } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const [tab, setTab] = useState<'fabric' | 'materials'>('fabric')
  const [mName, setMName] = useState('')
  const [mUnit, setMUnit] = useState('pcs')
  const [mRate, setMRate] = useState('')
  const [mStock, setMStock] = useState('')

  const groups = fabricSummaries(db)
  const materials = db.materials ?? []

  const addMat = () => {
    if (
      run(
        () =>
          saveMaterial({
            name: mName,
            unit: mUnit,
            rate: toNum(mRate),
            stockQty: mStock.trim() ? toNum(mStock) : undefined,
          }),
        `${mName.trim()} saved ✓`,
      )
    ) {
      setMName('')
      setMRate('')
      setMStock('')
    }
  }

  return (
    <>
      <PageTitle title="Fabric Master (Stock)" sub="Fabric stock & raw material inventory" />

      <div className="mb-4 max-w-sm">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'fabric', label: `Fabric Stock (${groups.length})` },
            { value: 'materials', label: `Raw Materials (${materials.length})` },
          ]}
        />
      </div>

      {tab === 'fabric' ? (
        groups.length === 0 ? (
          <EmptyState title="No fabric in stock" text="Add an inward to fill the stock." />
        ) : (
          <DataList
            rows={groups}
            rowKey={(g) => g.key}
            onOpen={(g) => navigate(`/fabric-master/${encodeURIComponent(g.key)}`)}
            columns={[
              { label: 'Fabric', cell: (g) => <span className="font-semibold text-slate-900">{g.fabric}</span> },
              { label: 'Unit', cell: (g) => (g.measure === 'kg' ? 'Kgs' : 'Meters') },
              { label: 'Received', cell: (g) => qty(g.received, g.measure) },
              { label: 'Used', cell: (g) => <span className="text-slate-600">{qty(g.used, g.measure)}</span> },
              {
                label: 'Used for production',
                cell: (g) =>
                  g.uses.length === 0 ? (
                    <span className="text-slate-400">—</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {g.uses.map((u) => {
                        const code = u.production.style.styleId || u.production.style.styleName
                        return (
                          <Link
                            key={u.production.id}
                            to={`/production/${u.production.id}`}
                            onClick={(e) => e.stopPropagation()}
                            title={`${u.production.style.styleName} / ${u.production.style.styleId} · ${qty(u.qty, g.measure)}`}
                            className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-indigo-700 hover:bg-indigo-100"
                          >
                            <span>{u.production.no}</span>
                            {code && <span className="font-normal text-indigo-600/80">· {code}</span>}
                          </Link>
                        )
                      })}
                    </div>
                  ),
              },
              { label: 'Remaining', cell: (g) => <span className="font-bold text-emerald-700">{qty(g.left, g.measure)}</span> },
              { label: 'Lumps', cell: (g) => g.lumps },
              { label: 'Rolls', cell: (g) => g.rolls },
              { label: '', cell: () => <Icon name="chevron" className="text-slate-400" />, className: 'w-10' },
            ]}
            card={(g) => (
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900">
                    {g.fabric} <span className="text-xs font-normal text-slate-500">({measureName(g.measure)})</span>
                  </div>
                  <div className="text-sm text-slate-500">
                    {qty(g.received, g.measure)} received · {qty(g.used, g.measure)} used
                  </div>
                  {g.uses.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {g.uses.map((u) => {
                        const code = u.production.style.styleId || u.production.style.styleName
                        return (
                          <span key={u.production.id} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                            {u.production.no}
                            {code ? ` · ${code}` : ''}
                          </span>
                        )
                      })}
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold text-emerald-700">{qty(g.left, g.measure)}</div>
                  <div className="text-xs text-slate-500">remaining</div>
                </div>
                <Icon name="chevron" className="text-slate-400" />
              </div>
            )}
          />
        )
      ) : (
        <div className="space-y-4">
          <Card title="Add / update raw material">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.5fr_8rem_9rem_9rem_auto] lg:items-end">
              <Field label="Material Name" required>
                <Input value={mName} onChange={(e) => setMName(e.target.value)} placeholder="e.g. Shirt Buttons" />
              </Field>
              <Field label="Unit">
                <Combo value={mUnit} options={BOM_UNITS} onValue={setMUnit} placeholder="gross / kg / pcs" />
              </Field>
              <Field label="Purchase Rate (₹)" required>
                <NumInput value={mRate} onValue={setMRate} placeholder="e.g. 120" />
              </Field>
              <Field label="Stock Qty (opt.)">
                <NumInput value={mStock} onValue={setMStock} placeholder="e.g. 50" />
              </Field>
              <Button onClick={addMat}>Save Material</Button>
            </div>
            <p className="mt-2 text-xs text-slate-500">Standard conversions supported in BOM: 1 Gross = 144 Pieces · 1 Dozen = 12 Pieces · 1 KG = 1,000 Grams.</p>
          </Card>

          {materials.length === 0 ? (
            <EmptyState title="No raw materials added yet" text="Add materials like Shirt Buttons, Sewing Thread, Collar Fusing, and Labels above." />
          ) : (
            <DataList
              rows={materials}
              rowKey={(m) => m.id}
              columns={[
                { label: 'Material', cell: (m) => <span className="font-semibold text-slate-900">{m.name}</span> },
                { label: 'Unit', cell: (m) => m.unit },
                { label: 'Purchase Rate', cell: (m) => `${money(m.rate)}/${m.unit}` },
                { label: 'Stock Qty', cell: (m) => (m.stockQty != null ? `${num(m.stockQty)} ${m.unit}` : '—') },
                {
                  label: '',
                  className: 'w-20 text-right',
                  cell: (m) => (
                    <button
                      type="button"
                      onClick={() => run(() => deleteMaterial(m.id), 'Removed')}
                      className="text-xs font-semibold text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  ),
                },
              ]}
              card={(m) => (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">{m.name}</div>
                    <div className="text-sm text-slate-600">
                      {money(m.rate)} / {m.unit}
                      {m.stockQty != null && ` · ${num(m.stockQty)} ${m.unit} in stock`}
                    </div>
                  </div>
                  <button type="button" onClick={() => run(() => deleteMaterial(m.id), 'Removed')} className="text-xs font-semibold text-red-600">
                    Delete
                  </button>
                </div>
              )}
            />
          )}
        </div>
      )}
    </>
  )
}
