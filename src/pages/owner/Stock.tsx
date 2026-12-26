import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { BackLink } from '../../components/shared'
import { Button, Card, Combo, cx, DataList, EmptyState, Field, Icon, Input, NumInput, PageTitle, Segmented, useRun } from '../../components/ui'
import { BOM_UNITS } from '../../data/constants'
import { fabricSummaries, inwardFabricOfPiece, pieceAvailable, pieceUnit, round3 } from '../../data/derived'
import { measureName, money, num, qty, toNum } from '../../data/format'
import { useData } from '../../data/store'

export default function Stock() {
  const { db, saveMaterial, deleteMaterial } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const [tab, setTab] = useState<'fabric' | 'materials'>('fabric')
  const [selectedLeftoverKeys, setSelectedLeftoverKeys] = useState<string[]>([])
  const [mName, setMName] = useState('')
  const [mUnit, setMUnit] = useState('pcs')
  const [mRate, setMRate] = useState('')
  const [mStock, setMStock] = useState('')
  const [editingMatId, setEditingMatId] = useState<string | null>(null)

  const groups = fabricSummaries(db)
  const materials = db.materials ?? []

  const collectedLeftovers = db.inwards.flatMap((inw) => {
    if (inw.kind !== 'balanceReturn') return []
    return inw.pieces
      .filter((pc) => pieceAvailable(pc) > 0.004)
      .map((pc) => ({
        key: `${inw.id}/${pc.id}`,
        inward: inw,
        piece: pc,
        fabric: inwardFabricOfPiece(inw, pc).name.trim() || inw.fabric || '',
        measure: pieceUnit(inw, pc),
        avail: pieceAvailable(pc),
      }))
  })

  const addMat = () => {
    if (
      run(
        () =>
          saveMaterial(
            {
              name: mName,
              unit: mUnit,
              rate: toNum(mRate),
              stockQty: mStock.trim() ? toNum(mStock) : undefined,
            },
            editingMatId ?? undefined,
          ),
        editingMatId ? `${mName.trim()} updated ✓` : `${mName.trim()} saved ✓`,
      )
    ) {
      setEditingMatId(null)
      setMName('')
      setMRate('')
      setMStock('')
    }
  }

  const editMat = (m: (typeof materials)[number]) => {
    setEditingMatId(m.id)
    setMName(m.name)
    setMUnit(m.unit)
    setMRate(String(m.rate))
    setMStock(m.stockQty != null ? String(m.stockQty) : '')
  }

  return (
    <>
      <BackLink to="/masters" label="Masters" />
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
        <div className="space-y-4">
          {collectedLeftovers.length > 0 && (
            <Card
              title={`Collected Leftover Pieces (${collectedLeftovers.length})`}
              action={
                selectedLeftoverKeys.length > 0 ? (
                  <Button
                    className="!min-h-9 !px-3 text-xs"
                    onClick={() => navigate(`/production/new?leftoverKeys=${encodeURIComponent(selectedLeftoverKeys.join(','))}`)}
                  >
                    Use Selected ({selectedLeftoverKeys.length}) in New Production →
                  </Button>
                ) : (
                  <span className="text-xs text-slate-500">Pick leftovers to make Lowers / Shorts</span>
                )
              }
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {collectedLeftovers.map((item) => {
                  const isSel = selectedLeftoverKeys.includes(item.key)
                  return (
                    <div
                      key={item.key}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('input')) return
                        setSelectedLeftoverKeys((prev) => (prev.includes(item.key) ? prev.filter((k) => k !== item.key) : [...prev, item.key]))
                      }}
                      className={cx(
                        'flex cursor-pointer items-center justify-between gap-2 rounded-lg border p-2.5 text-xs transition',
                        isSel ? 'border-indigo-400 bg-indigo-50/50 ring-2 ring-indigo-200' : 'border-slate-200 bg-white hover:border-indigo-300',
                      )}
                    >
                      <label className="flex min-w-0 cursor-pointer items-start gap-2">
                        <input
                          type="checkbox"
                          checked={isSel}
                          onChange={() =>
                            setSelectedLeftoverKeys((prev) => (prev.includes(item.key) ? prev.filter((k) => k !== item.key) : [...prev, item.key]))
                          }
                          className="mt-0.5 size-4 rounded"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{item.fabric}</p>
                          <p className="truncate text-[11px] text-slate-500">
                            {item.inward.no}
                            {item.piece.remarks ? ` · ${item.piece.remarks}` : ''}
                          </p>
                        </div>
                      </label>
                      <div className="shrink-0 text-right">
                        <span className="font-bold text-emerald-700">{qty(item.avail, item.measure)}</span>
                        {item.measure === 'kg' && <span className="block text-[10px] text-emerald-700/80">{Math.round(item.avail * 1000)} g</span>}
                      </div>
                    </div>
                  )
                })}
              </div>
              {selectedLeftoverKeys.length > 0 && (() => {
                const picked = collectedLeftovers.filter((x) => selectedLeftoverKeys.includes(x.key))
                const sumKg = round3(picked.filter((x) => x.measure === 'kg').reduce((s, x) => s + x.avail, 0))
                const sumM = round3(picked.filter((x) => x.measure === 'm').reduce((s, x) => s + x.avail, 0))
                return (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900">
                    <span>
                      Selected: <b>{picked.length}</b> leftover piece{picked.length === 1 ? '' : 's'}
                      {sumKg > 0 ? ` · ${qty(sumKg, 'kg')} (${Math.round(sumKg * 1000)} g)` : ''}
                      {sumM > 0 ? ` · ${qty(sumM, 'm')}` : ''}
                    </span>
                    <button type="button" onClick={() => setSelectedLeftoverKeys([])} className="font-semibold text-slate-500 hover:text-slate-800">
                      Clear
                    </button>
                  </div>
                )
              })()}
            </Card>
          )}

          {groups.length === 0 ? (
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
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <Card
            title={editingMatId ? 'Edit raw material' : 'Add / update raw material'}
            action={
              editingMatId ? (
                <Button
                  variant="secondary"
                  className="!min-h-8 !px-2.5 text-xs"
                  onClick={() => {
                    setEditingMatId(null)
                    setMName('')
                    setMRate('')
                    setMStock('')
                  }}
                >
                  Cancel
                </Button>
              ) : undefined
            }
          >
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
              <Button onClick={addMat}>{editingMatId ? 'Update Material' : 'Save Material'}</Button>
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
                  label: 'Actions',
                  className: 'w-36 text-right',
                  cell: (m) => (
                    <div className="flex justify-end gap-1.5">
                      <Button variant="secondary" className="!min-h-8 !px-2.5 text-xs" onClick={() => editMat(m)}>
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        className="!min-h-8 !px-2.5 text-xs"
                        onClick={() => {
                          if (!window.confirm(`Delete material "${m.name}"?`)) return
                          run(() => deleteMaterial(m.id), 'Removed')
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  ),
                },
              ]}
              card={(m) => (
                <div className="space-y-2">
                  <div>
                    <div className="font-semibold text-slate-900">{m.name}</div>
                    <div className="text-sm text-slate-600">
                      {money(m.rate)} / {m.unit}
                      {m.stockQty != null && ` · ${num(m.stockQty)} ${m.unit} in stock`}
                    </div>
                  </div>
                  <div className="flex gap-2 border-t border-slate-100 pt-2">
                    <Button variant="secondary" className="!min-h-8 flex-1 text-xs" onClick={() => editMat(m)}>Edit</Button>
                    <Button
                      variant="danger"
                      className="!min-h-8 flex-1 text-xs"
                      onClick={() => {
                        if (!window.confirm(`Delete material "${m.name}"?`)) return
                        run(() => deleteMaterial(m.id), 'Removed')
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              )}
            />
          )}
        </div>
      )}
    </>
  )
}
