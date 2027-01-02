import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { CheckLine } from '../../components/shared'
import { ActionBar, Button, DataList, EmptyState, PageTitle, useRun } from '../../components/ui'
import { inwardDate, inwardFabricTotals, inwardUnit, piecePcsCount, pieceUsed } from '../../data/derived'
import { fmtDate, num3, qty } from '../../data/format'
import { useData } from '../../data/store'
import type { Inward } from '../../data/types'

const pieceCount = (i: Inward) => {
  const l = i.pieces.reduce((s, p) => (p.type === 'Lump' ? s + piecePcsCount(p) : s), 0)
  const r = i.pieces.reduce((s, p) => (p.type !== 'Lump' ? s + piecePcsCount(p) : s), 0)
  return [l && `${l} lump${l > 1 ? 's' : ''}`, r && `${r} roll${r > 1 ? 's' : ''}`].filter(Boolean).join(' · ')
}
const formatInwardQuantities = (i: Inward) => {
  const sum = inwardFabricTotals(i)
  const parts = [
    sum.totalKg > 0 ? `${num3(sum.totalKg)} KG` : '',
    sum.totalM > 0 ? `${num3(sum.totalM)} MTR` : '',
  ].filter(Boolean)
  return parts.length ? parts.join(' + ') : qty(0, inwardUnit(i))
}
const billMatchedTotal = (i: Inward) => {
  const sum = inwardFabricTotals(i)
  return inwardUnit(i) === 'kg' ? sum.totalKg : sum.totalM
}
const fabricNames = (i: Inward) => {
  const names = (i.fabrics ?? []).map((f) => f.name).filter(Boolean)
  return names.length ? names.join(', ') : i.fabric || '—'
}

const inwardThumbs = (i: Inward, colourImages: Record<string, string>): { src: string; alt: string }[] => {
  const seen = new Set<string>()
  const out: { src: string; alt: string }[] = []
  for (const pc of i.pieces) {
    const col = (pc.colour ?? '').trim()
    const key = col.toLowerCase()
    const src = key ? colourImages[key] : undefined
    if (src && !seen.has(src)) {
      seen.add(src)
      out.push({ src, alt: col || 'Cloth' })
    }
  }
  for (const f of i.fabrics ?? []) {
    if (f.image && !seen.has(f.image)) {
      seen.add(f.image)
      out.push({ src: f.image, alt: f.name })
    }
  }
  return out.slice(0, 4)
}

export default function InwardList() {
  const { db, deleteInward } = useData()
  const colourImages = db.colourImages ?? {}
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null)
  const navigate = useNavigate()
  const run = useRun()
  // fabric put back from productions is in Fabric Master (Stock), not in this list
  const inwards = db.inwards.filter((i) => i.kind !== 'balanceReturn')
  const hasUsed = (i: Inward) => i.pieces.some((p) => pieceUsed(p) > 0.004 || Boolean(p.usedIn))
  const handleDelete = (i: Inward) => {
    if (!window.confirm(`Delete inward ${i.no} (${i.supplier})?`)) return
    run(() => deleteInward(i.id), `Inward ${i.no} deleted`)
  }
  const newBtn = (
    <Link to="/inward/new" className="flex-1 md:flex-none">
      <Button full>+ New Inward</Button>
    </Link>
  )
  const printBtn = (
    <Link to="/inward/print" className="flex-1 md:flex-none">
      <Button full variant="secondary">
        🖨 Print
      </Button>
    </Link>
  )

  return (
    <>
      <PageTitle
        title="Inward"
        sub="Fabric bought from suppliers"
        action={
          <div className="flex gap-2">
            {inwards.length > 0 && printBtn}
            {newBtn}
          </div>
        }
      />
      {inwards.length === 0 ? (
        <EmptyState title="No inwards yet — tap + New Inward" />
      ) : (
        <DataList
          rows={inwards}
          rowKey={(i) => i.id}
          onOpen={(i) => navigate(`/inward/${i.id}`)}
          columns={[
            { label: 'Inward No', cell: (i) => <span className="font-semibold text-slate-900">{i.no}</span> },
            { label: 'Supplier', cell: (i) => i.supplier },
            { label: 'GR Date', cell: (i) => fmtDate(inwardDate(i)) },
            {
              label: 'Fabrics',
              className: 'min-w-[180px]',
              cell: (i) => {
                const u = inwardUnit(i)
                const thumbs = inwardThumbs(i, colourImages)
                return (
                  <div className="flex min-w-0 items-center gap-2">
                    {thumbs.length > 0 && (
                      <div className="flex shrink-0 -space-x-1.5">
                        {thumbs.map((t) => (
                          <img
                            key={t.src}
                            src={t.src}
                            alt={t.alt}
                            title={`Click to view ${t.alt}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              setPreview(t)
                            }}
                            className="size-7 cursor-zoom-in rounded-md border border-white object-cover shadow-sm transition hover:z-10 hover:scale-110"
                          />
                        ))}
                      </div>
                    )}
                    <span className="min-w-0 break-words">
                      {fabricNames(i)} ({u === 'kg' ? 'Kgs' : 'Meters'})
                    </span>
                  </div>
                )
              },
            },
            {
              label: 'Pieces',
              cell: (i) => <span className="whitespace-nowrap">{pieceCount(i)}</span>,
            },
            {
              label: 'Quantity',
              cell: (i) => <span className="whitespace-nowrap font-semibold tabular-nums text-slate-900">{formatInwardQuantities(i)}</span>,
            },
            { label: 'Check', cell: (i) => <CheckLine total={billMatchedTotal(i)} bill={i.billQty} measure={inwardUnit(i)} compact /> },
            {
              label: 'Actions',
              className: 'text-right',
              cell: (i) => (
                <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <Button
                    variant="secondary"
                    className="!min-h-8 !px-2.5 text-xs"
                    onClick={() => navigate(`/inward/${i.id}/print`)}
                    title="Print Inward / Invoice / Packing Slip"
                  >
                    🖨 Print
                  </Button>
                  <Button
                    variant="secondary"
                    className="!min-h-8 !px-2.5 text-xs"
                    onClick={() => navigate(`/inward/${i.id}/edit`)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    disabled={hasUsed(i)}
                    title={hasUsed(i) ? 'Used in production' : 'Delete inward'}
                    className="!min-h-8 !px-2.5 text-xs"
                    onClick={() => handleDelete(i)}
                  >
                    Delete
                  </Button>
                </div>
              ),
            },
          ]}
          card={(i) => {
            const u = inwardUnit(i)
            return (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">{i.supplier}</div>
                    <div className="text-sm text-slate-500">
                      {i.no} · GRD {fmtDate(inwardDate(i))}
                    </div>
                  </div>
                  <CheckLine total={billMatchedTotal(i)} bill={i.billQty} measure={u} compact />
                </div>
                <div className="mt-2 text-sm text-slate-700">
                  {fabricNames(i)} · {pieceCount(i)} · <span className="font-semibold">{formatInwardQuantities(i)}</span>
                </div>
                <div className="mt-2 flex gap-2 border-t border-slate-100 pt-2" onClick={(e) => e.stopPropagation()}>
                  <Button
                    variant="secondary"
                    className="!min-h-9 flex-1 text-xs"
                    onClick={() => navigate(`/inward/${i.id}/print`)}
                  >
                    🖨 Print
                  </Button>
                  <Button
                    variant="secondary"
                    className="!min-h-9 flex-1 text-xs"
                    onClick={() => navigate(`/inward/${i.id}/edit`)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    disabled={hasUsed(i)}
                    className="!min-h-9 flex-1 text-xs"
                    onClick={() => handleDelete(i)}
                  >
                    Delete
                  </Button>
                </div>
              </>
            )
          }}
        />
      )}
      <div className="md:hidden">
        <ActionBar>
          {inwards.length > 0 && printBtn}
          {newBtn}
        </ActionBar>
      </div>
      {preview && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreview(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
        >
          <div onClick={(e) => e.stopPropagation()} className="relative w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="text-sm font-bold tracking-wide text-slate-900">{preview.alt}</span>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPreview(null)}
                className="grid size-8 place-items-center rounded-lg text-xl leading-none text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                ×
              </button>
            </div>
            <div className="flex items-center justify-center bg-slate-100 p-4">
              <img src={preview.src} alt={preview.alt} className="max-h-[75dvh] w-full rounded-xl object-contain" />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
