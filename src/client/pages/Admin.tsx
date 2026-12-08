import { ExternalLink, Pencil, Plus, Printer, QrCode, RotateCcw } from 'lucide-react'
import QRCode from 'qrcode'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { accountOf, isBilled, isOpen, paceOf, shiftStatus } from '../../shared/domain'
import type { Category, Dish, ItemStatus, Order, Promotion, Role, Table, User } from '../../shared/types'
import { itemsOf, OrderCard, TraceModal } from '../orders'
import { clock, dispatch, duration, minutesSince, money, personName, placeOf, resetDemo, ROLE_NAMES, toCents, uploadImage, useData, useMe, useNow } from '../store'
import { ActionButton, Badge, Button, Empty, Field, matches, Modal, Page, SearchBox, ShiftBadge, STATUS_NAMES, StatusBadge, Switch, Tabs, useBusy } from '../ui'

function FormModal({ title, onClose, onSave, children, wide }: { title: string; onClose: () => void; onSave: () => Promise<boolean>; children: ReactNode; wide?: boolean }) {
  const [busy, run] = useBusy()
  const submit = (e: FormEvent) => { e.preventDefault(); run(async () => { if (await onSave()) onClose() }) }
  return <Modal title={title} onClose={onClose} wide={wide}><form onSubmit={submit} className="space-y-4">{children}<div className="flex justify-end gap-2 pt-2"><Button variant="outline" onClick={onClose}>Volver</Button><Button type="submit" busy={busy}>Guardar</Button></div></form></Modal>
}
const Off = () => <Badge className="bg-[#e8ecea] text-muted">Inactivo</Badge>
const TableWrap = ({ children }: { children: ReactNode }) => <div className="card overflow-x-auto">{children}</div>

// ───────────── Panel ─────────────
export function Dashboard() {
  const state = useData()
  const now = useNow()
  const [confirm, setConfirm] = useState(false)
  const open = state.attentions.filter((a) => !a.closedAt)
  const sales = state.payments.reduce((n, p) => n + p.amountCents, 0)
  const due = open.reduce((n, a) => n + Math.max(0, accountOf(state, a.id).balanceCents), 0)
  const current = state.orders.filter((o) => isOpen(o.status))
  const late = current.filter((o) => paceOf(o, itemsOf(state, o.id), now).pace === 'demorado')
  const tables = state.tables.filter((t) => t.active)
  const top = Object.entries(state.orderItems.filter((i) => isBilled(i.status)).reduce<Record<string, number>>((all, i) => ({ ...all, [i.name]: (all[i.name] ?? 0) + i.qty }), {})).sort((a, b) => b[1] - a[1]).slice(0, 6)
  const stats = [['Cobrado', money(sales)], ['Por cobrar', money(due)], ['Mesas ocupadas', `${open.filter((a) => a.tableId).length} de ${tables.length}`], ['Pedidos en curso', String(current.length)]]
  return (
    <Page title="Panel" actions={<Button variant="outline" onClick={() => setConfirm(true)}><RotateCcw size={18} />Reiniciar demo</Button>}>
      <p className="-mt-3 mb-5 text-muted">Incluye las cuentas abiertas y las cerradas en las últimas 24 horas.</p>
      <dl className="card grid grid-cols-2 lg:grid-cols-4">{stats.map(([k, v]) => <div key={k} className="p-5"><dt className="text-muted">{k}</dt><dd className="mt-1 font-display text-2xl font-bold tabular-nums sm:text-3xl">{v}</dd></div>)}</dl>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <section><h2 className="mb-3 text-xl font-bold">Pedidos demorados</h2>{late.length ? <div className="space-y-4">{late.map((o) => <OrderCard key={o.id} order={o} showPlace />)}</div> : <Empty title="Ningún pedido demorado" />}</section>
        <div className="space-y-6">
          <section className="card p-5"><h2 className="mb-3 text-xl font-bold">Lo más pedido</h2><ul className="space-y-3">{top.map(([name, qty]) => <li key={name}><div className="flex justify-between"><span>{name}</span><strong className="tabular-nums">{qty}</strong></div><div className="mt-1 h-2 rounded-full bg-canvas"><div className="h-full rounded-full bg-leaf" style={{ width: `${(qty / top[0][1]) * 100}%` }} /></div></li>)}</ul></section>
          <section className="card p-5"><h2 className="mb-2 text-xl font-bold">Mozos</h2><ul className="divide-y divide-line">{state.users.filter((u) => u.role === 'mozo' && u.active).map((u) => <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><div><p className="font-semibold">{u.name}</p><p className="text-sm text-muted">{u.shiftStart}–{u.shiftEnd} · Mesas en atención: {open.filter((a) => a.tableId && a.waiterId === u.id).length}</p></div><ShiftBadge user={u} /></li>)}</ul></section>
        </div>
      </div>
      {confirm && <Modal title="¿Reiniciar los datos de demostración?" onClose={() => setConfirm(false)}><p className="text-muted">Se borrarán todos los pedidos, pagos, fotos subidas y cambios de configuración. Todas las pantallas volverán al inicio.</p><div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => setConfirm(false)}>Volver</Button><ActionButton variant="danger" action={resetDemo}>Borrar y reiniciar</ActionButton></div></Modal>}
    </Page>
  )
}

// ───────────── Pedidos ─────────────
export function AdminOrders() {
  const state = useData()
  const now = useNow()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'todos' | ItemStatus>('todos')
  const [selected, setSelected] = useState<Order | null>(null)
  const shown = state.orders.filter((o) => (status === 'todos' || o.status === status) && matches(query, `#${o.number}`, placeOf(state, o.attentionId), personName(state, o.createdBy), personName(state, o.waiterId))).sort((a, b) => b.number - a.number)
  return (
    <Page title="Pedidos">
      <div className="mb-4 flex flex-wrap gap-3"><SearchBox value={query} onChange={setQuery} label="Buscar número, mesa o persona" /><select aria-label="Estado" className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="todos">Todos los estados</option>{Object.entries(STATUS_NAMES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      {!shown.length ? <Empty title="No hay pedidos con ese filtro" /> : <TableWrap><table className="w-full min-w-[56rem]"><thead className="border-b border-line"><tr>{['Pedido', 'Lugar', 'Estado', 'Creado', 'Espera', 'Registró', 'Responsable', 'Entregó', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{shown.map((o) => { const p = paceOf(o, itemsOf(state, o.id), now); return <tr key={o.id}><td className="td font-bold">#{o.number}</td><td className="td">{placeOf(state, o.attentionId)}</td><td className="td"><StatusBadge status={o.status} /></td><td className="td tabular-nums">{clock(o.createdAt)}</td><td className={`td whitespace-nowrap tabular-nums ${p.pace === 'demorado' && isOpen(o.status) ? 'font-semibold text-rocoto' : ''}`}>{p.minutes} / {p.estimate} min</td><td className="td">{personName(state, o.createdBy)}</td><td className="td">{o.origin === 'llevar' ? '—' : personName(state, o.waiterId)}</td><td className="td">{o.deliveredBy ? personName(state, o.deliveredBy) : '—'}</td><td className="td"><Button variant="outline" onClick={() => setSelected(o)}>Detalle</Button></td></tr> })}</tbody></table></TableWrap>}
      {selected && <TraceModal order={selected} onClose={() => setSelected(null)} />}
    </Page>
  )
}

// ───────────── Carta ─────────────
export function AdminMenu() {
  const [tab, setTab] = useState<'platos' | 'categorias' | 'promociones'>('platos')
  return <Page title="Carta"><div className="mb-5"><Tabs label="Secciones de la carta" value={tab} onChange={setTab} options={[{ value: 'platos', label: 'Platos' }, { value: 'categorias', label: 'Categorías' }, { value: 'promociones', label: 'Promociones' }]} /></div>{tab === 'platos' ? <Dishes /> : tab === 'categorias' ? <Categories /> : <Promotions />}</Page>
}

function Dishes() {
  const state = useData()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [edit, setEdit] = useState<Dish | 'new' | null>(null)
  const shown = state.dishes.filter((d) => (!category || d.categoryId === category) && matches(query, d.name))
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-3"><SearchBox value={query} onChange={setQuery} label="Buscar plato" /><select aria-label="Categoría" className="input w-auto" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Todas las categorías</option>{state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><Button className="sm:ml-auto" onClick={() => setEdit('new')}><Plus size={18} />Crear plato</Button></div>
      {!shown.length ? <Empty title="No hay platos con ese filtro" /> : <TableWrap><table className="w-full min-w-[46rem]"><thead className="border-b border-line"><tr>{['Plato', 'Precio', 'Preparación', 'Disponibilidad', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead><tbody className="divide-y divide-line">
        {shown.map((d) => <tr key={d.id} className={d.active ? '' : 'bg-canvas'}><td className="td"><div className="flex items-center gap-3"><div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-leaf-soft">{d.image && <img src={d.image} alt="" className="size-full object-cover" />}</div><div><p className="font-semibold">{d.name}</p><p className="text-sm text-muted">{state.categories.find((c) => c.id === d.categoryId)?.name}</p></div></div></td><td className="td tabular-nums">{money(d.priceCents)}</td><td className="td">{d.prepMinutes} min</td><td className="td">{d.active ? <Switch label={d.soldOut ? 'Agotado' : 'Disponible'} checked={!d.soldOut} onChange={(ok) => dispatch({ type: 'dish.soldOut', dishId: d.id, soldOut: !ok })} /> : <Off />}</td><td className="td text-right"><Button variant="outline" aria-label={`Editar ${d.name}`} onClick={() => setEdit(d)}><Pencil size={16} />Editar</Button></td></tr>)}
      </tbody></table></TableWrap>}
      {edit && <DishForm dish={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function DishForm({ dish, onClose }: { dish: Dish | null; onClose: () => void }) {
  const { categories } = useData()
  const [data, setData] = useState({ categoryId: categories[0]?.id ?? '', name: '', description: '', image: null as string | null, active: true, soldOut: false, ...dish })
  const [price, setPrice] = useState(dish ? (dish.priceCents / 100).toFixed(2) : '')
  const [minutes, setMinutes] = useState(String(dish?.prepMinutes ?? 10))
  const [uploading, run] = useBusy()
  const set = (change: Partial<typeof data>) => setData((d) => ({ ...d, ...change }))
  return (
    <FormModal wide title={dish ? `Editar ${dish.name}` : 'Crear plato'} onClose={onClose} onSave={() => dispatch({ type: 'dish.save', data: { ...data, priceCents: toCents(price) ?? 0, prepMinutes: Number(minutes) } }, 'Plato guardado')}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre"><input className="input" required maxLength={60} value={data.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Categoría"><select className="input" value={data.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Precio (S/)"><input className="input" required inputMode="decimal" pattern="\d{1,5}([.,]\d{1,2})?" title="Ejemplo: 25.50" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
        <Field label="Tiempo de preparación (min)"><input className="input" required type="number" min={1} max={240} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
      </div>
      <Field label="Descripción"><textarea className="input" rows={2} maxLength={200} value={data.description} onChange={(e) => set({ description: e.target.value })} /></Field>
      <div className="flex items-center gap-4"><div className="h-20 w-28 shrink-0 overflow-hidden rounded-lg bg-leaf-soft">{data.image && <img src={data.image} alt="Foto del plato" className="size-full object-cover" />}</div>
        <Field label="Fotografía" hint={uploading ? 'Subiendo…' : 'JPG, PNG o WebP'}><input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-[#a9b7ae] file:bg-white file:px-3 file:font-semibold" onChange={(e) => { const file = e.target.files?.[0]; if (file) run(async () => { const url = await uploadImage(file); if (url) set({ image: url }) }) }} /></Field></div>
      <div className="flex flex-wrap gap-x-8"><Switch label="Visible en la carta" checked={data.active} onChange={(active) => set({ active })} /><Switch label="Agotado" checked={data.soldOut} onChange={(soldOut) => set({ soldOut })} /></div>
    </FormModal>
  )
}

function Categories() {
  const state = useData()
  const [edit, setEdit] = useState<Omit<Category, 'id'> & { id?: string } | null>(null)
  return (
    <>
      <div className="mb-4 flex justify-end"><Button onClick={() => setEdit({ name: '', sort: state.categories.length + 1, active: true })}><Plus size={18} />Crear categoría</Button></div>
      <ul className="card divide-y divide-line">{[...state.categories].sort((a, b) => a.sort - b.sort).map((c) => <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3"><div><p className="font-semibold">{c.name}</p><p className="text-sm text-muted">{state.dishes.filter((d) => d.categoryId === c.id).length} platos</p></div><div className="flex items-center gap-3">{!c.active && <Off />}<Button variant="outline" aria-label={`Editar ${c.name}`} onClick={() => setEdit(c)}><Pencil size={16} />Editar</Button></div></li>)}</ul>
      {edit && <FormModal title={edit.id ? 'Editar categoría' : 'Crear categoría'} onClose={() => setEdit(null)} onSave={() => dispatch({ type: 'category.save', data: edit }, 'Categoría guardada')}>
        <Field label="Nombre"><input className="input" required maxLength={60} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
        <Field label="Posición en la carta"><input className="input" type="number" required min={0} max={999} value={edit.sort} onChange={(e) => setEdit({ ...edit, sort: Number(e.target.value) })} /></Field>
        <Switch label="Visible en la carta" checked={edit.active} onChange={(active) => setEdit({ ...edit, active })} />
      </FormModal>}
    </>
  )
}

function Promotions() {
  const state = useData()
  const [edit, setEdit] = useState<Omit<Promotion, 'id'> & { id?: string } | null>(null)
  return (
    <>
      <div className="mb-4 flex justify-end"><Button onClick={() => setEdit({ name: '', description: '', discountPct: 10, dishIds: [], active: true })}><Plus size={18} />Crear promoción</Button></div>
      {!state.promotions.length && <Empty title="Aún no hay promociones" />}
      <ul className="grid gap-4 md:grid-cols-2">{state.promotions.map((p) => <li key={p.id} className="card p-5"><div className="flex items-start justify-between gap-3"><h2 className="text-xl font-bold">{p.name}</h2><Badge className={p.active ? 'bg-aji text-ink' : 'bg-[#e8ecea] text-muted'}>−{p.discountPct}%</Badge></div><p className="mt-1 text-muted">{p.description}</p><p className="mt-2">{p.dishIds.map((id) => state.dishes.find((d) => d.id === id)?.name).join(', ')}</p><div className="mt-3 flex items-center justify-between"><Switch label={p.active ? 'Activa' : 'Inactiva'} checked={p.active} onChange={(active) => dispatch({ type: 'promotion.save', data: { ...p, active } })} /><Button variant="outline" aria-label={`Editar ${p.name}`} onClick={() => setEdit(p)}><Pencil size={16} />Editar</Button></div></li>)}</ul>
      {edit && <FormModal wide title={edit.id ? 'Editar promoción' : 'Crear promoción'} onClose={() => setEdit(null)} onSave={() => dispatch({ type: 'promotion.save', data: edit }, 'Promoción guardada')}>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Nombre"><input className="input" required maxLength={60} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field><Field label="Descuento (%)"><input className="input" type="number" required min={1} max={90} value={edit.discountPct} onChange={(e) => setEdit({ ...edit, discountPct: Number(e.target.value) })} /></Field></div>
        <Field label="Descripción"><input className="input" maxLength={200} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
        <fieldset><legend className="mb-1 font-medium">Platos incluidos</legend><div className="grid max-h-56 overflow-y-auto rounded-lg border border-line p-2 sm:grid-cols-2">{state.dishes.map((d) => <label key={d.id} className="flex min-h-11 items-center gap-3 px-2"><input type="checkbox" className="size-5 accent-leaf" checked={edit.dishIds.includes(d.id)} onChange={(e) => setEdit({ ...edit, dishIds: e.target.checked ? [...edit.dishIds, d.id] : edit.dishIds.filter((x) => x !== d.id) })} />{d.name}</label>)}</div></fieldset>
        <Switch label="Activa" checked={edit.active} onChange={(active) => setEdit({ ...edit, active })} />
      </FormModal>}
    </>
  )
}

// ───────────── Mesas ─────────────
export function AdminTables() {
  const state = useData()
  const now = useNow()
  const [edit, setEdit] = useState<{ id?: string; name: string; zone: string; capacity: number; active: boolean } | null>(null)
  const [qr, setQr] = useState<Table | null>(null)
  return (
    <Page title="Mesas" actions={<Button onClick={() => setEdit({ name: `Mesa ${state.tables.length + 1}`, zone: 'Salón', capacity: 4, active: true })}><Plus size={18} />Crear mesa</Button>}>
      <section className="card mb-5 p-5"><Switch label="Permitir que el cliente pida desde el QR" checked={state.settings[0].qrOrders} onChange={(qrOrders) => dispatch({ type: 'settings.save', qrOrders }, qrOrders ? 'Pedidos por QR activados' : 'El QR muestra solo la carta')} />
        <p className="mt-1 text-muted">{state.settings[0].qrOrders ? 'El cliente puede pedir y seguir su pedido desde el celular.' : 'El cliente solo ve la carta. El mozo registra los pedidos.'}</p></section>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {state.tables.map((t) => { const a = state.attentions.find((x) => x.tableId === t.id && !x.closedAt); return (
          <li key={t.id} className={`card flex flex-col p-5 ${t.active ? '' : 'bg-canvas'}`}>
            <div className="flex items-start justify-between gap-3"><div><h2 className="text-xl font-bold">{t.name}</h2><p className="text-muted">{t.zone} · {t.capacity} asientos</p></div>{!t.active ? <Off /> : a ? <Badge className="bg-leaf text-white">Ocupada</Badge> : <Badge className="bg-leaf-soft text-[#124a31]">Libre</Badge>}</div>
            <p className="mt-3">Asignada a <strong>{t.waiterId ? personName(state, t.waiterId) : 'nadie'}</strong></p>
            {a && <p className="text-muted">En atención hace {duration(minutesSince(a.openedAt, now))} · {money(accountOf(state, a.id).totalCents)}</p>}
            <div className="mt-auto flex gap-2 pt-4"><Button variant="outline" className="flex-1" onClick={() => setQr(t)}><QrCode size={18} />Ver QR</Button><Button variant="outline" className="flex-1" aria-label={`Editar ${t.name}`} onClick={() => setEdit(t)}><Pencil size={16} />Editar</Button></div>
          </li>) })}
      </ul>
      {edit && <FormModal title={edit.id ? 'Editar mesa' : 'Crear mesa'} onClose={() => setEdit(null)} onSave={() => dispatch({ type: 'table.save', data: { id: edit.id, name: edit.name, zone: edit.zone, capacity: edit.capacity, active: edit.active } }, 'Mesa guardada')}>
        <Field label="Nombre"><input className="input" required maxLength={60} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
        <Field label="Zona"><input className="input" required maxLength={60} value={edit.zone} onChange={(e) => setEdit({ ...edit, zone: e.target.value })} /></Field>
        <Field label="Asientos"><input className="input" type="number" required min={1} max={50} value={edit.capacity} onChange={(e) => setEdit({ ...edit, capacity: Number(e.target.value) })} /></Field>
        <Switch label="Mesa activa" checked={edit.active} onChange={(active) => setEdit({ ...edit, active })} />
      </FormModal>}
      {qr && <QrModal table={qr} onClose={() => setQr(null)} />}
    </Page>
  )
}

function QrModal({ table, onClose }: { table: Table; onClose: () => void }) {
  const url = `${location.origin}/qr/${table.qrToken}`
  const canOrder = useData().settings[0].qrOrders
  const [src, setSrc] = useState('')
  useEffect(() => { QRCode.toDataURL(url, { width: 520, margin: 1, color: { dark: '#16251e' } }).then(setSrc) }, [url])
  return (
    <Modal title={`QR de ${table.name}`} onClose={onClose}>
      <div className="text-center">{src && <img src={src} alt={`Código QR de ${table.name}`} className="mx-auto size-64" />}<p className="mt-2 text-lg font-bold">{canOrder ? 'Escanea y pide desde tu mesa' : 'Escanea y mira la carta'}</p><p className="text-sm break-all text-muted">{url}</p></div>
      <div className="no-print mt-5 flex gap-2"><a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-leaf px-4 font-semibold text-white"><ExternalLink size={18} />Abrir carta</a><Button variant="outline" onClick={() => print()}><Printer size={18} />Imprimir</Button></div>
    </Modal>
  )
}

// ───────────── Asignación de mesas ─────────────
export function Assignment() {
  const state = useData()
  const now = useNow()
  const settings = state.settings[0]
  const waiters = state.users.filter((u) => u.role === 'mozo' && u.active)
  const inShift = waiters.filter((u) => shiftStatus(u, now) === 'disponible')
  const rest = waiters.filter((u) => !inShift.includes(u))
  return (
    <Page title="Asignación de mesas">
      <section className="card mb-6 p-5"><Switch label="Restringir a cada mozo a sus mesas asignadas" checked={settings.restrictTables} onChange={(restrictTables) => dispatch({ type: 'settings.save', restrictTables }, restrictTables ? 'Restricción habilitada' : 'Restricción deshabilitada')} />
        <p className="mt-1 text-muted">{settings.restrictTables ? 'Cada mozo solo puede atender las mesas que le asignes aquí.' : 'Todos los mozos pueden atender todas las mesas. Las asignaciones se guardan, pero no limitan.'}</p></section>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <ul className="card divide-y divide-line">{state.tables.filter((t) => t.active).map((t) => { const a = state.attentions.find((x) => x.tableId === t.id && !x.closedAt); return (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><div><p className="font-semibold">{t.name} <span className="font-normal text-muted">{t.zone}</span></p>{a && <p className="text-sm text-muted">En atención por {personName(state, a.waiterId)}</p>}</div>
            <select aria-label={`Mozo de ${t.name}`} className="input w-full sm:w-64" value={t.waiterId ?? ''} onChange={(e) => dispatch({ type: 'table.assign', tableId: t.id, waiterId: e.target.value || null }, `${t.name} reasignada`)}>
              <option value="">Sin asignar</option>{inShift.length > 0 && <optgroup label="Disponibles ahora">{inShift.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</optgroup>}{rest.length > 0 && <optgroup label="Fuera de turno o no disponibles">{rest.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.shiftStart}–{u.shiftEnd})</option>)}</optgroup>}
            </select></li>) })}</ul>
        <section className="card p-5"><h2 className="mb-2 text-lg font-bold">Carga por mozo</h2><ul className="divide-y divide-line">{waiters.map((u) => <li key={u.id} className="py-3"><div className="flex justify-between gap-2"><strong>{u.name}</strong><span>{state.tables.filter((t) => t.active && t.waiterId === u.id).length} mesas</span></div><div className="mt-1 flex items-center justify-between gap-2 text-sm text-muted">{u.shiftStart}–{u.shiftEnd}<ShiftBadge user={u} /></div></li>)}</ul></section>
      </div>
    </Page>
  )
}

// ───────────── Usuarios ─────────────
export function AdminUsers() {
  const state = useData()
  const me = useMe()
  const [query, setQuery] = useState('')
  const [role, setRole] = useState<'' | Role>('')
  const [edit, setEdit] = useState<Omit<User, 'id'> & { id?: string } | null>(null)
  const [password, setPassword] = useState('')
  const shown = state.users.filter((u) => (!role || u.role === role) && matches(query, u.name, u.username))
  const create = () => { setPassword(''); setEdit({ username: '', name: '', role: 'mozo', active: true, shiftType: 'completo', shiftStart: '08:00', shiftEnd: '17:00', available: true }) }
  const open = (u: User) => { setPassword(''); setEdit({ ...u, shiftType: u.shiftType ?? 'completo', shiftStart: u.shiftStart ?? '08:00', shiftEnd: u.shiftEnd ?? '17:00' }) }
  return (
    <Page title="Usuarios" actions={<Button onClick={create}><Plus size={18} />Crear usuario</Button>}>
      <div className="mb-4 flex flex-wrap gap-3"><SearchBox value={query} onChange={setQuery} label="Buscar por nombre" /><select aria-label="Rol" className="input w-auto" value={role} onChange={(e) => setRole(e.target.value as Role | '')}><option value="">Todos los roles</option>{Object.entries(ROLE_NAMES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      {!shown.length ? <Empty title="No hay usuarios con ese filtro" /> : <TableWrap><table className="w-full min-w-[46rem]"><thead className="border-b border-line"><tr>{['Nombre', 'Usuario', 'Rol', 'Jornada', 'Horario', 'Estado', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead><tbody className="divide-y divide-line">
        {shown.map((u) => <tr key={u.id} className={u.active ? '' : 'bg-canvas'}><td className="td font-semibold">{u.name}{u.id === me.id && <span className="font-normal text-muted"> (tú)</span>}</td><td className="td">{u.username}</td><td className="td">{ROLE_NAMES[u.role]}</td><td className="td">{u.shiftType ? (u.shiftType === 'completo' ? 'Tiempo completo' : 'Medio tiempo') : '—'}</td><td className="td tabular-nums">{u.shiftStart ? `${u.shiftStart}–${u.shiftEnd}` : '—'}</td><td className="td">{!u.active ? <Off /> : u.role === 'mozo' ? <ShiftBadge user={u} /> : <Badge className="bg-leaf-soft text-[#124a31]">Activo</Badge>}</td><td className="td text-right"><Button variant="outline" aria-label={`Editar ${u.name}`} onClick={() => open(u)}><Pencil size={16} />Editar</Button></td></tr>)}
      </tbody></table></TableWrap>}
      {edit && <FormModal title={edit.id ? 'Editar usuario' : 'Crear usuario'} onClose={() => setEdit(null)} onSave={() => dispatch({ type: 'user.save', data: edit, password: password || undefined }, 'Usuario guardado')}>
        <Field label="Nombre"><input className="input" required maxLength={60} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
        <Field label="Usuario para ingresar"><input className="input" required minLength={3} maxLength={30} autoCapitalize="none" autoComplete="off" spellCheck={false} value={edit.username} onChange={(e) => setEdit({ ...edit, username: e.target.value })} /></Field>
        <Field label={edit.id ? 'Contraseña nueva' : 'Contraseña'} hint={edit.id ? 'Déjala vacía para no cambiarla. Si la cambias, se cerrará su sesión.' : 'Mínimo 8 caracteres'}><input className="input" type="password" required={!edit.id} minLength={8} maxLength={100} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label="Rol"><select className="input" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })}>{Object.entries(ROLE_NAMES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        {edit.role === 'mozo' && <><Field label="Jornada"><select className="input" value={edit.shiftType!} onChange={(e) => setEdit({ ...edit, shiftType: e.target.value as 'completo' | 'medio' })}><option value="completo">Tiempo completo</option><option value="medio">Medio tiempo</option></select></Field>
          <div className="grid grid-cols-2 gap-4"><Field label="Entrada"><input type="time" required className="input" value={edit.shiftStart!} onChange={(e) => setEdit({ ...edit, shiftStart: e.target.value })} /></Field><Field label="Salida"><input type="time" required className="input" value={edit.shiftEnd!} onChange={(e) => setEdit({ ...edit, shiftEnd: e.target.value })} /></Field></div>
          <Switch label="Disponible para atender" checked={edit.available} onChange={(available) => setEdit({ ...edit, available })} /></>}
        <Switch label="Usuario activo" checked={edit.active} onChange={(active) => setEdit({ ...edit, active })} />
      </FormModal>}
    </Page>
  )
}
