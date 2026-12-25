import { useNavigate } from 'react-router'
import { Button, Icon, useToast } from '../components/ui'
import { unitInfo, USERS } from '../data/constants'
import { useData } from '../data/store'

export default function Login() {
  const { login, resetDemo, clearAll } = useData()
  const navigate = useNavigate()
  const toast = useToast()

  return (
    <div className="min-h-dvh bg-slate-50 px-4 py-8 md:py-16">
      <div className="mx-auto max-w-md">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-indigo-600 text-lg font-bold text-white">G</span>
          <h1 className="text-2xl font-bold text-slate-900">Garments</h1>
          <p className="mt-1 text-sm text-slate-500">Production app · Who is using it?</p>
        </div>

        <div className="space-y-2">
          {USERS.map((u) => {
            const tag = u.role === 'owner' ? null : unitInfo(u.role)
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  login(u)
                  navigate(u.role === 'owner' ? '/home' : '/u/new', { replace: true })
                }}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-left shadow-sm hover:border-indigo-300 hover:bg-indigo-50/40"
              >
                <span
                  className={
                    tag
                      ? `size-3 shrink-0 rounded-full ${tag.dot}`
                      : 'size-3 shrink-0 rounded-full bg-indigo-600'
                  }
                />
                <span className="flex-1 text-base font-semibold text-slate-900">{u.name}</span>
                <Icon name="chevron" className="text-slate-400" />
              </button>
            )
          })}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-2 text-center">
          <Button
            variant="ghost"
            onClick={() => {
              resetDemo()
              toast.ok('Demo data reset · all inward stock available ✓')
            }}
          >
            Reset demo data
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              clearAll()
              toast.ok('Started over · inwards & saved data kept ✓')
            }}
          >
            Start over
          </Button>
          <p className="mt-1 w-full text-xs text-slate-400">Demo login · data is saved in this browser only</p>
        </div>
      </div>
    </div>
  )
}
