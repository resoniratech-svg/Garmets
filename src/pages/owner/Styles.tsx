import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { BackLink } from '../../components/shared'
import { Badge, Button, cx, DataList, EmptyState, Icon, Input, Modal, PageTitle, TextArea, useRun } from '../../components/ui'
import type { SheetStyleInput } from '../../data/api'
import { bomPerPiece, currentCode, isStopped, normCode, processChargesSummary, styleCategory, styleCategoryGroups, withUsed, type Tone } from '../../data/derived'
import { money } from '../../data/format'
import { useData } from '../../data/store'

export const statusTone = (status: string): Tone => {
  const s = status.trim().toLowerCase()
  if (s === 'regular') return 'green'
  if (s === 'suspense') return 'amber'
  if (isStopped(s)) return 'grey'
  return 'indigo'
}

export default function Styles() {
  const { category: categoryParam, fabric: fabricParam } = useParams()
  const activeCategory = categoryParam ? decodeURIComponent(categoryParam) : null
  const activeFabric = fabricParam ? decodeURIComponent(fabricParam) : null
  const activeGroup = activeCategory ?? activeFabric
  const { db, deleteStyle } = useData()
  const run = useRun()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('All')
  const [pasting, setPasting] = useState(false)

  const categoryGroups = useMemo(() => styleCategoryGroups(db.styles), [db.styles])

  // Styles belonging to the chosen category or fabric
  const groupStyles = useMemo(() => {
    if (activeCategory) {
      const target = activeCategory.trim().toLowerCase()
      return db.styles.filter((s) => styleCategory(s.product, currentCode(s)).toLowerCase() === target)
    }
    if (activeFabric) {
      const target = activeFabric.trim().toLowerCase()
      return db.styles.filter((s) => (s.fabric.trim() || 'Other').toLowerCase() === target)
    }
    return []
  }, [db.styles, activeCategory, activeFabric])

  const statuses = useMemo(() => ['All', ...withUsed([], groupStyles.map((s) => s.status))], [groupStyles])

  const filteredStyles = useMemo(() => {
    return groupStyles
      .filter((s) => status === 'All' || s.status.toLowerCase() === status.toLowerCase())
      .filter((s) => {
        if (!q.trim()) return true
        const t = q.trim().toLowerCase()
        return (
          [s.styleName, s.styleNo, s.styleNoRevised, s.product, s.sleeves, s.fabric, s.pattern, s.status].some((v) => v.toLowerCase().includes(t)) ||
          normCode(currentCode(s)).includes(normCode(q))
        )
      })
      .sort((a, b) => normCode(currentCode(a)).localeCompare(normCode(currentCode(b)), undefined, { numeric: true }))
  }, [groupStyles, status, q])

  // Search on the top category list: matches category name OR any style inside that category
  const filteredGroups = useMemo(() => {
    if (!q.trim()) return categoryGroups
    const t = q.trim().toLowerCase()
    return categoryGroups.filter((g) => {
      if (g.category.toLowerCase().includes(t)) return true
      return db.styles.some(
        (s) =>
          styleCategory(s.product, currentCode(s)).toLowerCase() === g.category.toLowerCase() &&
          ([s.styleName, s.styleNo, s.styleNoRevised, s.product, s.fabric, s.pattern, s.status].some((v) => v.toLowerCase().includes(t)) ||
            normCode(currentCode(s)).includes(normCode(q))),
      )
    })
  }, [categoryGroups, db.styles, q])

  const quickSearchMatches = useMemo(() => {
    if (activeGroup || !q.trim()) return []
    const t = q.trim().toLowerCase()
    return db.styles
      .filter(
        (s) =>
          [s.styleName, s.styleNo, s.styleNoRevised, s.product, s.fabric, s.pattern].some((v) => v.toLowerCase().includes(t)) ||
          normCode(currentCode(s)).includes(normCode(q)),
      )
      .slice(0, 12)
  }, [activeGroup, db.styles, q])

  /* ---------------- Screen 2: Styles list inside a Category (or Fabric) ---------------- */
  if (activeGroup) {
    const newUrl = activeCategory
      ? `/product-master/style/new?category=${encodeURIComponent(activeCategory)}`
      : `/product-master/style/new?fabric=${encodeURIComponent(activeFabric ?? '')}`
    const printUrl = activeCategory ? `/product-master/print/${encodeURIComponent(activeCategory)}` : '/product-master/print'
    return (
      <>
        <BackLink to="/product-master" label="Product Master" />
        <PageTitle
          title={activeGroup}
          sub={`${groupStyles.length} style${groupStyles.length === 1 ? '' : 's'} · click a style to edit BOM & charges`}
          action={
            <div className="flex gap-2">
              {groupStyles.length > 0 && (
                <Link to={printUrl}>
                  <Button variant="secondary">🖨 Print</Button>
                </Link>
              )}
              <Button variant="secondary" onClick={() => setPasting(true)}>
                Paste from sheet
              </Button>
              <Link to={newUrl}>
                <Button>+ Add style</Button>
              </Link>
            </div>
          }
        />

        <div className="mb-3 flex flex-wrap gap-2 md:hidden">
          {groupStyles.length > 0 && (
            <Link to={printUrl}>
              <Button variant="secondary">🖨 Print</Button>
            </Link>
          )}
          <Button variant="secondary" className="flex-1" onClick={() => setPasting(true)}>
            Paste from sheet
          </Button>
          <Link to={newUrl} className="flex-1">
            <Button full>+ Add style</Button>
          </Link>
        </div>

        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input className="sm:max-w-xs" placeholder="Search style no, fabric, pattern…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {statuses.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={cx(
                  'min-h-9 rounded-full border px-3 text-sm font-semibold',
                  status === s ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
                )}
              >
                {s}
                {s !== 'All' && <span className="ml-1 opacity-70">{groupStyles.filter((x) => x.status.toLowerCase() === s.toLowerCase()).length}</span>}
              </button>
            ))}
          </div>
        </div>

        {filteredStyles.length === 0 ? (
          <EmptyState title={groupStyles.length === 0 ? `No styles in ${activeGroup} yet` : 'No styles match'} text="Add a style, or try clearing the filter." />
        ) : (
          <DataList
            rows={filteredStyles}
            rowKey={(s) => s.id}
            onOpen={(s) => navigate(`/product-master/style/${s.id}`)}
            columns={[
              { label: 'Style Name', cell: (s) => <span className="whitespace-nowrap">{s.styleName}</span> },
              { label: 'Style No', cell: (s) => <span className="font-semibold whitespace-nowrap text-slate-900">{s.styleNo}</span> },
              { label: 'Product', cell: (s) => s.product },
              { label: 'Fabric', cell: (s) => <span className="whitespace-nowrap">{s.fabric || '—'}</span> },
              { label: 'Sleeves', cell: (s) => s.sleeves },
              { label: 'Pattern', cell: (s) => <span className="text-slate-600">{s.pattern}</span> },
              { label: 'Status', cell: (s) => <Badge tone={statusTone(s.status)}>{s.status || '—'}</Badge> },
              {
                label: 'Box Mode',
                cell: (s) => (s.boxMode ? <span className="font-semibold whitespace-nowrap text-slate-900">{s.boxMode} pcs</span> : <span className="text-slate-300">—</span>),
              },
              {
                label: 'BOM ₹/pc',
                className: 'text-right',
                cell: (s) => {
                  const b = bomPerPiece(s.bom)
                  return b > 0 ? <span className="font-semibold whitespace-nowrap text-slate-900">{money(b)}</span> : <span className="text-slate-300">—</span>
                },
              },
              {
                label: 'Charges ₹/pc',
                className: 'text-right',
                cell: (s) => {
                  const c = processChargesSummary({ charges: s.charges, processCharges: s.processCharges, measure: s.fabricPerPieceUnit ?? 'kg' }, 0, 0).perPiece
                  return c > 0 ? <span className="font-semibold whitespace-nowrap text-slate-900">{money(c)}</span> : <span className="text-slate-300">—</span>
                },
              },
              {
                label: 'Actions',
                className: 'w-36 text-right',
                cell: (s) => (
                  <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="secondary"
                      className="!min-h-8 !px-2.5 text-xs"
                      onClick={() => navigate(`/product-master/style/${s.id}`)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      className="!min-h-8 !px-2.5 text-xs"
                      onClick={() => {
                        if (!window.confirm(`Delete style "${currentCode(s)}"?`)) return
                        run(() => deleteStyle(s.id), 'Style deleted')
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                ),
              },
            ]}
            card={(s) => {
              const b = bomPerPiece(s.bom)
              const c = processChargesSummary({ charges: s.charges, processCharges: s.processCharges, measure: s.fabricPerPieceUnit ?? 'kg' }, 0, 0).perPiece
              return (
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900">
                        {currentCode(s)} <span className="text-sm font-medium text-slate-500">· {s.product}</span>
                      </div>
                      <div className="text-sm text-slate-600">
                        {s.fabric || '—'} · {s.sleeves} · {s.pattern || '—'}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-600">
                        {s.boxMode && <span>{s.boxMode} pcs / box</span>}
                        <span>BOM: <b>{b > 0 ? money(b) : '—'}</b></span>
                        <span>Charges: <b>{c > 0 ? money(c) : '—'}</b></span>
                      </div>
                    </div>
                    <Badge tone={statusTone(s.status)}>{s.status || '—'}</Badge>
                  </div>
                  <div className="flex gap-2 border-t border-slate-100 pt-2" onClick={(e) => e.stopPropagation()}>
                    <Button variant="secondary" className="!min-h-8 flex-1 text-xs" onClick={() => navigate(`/product-master/style/${s.id}`)}>
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      className="!min-h-8 flex-1 text-xs"
                      onClick={() => {
                        if (!window.confirm(`Delete style "${currentCode(s)}"?`)) return
                        run(() => deleteStyle(s.id), 'Style deleted')
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              )
            }}
          />
        )}
        {pasting && <PasteModal onClose={() => setPasting(false)} />}
      </>
    )
  }

  /* ---------------- Screen 1: Categories list ---------------- */
  return (
    <>
      <BackLink to="/masters" label="Masters" />
      <PageTitle
        title="Product Master"
        sub="Categorized by product · tap a category to see its styles, BOM & charges"
        action={
          <div className="flex gap-2">
            {db.styles.length > 0 && (
              <Link to="/product-master/print">
                <Button variant="secondary">🖨 Print</Button>
              </Link>
            )}
            <Button variant="secondary" onClick={() => setPasting(true)}>
              Paste from sheet
            </Button>
          </div>
        }
      />

      <div className="mb-3 flex flex-wrap gap-2 md:hidden">
        {db.styles.length > 0 && (
          <Link to="/product-master/print">
            <Button variant="secondary">🖨 Print</Button>
          </Link>
        )}
        <Button variant="secondary" className="flex-1" onClick={() => setPasting(true)}>
          Paste from sheet
        </Button>
      </div>

      <div className="mb-4">
        <Input className="sm:max-w-sm" placeholder="Search category, fabric or style no…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {filteredGroups.length === 0 ? (
        <EmptyState title={db.styles.length ? 'No category or style matches' : 'No styles yet'} text="Add a style, or paste rows from your PRODUCT MASTER sheet." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredGroups.map((g) => (
            <Link
              key={g.category}
              to={`/product-master/category/${encodeURIComponent(g.category)}`}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-300 hover:bg-indigo-50/30"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-bold text-slate-900">{g.category}</h2>
                  <p className="text-sm text-slate-500">
                    {g.total} style{g.total === 1 ? '' : 's'}
                  </p>
                </div>
                <Icon name="chevron" className="mt-1 shrink-0 text-slate-400" />
              </div>
              {g.total > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {g.regular > 0 && <Badge tone="green">Regular {g.regular}</Badge>}
                  {g.close > 0 && <Badge tone="grey">Close {g.close}</Badge>}
                  {g.suspense > 0 && <Badge tone="amber">Suspense {g.suspense}</Badge>}
                  {g.other > 0 && <Badge tone="indigo">Other {g.other}</Badge>}
                </div>
              )}
            </Link>
          ))}
        </div>
      )}

      {quickSearchMatches.length > 0 && (
        <div className="mt-6">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Matching styles</p>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {quickSearchMatches.map((s) => (
              <Link
                key={s.id}
                to={`/product-master/style/${s.id}`}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-indigo-50/40"
              >
                <span className="min-w-0">
                  <b className="text-slate-900">{currentCode(s)}</b> · {s.fabric} · <span className="text-slate-600">{s.pattern}</span>
                </span>
                <Badge tone={statusTone(s.status)}>{s.status}</Badge>
              </Link>
            ))}
          </div>
        </div>
      )}

      {pasting && <PasteModal onClose={() => setPasting(false)} />}
    </>
  )
}

/** Columns in the same order as the PRODUCT MASTER sheet */
type TextKey = 'styleName' | 'styleNo' | 'styleNoRevised' | 'product' | 'sleeves' | 'fabric' | 'pattern' | 'status' | 'boxMode'
const PASTE_COLS: TextKey[] = ['styleName', 'styleNo', 'styleNoRevised', 'product', 'sleeves', 'fabric', 'pattern', 'status', 'boxMode']

const EMPTY_PASTE: SheetStyleInput = { styleName: '', styleNo: '', styleNoRevised: '', product: '', sleeves: '', fabric: '', pattern: '', status: 'Regular', boxMode: '' }

/** "0.5", "0.5 kg", "0.3m" → number + unit */
function parseFpp(v: string): Pick<SheetStyleInput, 'fabricPerPiece' | 'fabricPerPieceUnit'> {
  const n = parseFloat(v.replace(/[^0-9.]/g, ''))
  if (!(n > 0)) return {}
  return { fabricPerPiece: n, fabricPerPieceUnit: /m/i.test(v.replace(/kg/i, '')) ? 'm' : 'kg' }
}

/** Fixes ALL-CAPS from the sheet: "ROUND NECK TSHIRT" → "Round Neck Tshirt" (keeps codes like TRN 1000) */
const tidy = (k: TextKey, v: string) => {
  const t = v.replace(/\s+/g, ' ').trim()
  if (k === 'styleName' || k === 'styleNo' || k === 'styleNoRevised') return t
  if (k === 'boxMode') return t.replace(/[^0-9]/g, '')
  if (k === 'status') {
    const fixed = STATUS_FIX[t.toLowerCase().replace(/\s+/g, '')]
    if (fixed) return fixed
  }
  // Title Case, but keep short codes like PC, R/N in capitals
  return t
    .split(' ')
    .map((w) => (w.replace(/[^a-z]/gi, '').length <= 2 && w === w.toUpperCase() ? w : w.toLowerCase().replace(/(^|[(/&-])([a-z])/g, (_, a, b) => a + b.toUpperCase())))
    .join(' ')
}

/** Spellings used in the sheet → standard status */
const STATUS_FIX: Record<string, string> = {
  close: 'Close',
  clouse: 'Close',
  closed: 'Close',
  regular: 'Regular',
  suspense: 'Suspense',
  suspence: 'Suspense',
  sportteam: 'Sport Team',
  sportteem: 'Sport Team',
}

export function parsePasted(text: string): SheetStyleInput[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split('\t'))
    .filter((cells) => cells.some((c) => c.trim()))
    .filter((cells) => !/style\s*(name|no)|^old$|^new$/i.test(cells[0]?.trim() ?? '') && !/^(style\s*no|new)$/i.test(cells[1]?.trim() ?? ''))
    .map((cells) => {
      const row = { ...EMPTY_PASTE, status: '' }
      PASTE_COLS.forEach((k, i) => (row[k] = tidy(k, cells[i] ?? '')))
      return { ...row, ...parseFpp(cells[9] ?? '') }
    })
    .filter((r) => r.styleNo || r.styleName)
}

function PasteModal({ onClose }: { onClose: () => void }) {
  const { importStyles } = useData()
  const run = useRun()
  const [text, setText] = useState('')
  const rows = parsePasted(text)

  const doImport = () => {
    let res = { added: 0, updated: 0 }
    if (run(() => (res = importStyles(rows)), () => `Imported ✓ · ${res.added} added, ${res.updated} updated`)) onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Paste from sheet"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={rows.length === 0} onClick={doImport}>
            Import {rows.length} row{rows.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>In your PRODUCT MASTER Google Sheet, select the rows (columns A to H, or up to J with Box Mode and Fabric per piece).</li>
        <li>Copy (Ctrl+C / ⌘C) and paste below.</li>
      </ol>
      <p className="mb-2 text-xs text-slate-500">
        Column order: Style Name · Style No · Style No (revised) · Product · Sleeves · Fabric · Pattern · Status · Box Mode (optional) · Fabric per piece (optional, e.g. 0.5 kg). Header rows are skipped. A row with
        the same Style No and Pattern as an existing one updates it.
      </p>
      <TextArea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste here…" className="font-mono text-xs" />
      {rows.length > 0 && (
        <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-slate-200 text-xs">
          <table className="w-full">
            <tbody>
              {rows.slice(0, 50).map((r, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="px-2 py-1 font-semibold">{currentCode(r)}</td>
                  <td className="px-2 py-1">{r.product}</td>
                  <td className="px-2 py-1">{r.sleeves}</td>
                  <td className="px-2 py-1">{r.fabric}</td>
                  <td className="px-2 py-1">{r.pattern}</td>
                  <td className="px-2 py-1">{r.status}</td>
                  <td className="px-2 py-1">{r.boxMode && `${r.boxMode} pcs`}</td>
                  <td className="px-2 py-1">{r.fabricPerPiece ? `${r.fabricPerPiece} ${r.fabricPerPieceUnit}/pc` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
