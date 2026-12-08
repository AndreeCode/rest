import { Armchair, ArrowLeft, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { accountOf } from '../../shared/domain'
import type { Attention, PaymentMethod } from '../../shared/types'
import { AccountSummary, OrderCard } from '../orders'
import { clock, dispatch, duration, minutesSince, money, personName, placeOf, toCents, useData, useNow } from '../store'
import { ActionButton, Badge, Button, Empty, Field, matches, Page, SearchBox, Tabs, useBusy } from '../ui'

export const METHODS: Record<PaymentMethod, string> = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia', billetera: 'Billetera digital' }

export function Cashier() {
  const { id } = useParams()
  const state = useData()
  const now = useNow()
  const [filter, setFilter] = useState<'mesa' | 'llevar' | 'cerradas'>('mesa')
  const [query, setQuery] = useState('')
  const open = state.attentions.filter((a) => !a.closedAt)
  const groups = { mesa: open.filter((a) => a.kind === 'mesa'), llevar: open.filter((a) => a.kind === 'llevar'), cerradas: state.attentions.filter((a) => a.closedAt).sort((a, b) => b.closedAt! - a.closedAt!) }
  const selected = state.attentions.find((a) => a.id === id)
  const shown = groups[filter].filter((a) => matches(query, placeOf(state, a.id), a.customerPhone))
  if (selected) return <AccountDetail key={selected.id} attention={selected} />
  return (
    <Page title="Cuentas">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Tipo de cuenta" value={filter} onChange={setFilter} options={[{ value: 'mesa', label: 'Mesas', count: groups.mesa.length }, { value: 'llevar', label: 'Para llevar', count: groups.llevar.length }, { value: 'cerradas', label: 'Cerradas', count: groups.cerradas.length }]} />
        <SearchBox value={query} onChange={setQuery} label="Buscar mesa o cliente" />
      </div>
      {!shown.length && <Empty title="No hay cuentas aquí" />}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((a) => {
          const account = accountOf(state, a.id)
          const Icon = a.kind === 'mesa' ? Armchair : ShoppingBag
          return (
            <li key={a.id}><Link to={`/caja/cuenta/${a.id}`} className="card block p-4 hover:border-leaf">
              <div className="flex items-start justify-between gap-3"><h2 className="flex items-center gap-2 text-lg font-bold"><Icon size={19} className="shrink-0 text-leaf" />{placeOf(state, a.id)}</h2><AccountBadge attention={a} /></div>
              <p className="mt-1 text-muted">{a.closedAt ? `Cerrada ${clock(a.closedAt)} · duró ${duration(minutesSince(a.openedAt, a.closedAt))}` : `Abierta hace ${duration(minutesSince(a.openedAt, now))}`}</p>
              <div className="mt-4 flex items-end justify-between"><span className="text-muted">Total {money(account.totalCents)}</span>{!a.closedAt && <span className="text-right"><span className="block text-sm text-muted">Saldo</span><strong className="text-xl tabular-nums">{money(account.balanceCents)}</strong></span>}</div>
            </Link></li>
          )
        })}
      </ul>
    </Page>
  )
}

function AccountBadge({ attention }: { attention: Attention }) {
  const { totalCents, paidCents, balanceCents } = accountOf(useData(), attention.id)
  if (attention.closedAt) return <Badge className="bg-[#e8ecea]">Cerrada</Badge>
  if (balanceCents < 0) return <Badge className="bg-rocoto-soft text-[#8d2412]">Por devolver</Badge>
  if (!totalCents) return <Badge className="bg-[#e8ecea]">Sin consumo</Badge>
  if (!balanceCents) return <Badge className="bg-leaf text-white">Pagada</Badge>
  return paidCents ? <Badge className="bg-aji-soft text-[#6b4700]">Pago parcial</Badge> : <Badge className="bg-[#e8ecea]">Por cobrar</Badge>
}

function AccountDetail({ attention }: { attention: Attention }) {
  const state = useData()
  const now = useNow()
  const navigate = useNavigate()
  const account = accountOf(state, attention.id)
  const orders = state.orders.filter((o) => o.attentionId === attention.id).sort((a, b) => b.number - a.number)
  const payments = state.payments.filter((p) => p.attentionId === attention.id)
  return (
    <Page title={placeOf(state, attention.id)} actions={<AccountBadge attention={attention} />}>
      <Link to="/caja" className="mb-3 inline-flex min-h-11 items-center gap-2 font-medium text-muted hover:text-ink"><ArrowLeft size={18} />Cuentas</Link>
      <p className="mb-5 text-muted">Abierta {clock(attention.openedAt)} · Tiempo de atención: <strong className="text-ink">{duration(minutesSince(attention.openedAt, attention.closedAt ?? now))}</strong>{attention.kind === 'mesa' && <> · Mozo: <strong className="text-ink">{personName(state, attention.waiterId)}</strong></>}{attention.customerPhone && <> · Tel. {attention.customerPhone}</>}</p>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-4 max-lg:order-2">{orders.map((o) => <OrderCard key={o.id} order={o} />)}{!orders.length && <Empty title="Esta cuenta aún no tiene pedidos" />}</div>
        <div className="space-y-4 lg:sticky lg:top-4">
          <section className="card p-5"><AccountSummary attentionId={attention.id} />
            {!attention.closedAt && account.balanceCents !== 0 && <PaymentForm key={account.balanceCents} attentionId={attention.id} balance={account.balanceCents} />}
            {!attention.closedAt && account.balanceCents === 0 && (
              <div className="mt-5">{account.openItems > 0 && <p className="mb-3 text-muted">Faltan entregar o cancelar {account.openItems} producto(s) para cerrar.</p>}
                <ActionButton className="w-full" disabled={account.openItems > 0} action={async () => { if (await dispatch({ type: 'attention.close', attentionId: attention.id }, attention.kind === 'mesa' ? 'Cuenta cerrada. La mesa quedó libre' : 'Cuenta cerrada')) navigate('/caja') }}>Cerrar cuenta</ActionButton></div>
            )}
          </section>
          {payments.length > 0 && <section className="card p-5"><h2 className="mb-2 text-lg font-bold">Pagos</h2><ul className="divide-y divide-line">{payments.map((p) => <li key={p.id} className="flex justify-between gap-3 py-2"><div><p className="font-medium">{p.amountCents < 0 ? 'Devolución · ' : ''}{METHODS[p.method]}</p><p className="text-sm text-muted">{clock(p.createdAt)} · {personName(state, p.registeredBy)}</p></div><strong className="tabular-nums">{money(p.amountCents)}</strong></li>)}</ul></section>}
        </div>
      </div>
    </Page>
  )
}

function PaymentForm({ attentionId, balance }: { attentionId: string; balance: number }) {
  const refund = balance < 0
  const due = Math.abs(balance)
  const [method, setMethod] = useState<PaymentMethod>('efectivo')
  const [amount, setAmount] = useState((due / 100).toFixed(2))
  const [received, setReceived] = useState('')
  const [requestId] = useState(() => crypto.randomUUID())
  const [busy, run] = useBusy()
  const cents = toCents(amount)
  const cash = toCents(received)
  const invalid = !cents || cents > due
  const short = !refund && method === 'efectivo' && cash !== null && cents !== null && cash < cents
  return (
    <form className="mt-5 space-y-4 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); if (!invalid && !short) run(() => dispatch({ type: refund ? 'payment.refund' : 'payment.add', id: requestId, attentionId, amountCents: cents, method }, refund ? 'Devolución registrada' : cents < due ? 'Pago parcial registrado' : 'Cuenta pagada')) }}>
      <h2 className="text-lg font-bold">{refund ? 'Registrar devolución' : 'Registrar pago'}</h2>
      <div role="group" aria-label="Medio de pago" className="grid grid-cols-2 gap-2">{(Object.keys(METHODS) as PaymentMethod[]).map((m) => <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={`min-h-11 rounded-lg border px-2 font-medium ${method === m ? 'border-ink bg-ink text-white' : 'border-line hover:bg-canvas'}`}>{METHODS[m]}</button>)}</div>
      <Field label="Monto (S/)" hint={cents && cents < due ? `Quedará un saldo de ${money(due - cents)}` : undefined}><input className="input text-lg font-semibold tabular-nums" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={invalid} /></Field>
      {invalid && <p role="alert" className="text-rocoto">Escribe un monto entre S/ 0.01 y {money(due)}.</p>}
      {!refund && <div className="flex gap-2">{[2, 3, 4].map((n) => <Button key={n} variant="outline" className="flex-1 px-2" onClick={() => setAmount((Math.ceil(due / n) / 100).toFixed(2))}>Entre {n}</Button>)}</div>}
      {!refund && method === 'efectivo' && <Field label="Recibido (opcional)" hint={short ? 'No alcanza para ese monto' : cash !== null && cents ? `Vuelto: ${money(cash - cents)}` : undefined}><input className="input tabular-nums" inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} /></Field>}
      <Button type="submit" className="w-full" busy={busy} disabled={invalid || short}>{refund ? 'Devolver' : 'Cobrar'} {cents ? money(cents) : ''}</Button>
      <p className="text-sm text-muted">Pago simulado: no se mueve dinero real.</p>
    </form>
  )
}
