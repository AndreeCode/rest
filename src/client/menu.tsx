import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { bestPromo, priceOf } from '../shared/domain'
import type { Category, Dish, Promotion } from '../shared/types'
import { money } from './store'
import { Badge, Button, Empty, matches, Modal, SearchBox, Tabs, useBusy } from './ui'

export interface CartLine { key: string; dishId: string; qty: number; notes: string }

export function useCart() {
  const [lines, setLines] = useState<CartLine[]>([])
  // El id se conserva si falla el envío: reintentar no duplica el pedido.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  return {
    lines, requestId,
    add: (dishId: string) => setLines((all) => {
      const same = all.find((l) => l.dishId === dishId && !l.notes)
      return same ? all.map((l) => l === same ? { ...l, qty: Math.min(50, l.qty + 1) } : l) : [...all, { key: crypto.randomUUID(), dishId, qty: 1, notes: '' }]
    }),
    update: (key: string, change: Partial<CartLine>) => setLines((all) => all.map((l) => l.key === key ? { ...l, ...change } : l).filter((l) => l.qty > 0)),
    clear: () => { setLines([]); setRequestId(crypto.randomUUID()) },
  }
}
export type Cart = ReturnType<typeof useCart>
interface MenuData { categories: Category[]; dishes: Dish[]; promotions: Promotion[] }

export function MenuGrid({ categories, dishes, promotions, cart }: MenuData & { /** Sin carrito, la carta es solo de consulta. */ cart?: Cart }) {
  const [category, setCategory] = useState('todo')
  const [query, setQuery] = useState('')
  const active = categories.filter((c) => c.active).sort((a, b) => a.sort - b.sort)
  const promos = promotions.filter((p) => p.active)
  const onPromo = (d: Dish) => !!bestPromo(d.id, promotions)
  const shown = dishes.filter((d) => d.active && active.some((c) => c.id === d.categoryId)
    && (category === 'todo' || (category === 'promo' ? onPromo(d) : d.categoryId === category)) && matches(query, d.name, d.description))
  return (
    <div className="min-w-0">
      <div className="mb-4 flex flex-col gap-3">
        <SearchBox value={query} onChange={setQuery} label="Buscar en la carta" />
        <Tabs label="Categorías" value={category} onChange={setCategory} options={[{ value: 'todo', label: 'Todo' }, ...(promos.length ? [{ value: 'promo', label: 'Promociones' }] : []), ...active.map((c) => ({ value: c.id, label: c.name }))]} />
      </div>
      {category === 'promo' && promos.map((p) => <p key={p.id} className="mb-3 rounded-xl bg-aji-soft px-4 py-3"><strong>{p.name}.</strong> {p.description}</p>)}
      {!shown.length && <Empty title="No hay platos con ese filtro" />}
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {shown.map((dish) => {
          const price = priceOf(dish, promotions)
          const qty = (cart?.lines ?? []).filter((l) => l.dishId === dish.id).reduce((n, l) => n + l.qty, 0)
          return (
            <li key={dish.id}>
              <DishCard onAdd={cart && (() => cart.add(dish.id))} disabled={dish.soldOut} selected={qty > 0}>
                <div className="relative aspect-[3/2] w-full bg-leaf-soft">
                  {dish.image && <img src={dish.image} alt="" loading="lazy" className={`size-full object-cover ${dish.soldOut ? 'opacity-50 grayscale' : ''}`} />}
                  {dish.soldOut && <Badge className="absolute top-2 left-2 bg-ink text-white">Agotado</Badge>}
                  {!dish.soldOut && price < dish.priceCents && <Badge className="absolute top-2 left-2 bg-aji text-ink">−{bestPromo(dish.id, promotions).discountPct}%</Badge>}
                  {qty > 0 && <span className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-leaf font-bold text-white">{qty}</span>}
                </div>
                <div className="flex flex-1 flex-col p-3">
                  <span className="leading-tight font-semibold">{dish.name}</span>
                  <span className="mt-1 line-clamp-2 text-sm text-muted">{dish.description}</span>
                  <span className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-2"><strong className="tabular-nums">{money(price)}</strong>{price < dish.priceCents && <s className="text-sm text-muted tabular-nums">{money(dish.priceCents)}</s>}</span>
                </div>
              </DishCard>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function DishCard({ onAdd, disabled, selected, children }: { onAdd?: () => void; disabled: boolean; selected: boolean; children: ReactNode }) {
  const style = 'card relative flex h-full w-full flex-col overflow-hidden text-left'
  if (!onAdd) return <article className={style}>{children}</article>
  return <button type="button" disabled={disabled} onClick={onAdd} className={`${style} transition-colors hover:border-leaf disabled:hover:border-line ${selected ? 'border-leaf ring-1 ring-leaf' : ''}`}>{children}</button>
}

function CartLines({ cart, dishes, promotions }: { cart: Cart } & Pick<MenuData, 'dishes' | 'promotions'>) {
  return (
    <ul className="divide-y divide-line">
      {cart.lines.map((line) => {
        const dish = dishes.find((d) => d.id === line.dishId)
        if (!dish) return <li key={line.key} className="flex items-center justify-between py-3 text-rocoto">Este plato ya no está en la carta<Button variant="ghost" aria-label="Quitar" onClick={() => cart.update(line.key, { qty: 0 })}><Trash2 size={18} /></Button></li>
        return (
          <li key={line.key} className="py-3">
            <div className="flex justify-between gap-3"><span className="font-semibold">{dish.name}</span><span className="tabular-nums">{money(priceOf(dish, promotions) * line.qty)}</span></div>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex items-center rounded-lg border border-[#a9b7ae]">
                <button type="button" aria-label={`Quitar un ${dish.name}`} className="grid size-11 place-items-center" onClick={() => cart.update(line.key, { qty: line.qty - 1 })}>{line.qty === 1 ? <Trash2 size={17} /> : <Minus size={17} />}</button>
                <span className="w-6 text-center font-bold tabular-nums">{line.qty}</span>
                <button type="button" aria-label={`Agregar un ${dish.name}`} className="grid size-11 place-items-center" onClick={() => cart.update(line.key, { qty: Math.min(50, line.qty + 1) })}><Plus size={17} /></button>
              </div>
              <input aria-label={`Observaciones de ${dish.name}`} placeholder="Observaciones" maxLength={200} className="input min-w-0" value={line.notes} onChange={(e) => cart.update(line.key, { notes: e.target.value })} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** Panel lateral en pantallas anchas; barra inferior con ventana en celulares. */
export function CartPanel({ cart, dishes, promotions, onConfirm, label = 'Confirmar pedido', lifted }: { cart: Cart; onConfirm: () => Promise<boolean>; label?: string; lifted?: boolean } & Pick<MenuData, 'dishes' | 'promotions'>) {
  const [open, setOpen] = useState(false)
  const [busy, run] = useBusy()
  const count = cart.lines.reduce((n, l) => n + l.qty, 0)
  const total = cart.lines.reduce((sum, l) => { const d = dishes.find((x) => x.id === l.dishId); return sum + (d ? priceOf(d, promotions) * l.qty : 0) }, 0)
  const confirm = () => run(async () => { if (await onConfirm()) { cart.clear(); setOpen(false) } })
  const footer = (
    <div className="border-t border-line pt-4">
      <div className="mb-3 flex justify-between text-lg font-bold"><span>Total</span><span className="tabular-nums">{money(total)}</span></div>
      <Button className="w-full" disabled={!count} busy={busy} onClick={confirm}>{label}</Button>
    </div>
  )
  return (
    <>
      <aside className="card sticky top-4 hidden max-h-[calc(100dvh-2rem)] flex-col p-4 lg:flex">
        <h2 className="text-lg font-bold">Pedido nuevo</h2>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">{count ? <CartLines cart={cart} dishes={dishes} promotions={promotions} /> : <p className="py-6 text-muted">Toca un plato para agregarlo.</p>}</div>
        {footer}
      </aside>
      {count > 0 && (
        <div className={`fixed inset-x-0 z-20 px-3 lg:hidden ${lifted ? 'bottom-20' : 'bottom-3'}`}>
          <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 w-full items-center justify-between rounded-xl bg-leaf px-5 font-bold text-white shadow-lg"><span className="flex items-center gap-2"><ShoppingBag size={20} />Ver pedido ({count})</span><span className="tabular-nums">{money(total)}</span></button>
        </div>
      )}
      {open && count > 0 && <Modal title="Pedido nuevo" onClose={() => setOpen(false)}><CartLines cart={cart} dishes={dishes} promotions={promotions} />{footer}</Modal>}
    </>
  )
}
