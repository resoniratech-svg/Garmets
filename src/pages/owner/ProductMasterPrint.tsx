import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { PRINT_CELL, PrintShell } from '../../components/PrintShell'
import { cx } from '../../components/ui'
import { bomPerPiece, currentCode, normCode, processChargesSummary, PRODUCT_CATEGORIES, styleCategory, withUsed, type ProductCategory } from '../../data/derived'
import { money, round2 } from '../../data/format'
import { useData } from '../../data/store'

export default function ProductMasterPrint() {
  const { category: categoryParam } = useParams()
  const navigate = useNavigate()
  const activeCategory = categoryParam ? decodeURIComponent(categoryParam) : null
  const { db } = useData()
  const [statusFilter, setStatusFilter] = useState('All')
  const [pagePerCategory, setPagePerCategory] = useState(true)

  const backTo = activeCategory ? `/product-master/category/${encodeURIComponent(activeCategory)}` : '/product-master'
  const backLabel = activeCategory || 'Product Master'

  const hasOther = db.styles.some((s) => styleCategory(s.product, currentCode(s)) === 'Other')
  const allCategories: ProductCategory[] = [...PRODUCT_CATEGORIES, ...(hasOther ? (['Other'] as const) : [])]
  const statuses = useMemo(() => ['All', ...withUsed([], db.styles.map((s) => s.status))], [db.styles])

  const categoryCounts = useMemo(() => {
    const counts = new Map<ProductCategory, number>()
    for (const c of allCategories) counts.set(c, 0)
    for (const s of db.styles) {
      if (statusFilter !== 'All' && s.status.toLowerCase() !== statusFilter.toLowerCase()) continue
      const c = styleCategory(s.product, currentCode(s))
      counts.set(c, (counts.get(c) ?? 0) + 1)
    }
    return counts
  }, [db.styles, statusFilter, allCategories])

  const categoriesToShow: ProductCategory[] = activeCategory ? [activeCategory as ProductCategory] : allCategories

  const sections = categoriesToShow
    .map((cat) => ({
      category: cat,
      styles: db.styles
        .filter((s) => styleCategory(s.product, currentCode(s)).toLowerCase() === cat.toLowerCase())
        .filter((s) => statusFilter === 'All' || s.status.toLowerCase() === statusFilter.toLowerCase())
        .sort((a, b) => normCode(currentCode(a)).localeCompare(normCode(currentCode(b)), undefined, { numeric: true })),
    }))
    .filter((sec) => activeCategory || sec.styles.length > 0)

  const totalCount = sections.reduce((s, sec) => s + sec.styles.length, 0)

  const selectCategory = (cat: string | null) => {
    navigate(cat ? `/product-master/print/${encodeURIComponent(cat)}` : '/product-master/print', { replace: true })
  }

  const controls = (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => selectCategory(null)}
          className={cx(
            'min-h-8 rounded-full border px-3 text-xs font-semibold transition',
            !activeCategory ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
          )}
        >
          All ({db.styles.filter((s) => statusFilter === 'All' || s.status.toLowerCase() === statusFilter.toLowerCase()).length})
        </button>
        {allCategories.map((cat) => {
          const on = activeCategory?.toLowerCase() === cat.toLowerCase()
          const cnt = categoryCounts.get(cat) ?? 0
          return (
            <button
              key={cat}
              type="button"
              onClick={() => selectCategory(cat)}
              className={cx(
                'min-h-8 rounded-full border px-3 text-xs font-semibold transition',
                on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
              )}
            >
              {cat} ({cnt})
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <span>Status</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800"
          >
            {statuses.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </label>
        {!activeCategory && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
            <input type="checkbox" className="size-4" checked={pagePerCategory} onChange={(e) => setPagePerCategory(e.target.checked)} />
            <span>New page per category</span>
          </label>
        )}
      </div>
    </div>
  )

  return (
    <PrintShell
      backTo={backTo}
      backLabel={backLabel}
      title="Product Master"
      subtitle={[
        activeCategory || 'All Categories',
        statusFilter !== 'All' ? statusFilter : '',
        `${totalCount} style${totalCount === 1 ? '' : 's'}`,
      ]
        .filter(Boolean)
        .join(' · ')}
      printLabel={activeCategory ? `🖨 Print ${activeCategory}` : '🖨 Print Product Master'}
      controls={controls}
    >
      {totalCount === 0 ? (
        <p className="mt-6 text-slate-600">No styles match the selected category/status.</p>
      ) : (
        <div className="mt-4 space-y-6">
          {sections.map((sec, secIdx) => (
            <section key={sec.category} className={cx(!activeCategory && pagePerCategory && secIdx > 0 && 'print:break-before-page')}>
              <div className="mb-1.5 flex items-baseline justify-between border-b border-slate-300 pb-1">
                <h2 className="text-sm font-bold uppercase tracking-wide">{sec.category}</h2>
                <span className="text-xs font-medium text-slate-600">
                  {sec.styles.length} style{sec.styles.length === 1 ? '' : 's'}
                </span>
              </div>
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-slate-100 print:bg-slate-100">
                    <th className={`${PRINT_CELL} w-10 text-center font-bold`}>#</th>
                    <th className={`${PRINT_CELL} text-left font-bold`}>Style Name</th>
                    <th className={`${PRINT_CELL} text-left font-bold`}>Style No</th>
                    <th className={`${PRINT_CELL} text-left font-bold`}>Product</th>
                    <th className={`${PRINT_CELL} text-left font-bold`}>Fabric</th>
                    <th className={`${PRINT_CELL} text-left font-bold`}>Sleeves</th>
                    <th className={`${PRINT_CELL} text-left font-bold`}>Pattern</th>
                    <th className={`${PRINT_CELL} text-left font-bold`}>Status</th>
                    <th className={`${PRINT_CELL} text-right font-bold`}>Box</th>
                    <th className={`${PRINT_CELL} text-right font-bold`}>BOM/pc</th>
                    <th className={`${PRINT_CELL} text-right font-bold`}>Chg/pc</th>
                    <th className={`${PRINT_CELL} text-right font-bold`}>Std/pc</th>
                  </tr>
                </thead>
                <tbody>
                  {sec.styles.map((s, idx) => {
                    const b = bomPerPiece(s.bom)
                    const c = processChargesSummary({ charges: s.charges, processCharges: s.processCharges, measure: s.fabricPerPieceUnit ?? 'kg' }, 0, 0).perPiece
                    const std = round2(b + c)
                    return (
                      <tr key={s.id} className="break-inside-avoid">
                        <td className={`${PRINT_CELL} text-center`}>{idx + 1}</td>
                        <td className={`${PRINT_CELL} whitespace-nowrap`}>{s.styleName || '—'}</td>
                        <td className={`${PRINT_CELL} font-semibold whitespace-nowrap`}>{s.styleNo || '—'}</td>
                        <td className={PRINT_CELL}>{s.product || '—'}</td>
                        <td className={PRINT_CELL}>{s.fabric || '—'}</td>
                        <td className={PRINT_CELL}>{s.sleeves || '—'}</td>
                        <td className={PRINT_CELL}>{s.pattern || '—'}</td>
                        <td className={`${PRINT_CELL} whitespace-nowrap`}>{s.status || '—'}</td>
                        <td className={`${PRINT_CELL} text-right whitespace-nowrap`}>{s.boxMode ? `${s.boxMode} pcs` : '—'}</td>
                        <td className={`${PRINT_CELL} text-right whitespace-nowrap`}>{b > 0 ? money(b) : '—'}</td>
                        <td className={`${PRINT_CELL} text-right whitespace-nowrap`}>{c > 0 ? money(c) : '—'}</td>
                        <td className={`${PRINT_CELL} text-right font-semibold whitespace-nowrap`}>{std > 0 ? money(std) : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </section>
          ))}
        </div>
      )}
    </PrintShell>
  )
}
