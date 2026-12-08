import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { isBilled } from '../../shared/domain'
import type { PublicView } from '../../shared/types'
import { api, connect } from '../api'
import { CartPanel, MenuGrid, useCart } from '../menu'
import { clock, money, toast } from '../store'
import { Button, Empty, StatusBadge, Tabs } from '../ui'

export default function Qr() {
  const { token = '' } = useParams()
  const [view, setView] = useState<PublicView | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'carta' | 'pedidos'>('carta')
  const cart = useCart()
  const load = () => api<PublicView>(`/qr/${token}`).then((v) => { setView(v); setError('') }).catch((e: Error) => setError(e.message))
  useEffect(() => {
    load()
    return connect(`/ws?qr=${encodeURIComponent(token)}`, null, { open: load, message: load, down() {} })
  }, [token])
  if (!view) return <div className="mx-auto max-w-md p-6 pt-20 text-center">{error ? <><h1 className="mb-2 text-2xl font-bold">No pudimos abrir la carta</h1><p className="mb-4 text-muted">{error}</p><Button onClick={load}>Reintentar</Button></> : <p className="text-muted">Abriendo la carta…</p>}</div>
  return (
    <div className="min-h-dvh pb-24 lg:pb-8">
      <header className="bg-ink px-4 py-6 text-white"><div className="mx-auto flex max-w-6xl items-end justify-between gap-4"><h1 className="text-3xl leading-none font-bold">{view.restaurantName}</h1><p className="shrink-0 rounded-lg bg-aji px-3 py-1 font-bold text-ink">{view.table.name}</p></div></header>
      <main className="mx-auto max-w-6xl p-4">
        {view.canOrder ? <div className="mb-4"><Tabs label="Secciones" value={tab} onChange={setTab} options={[{ value: 'carta', label: 'Carta' }, { value: 'pedidos', label: 'Mis pedidos', count: view.orders.length }]} /></div> : <p className="mb-4 rounded-xl bg-aji-soft px-4 py-3 font-medium">Elige con calma y haz tu pedido al mozo.</p>}
        {!view.canOrder ? <MenuGrid {...view} /> : tab === 'carta' ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]"><MenuGrid {...view} cart={cart} />
            <div><CartPanel cart={cart} {...view} onConfirm={async () => {
              try {
                await api(`/qr/${token}/orders`, { body: { id: cart.requestId, items: cart.lines.map(({ dishId, qty, notes }) => ({ dishId, qty, notes })) } })
                await load(); setTab('pedidos'); toast('Recibimos tu pedido'); return true
              } catch (e) { toast((e as Error).message, 'error'); load(); return false }
            }} /></div></div>
        ) : (
          <div className="mx-auto max-w-xl space-y-4">
            {!view.orders.length && <Empty title="Aún no has pedido">Elige algo de la carta.</Empty>}
            {[...view.orders].reverse().map((o) => (
              <article key={o.id} className="card p-4"><header className="mb-2 flex items-center justify-between"><h2 className="text-lg font-bold">Pedido #{o.number} <span className="font-sans text-base font-normal text-muted">{clock(o.createdAt)}</span></h2><StatusBadge status={o.status} /></header>
                <ul className="divide-y divide-line">{o.items.map((i) => <li key={i.id} className="flex items-start justify-between gap-3 py-2"><div><p className={isBilled(i.status) ? '' : 'text-muted line-through'}>{i.qty} × {i.name}</p>{i.notes && <p className="text-sm text-muted">{i.notes}</p>}</div><div className="flex flex-col items-end gap-1"><span className="tabular-nums">{money(i.unitCents * i.qty)}</span>{i.status !== o.status && <StatusBadge status={i.status} />}</div></li>)}</ul></article>
            ))}
            {view.orders.length > 0 && <div className="card p-4"><p className="flex justify-between text-xl font-bold"><span>Total de la mesa</span><span className="tabular-nums">{money(view.totalCents)}</span></p>{view.paidCents > 0 && <p className="mt-1 flex justify-between text-muted"><span>Pagado</span><span className="tabular-nums">{money(view.paidCents)}</span></p>}<p className="mt-2 text-muted">Paga en caja o pide la cuenta a tu mozo.</p></div>}
          </div>
        )}
      </main>
    </div>
  )
}
