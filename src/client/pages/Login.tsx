import { Banknote, ChefHat, ConciergeBell, QrCode, Settings2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Role, User } from '../../shared/types'
import { api } from '../api'
import { login, ROLE_NAMES, toast } from '../store'
import { Button, ShiftBadge, useBusy } from '../ui'

interface Demo { restaurantName: string; users: User[]; tables: { name: string; qrToken: string }[] }
const ROLES: { role: Role; icon: typeof ChefHat; text: string }[] = [
  { role: 'mozo', icon: ConciergeBell, text: 'Atiende mesas, registra pedidos y entrega.' },
  { role: 'cocina', icon: ChefHat, text: 'Prepara pedidos y avisa cuando están listos.' },
  { role: 'caja', icon: Banknote, text: 'Cobra cuentas y cierra atenciones.' },
  { role: 'admin', icon: Settings2, text: 'Configura carta, mesas y personal.' },
]

export function Login() {
  const [demo, setDemo] = useState<Demo | null>(null)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const load = () => { setError(''); api<Demo>('/demo/users').then(setDemo).catch((e: Error) => setError(e.message)) }
  useEffect(load, [])
  const enter = (id: string) => run(() => login(id).catch((e: Error) => toast(e.message, 'error')))
  return (
    <div className="min-h-dvh bg-ink text-white">
      <div className="mx-auto grid max-w-6xl gap-8 p-5 py-10 lg:grid-cols-[1fr_1.6fr] lg:gap-14 lg:py-20">
        <div>
          <h1 className="text-4xl leading-none font-bold sm:text-6xl">{demo?.restaurantName ?? 'Comanda'}</h1>
          <p className="mt-5 max-w-sm text-lg text-white/80">Elige quién eres para entrar. Abre varias pestañas con usuarios distintos y verás los cambios al instante.</p>
          {demo && (
            <section className="mt-8"><h2 className="flex items-center gap-2 text-lg font-bold"><QrCode size={20} />Entrar como cliente</h2>
              <p className="mt-1 text-white/75">Abre la carta que vería al escanear el QR.</p>
              <div className="mt-3 flex flex-wrap gap-2">{demo.tables.map((t) => <a key={t.qrToken} href={`/qr/${t.qrToken}`} className="inline-flex min-h-11 items-center rounded-lg bg-white/10 px-3 font-medium hover:bg-white/20">{t.name}</a>)}</div>
            </section>
          )}
        </div>
        <div className="grid content-start gap-4 sm:grid-cols-2">
          {error && <div className="rounded-xl bg-white p-5 text-ink sm:col-span-2"><p className="mb-3">{error}</p><Button onClick={load}>Reintentar</Button></div>}
          {!demo && !error && <p className="text-white/70">Cargando usuarios…</p>}
          {demo && ROLES.map(({ role, icon: Icon, text }) => (
            <section key={role} className="ticket bg-white p-5 text-ink">
              <h2 className="flex items-center gap-2 text-xl font-bold"><Icon size={22} className="text-leaf" />{ROLE_NAMES[role]}</h2>
              <p className="mt-1 mb-3 text-muted">{text}</p>
              <ul className="divide-y divide-line border-t border-line">
                {demo.users.filter((u) => u.role === role).map((u) => (
                  <li key={u.id}><button type="button" disabled={busy} onClick={() => enter(u.id)} className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 px-1 py-2 text-left font-semibold hover:text-leaf disabled:opacity-50">{u.name}{role === 'mozo' && <ShiftBadge user={u} />}</button></li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
