import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../api'
import { login } from '../store'
import { Button, Field, useBusy } from '../ui'

export function Login() {
  const [restaurant, setRestaurant] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  useEffect(() => { api<{ restaurantName: string }>('/info').then((i) => setRestaurant(i.restaurantName)).catch(() => setRestaurant('Comanda')) }, [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setError('')
    run(() => login(username, password).catch((x: Error) => { setPassword(''); setError(x.message) }))
  }
  return (
    <div className="min-h-dvh bg-ink lg:grid lg:grid-cols-2">
      <img src="/platos/lomo-saltado.webp" alt="" className="h-48 w-full object-cover sm:h-64 lg:h-dvh" />
      <main className="grid place-items-center p-5 py-8">
        <div className="w-full max-w-sm">
          <h1 className="mb-6 min-h-[1lh] text-4xl leading-none font-bold text-white sm:text-5xl">{restaurant}</h1>
          <form onSubmit={submit} className="ticket space-y-4 bg-white p-6">
            <h2 className="text-xl font-bold">Ingreso del personal</h2>
            <Field label="Usuario"><input className="input" required maxLength={30} autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
            <div className="relative">
              <Field label="Contraseña"><input className="input pr-12" required maxLength={100} type={visible ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
              <button type="button" aria-label={visible ? 'Ocultar lo escrito' : 'Mostrar lo escrito'} onClick={() => setVisible(!visible)} className="absolute right-0 bottom-0 grid size-11 place-items-center text-muted">{visible ? <EyeOff size={19} /> : <Eye size={19} />}</button>
            </div>
            {error && <p role="alert" className="font-medium text-rocoto">{error}</p>}
            <Button type="submit" className="w-full" busy={busy}>Ingresar</Button>
          </form>
          <p className="mt-4 text-white/75">¿Eres cliente? Escanea el código QR de tu mesa para ver la carta.</p>
        </div>
      </main>
    </div>
  )
}
