import { Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { paceOf, shiftStatus, type Pace } from '../shared/domain'
import type { ItemStatus, Order, OrderItem, User } from '../shared/types'
import { dismissToast, duration, useNow, useStore } from './store'

const VARIANTS = {
  primary: 'bg-leaf text-white hover:bg-[#15573a]',
  accent: 'bg-aji text-ink hover:bg-[#f2a900]',
  outline: 'border border-[#a9b7ae] bg-white text-ink hover:bg-canvas',
  danger: 'border border-rocoto/40 bg-white text-rocoto hover:bg-rocoto-soft',
  ghost: 'text-ink hover:bg-ink/5',
}
export function Button({ variant = 'primary', className = '', busy, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS; busy?: boolean }) {
  return (
    <button type="button" {...props} disabled={props.disabled || busy} aria-busy={busy}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 font-semibold transition-colors disabled:opacity-50 ${VARIANTS[variant]} ${className}`}>
      {children}
    </button>
  )
}

/** Evita dobles toques mientras la operación está en curso. */
export function useBusy() {
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const run = async <T,>(task: () => Promise<T>): Promise<T | undefined> => {
    if (lock.current) return
    lock.current = true; setBusy(true)
    try { return await task() } finally { lock.current = false; setBusy(false) }
  }
  return [busy, run] as const
}
export function ActionButton({ action, ...props }: Omit<Parameters<typeof Button>[0], 'onClick' | 'busy'> & { action: () => Promise<unknown> }) {
  const [busy, run] = useBusy()
  return <Button {...props} busy={busy} onClick={() => run(action)} />
}

export const STATUS_NAMES: Record<ItemStatus, string> = {
  pendiente: 'Pendiente', en_preparacion: 'En preparación', listo: 'Listo', entregado: 'Entregado', cancelado: 'Cancelado', no_entregado: 'No entregado',
}
const STATUS_STYLE: Record<ItemStatus, string> = {
  pendiente: 'bg-[#e8ecea] text-ink', en_preparacion: 'bg-aji-soft text-[#6b4700]', listo: 'bg-leaf text-white',
  entregado: 'bg-leaf-soft text-[#124a31]', cancelado: 'bg-rocoto-soft text-[#8d2412]', no_entregado: 'bg-[#f1e4f0] text-[#6d2f67]',
}
export const Badge = ({ className = '', children }: { className?: string; children: ReactNode }) =>
  <span className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${className}`}>{children}</span>
export const StatusBadge = ({ status }: { status: ItemStatus }) => <Badge className={STATUS_STYLE[status]}>{STATUS_NAMES[status]}</Badge>

export const PACE_NAMES: Record<Pace, string> = { normal: 'Normal', proximo: 'Próximo a demorarse', demorado: 'Demorado' }
const PACE_STYLE: Record<Pace, string> = { normal: 'bg-leaf', proximo: 'bg-aji', demorado: 'bg-rocoto' }
export function PaceMeter({ order, items }: { order: Order; items: OrderItem[] }) {
  const { minutes, estimate, pace } = paceOf(order, items, useNow())
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span><strong className="text-base tabular-nums">{duration(minutes)}</strong> de {estimate} min</span>
        <span className={pace === 'demorado' ? 'font-semibold text-rocoto' : 'font-medium text-muted'}>{PACE_NAMES[pace]}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line"><div className={`h-full rounded-full ${PACE_STYLE[pace]}`} style={{ width: `${Math.min(100, (minutes / estimate) * 100)}%` }} /></div>
    </div>
  )
}

export function ShiftBadge({ user }: { user: User }) {
  const status = shiftStatus(user, useNow(30_000))
  if (status === 'disponible') return <Badge className="bg-leaf-soft text-[#124a31]">En turno</Badge>
  if (status === 'no_disponible') return <Badge className="bg-aji-soft text-[#6b4700]">En turno, no disponible</Badge>
  return <Badge className="bg-[#e8ecea] text-muted">Fuera de turno</Badge>
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose() }}
      className={`max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl bg-white text-ink ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={id} className="text-xl font-bold">{title}</h2>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="-m-2 grid size-11 shrink-0 place-items-center rounded-lg hover:bg-canvas"><X size={20} /></button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1 block font-medium">{label}</span>{children}{hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}</label>
}
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="inline-flex min-h-11 items-center gap-3 text-left font-medium disabled:opacity-50">
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-leaf' : 'bg-[#8b9a91]'}`}><span className={`absolute top-1 left-1 size-5 rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : ''}`} /></span>
      {label}
    </button>
  )
}
export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="relative min-w-0 flex-1 sm:max-w-xs">
      <Search size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} className="input pl-10" />
    </div>
  )
}
export const matches = (query: string, ...fields: (string | null | undefined)[]) => {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  return fold(fields.filter(Boolean).join(' ')).includes(fold(query.trim()))
}

export function Tabs<T extends string>({ value, onChange, options, label, dark }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string; dark?: boolean }) {
  return (
    <div role="group" aria-label={label} className="flex gap-2 overflow-x-auto p-1 -m-1">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={`min-h-11 shrink-0 rounded-lg px-4 font-semibold whitespace-nowrap ${value === o.value ? (dark ? 'bg-aji text-ink' : 'bg-ink text-white') : dark ? 'bg-white/10 text-white hover:bg-white/15' : 'border border-line bg-white hover:bg-canvas'}`}>
          {o.label}{o.count !== undefined && <span className="ml-2 tabular-nums opacity-75">{o.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</header>
      {children}
    </div>
  )
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="rounded-xl border border-dashed border-[#a9b7ae] px-6 py-10 text-center"><p className="font-semibold">{title}</p>{children && <div className="mt-1 text-muted">{children}</div>}</div>
)

const REASONS = {
  cancelado: ['El cliente cambió de opinión', 'Producto agotado', 'Error al registrar', 'Demora en cocina'],
  no_entregado: ['El cliente se retiró', 'Producto equivocado', 'Producto en mal estado', 'No recogió el pedido'],
}
export function ReasonModal({ to, subject, onConfirm, onClose }: { to: 'cancelado' | 'no_entregado'; subject: string; onConfirm: (reason: string) => Promise<boolean>; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, run] = useBusy()
  const cancel = to === 'cancelado'
  return (
    <Modal title={cancel ? `Cancelar ${subject}` : `Marcar ${subject} como no entregado`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); run(async () => { if (await onConfirm(reason.trim())) onClose() }) }}>
        <p className="mb-3 text-muted">Se quitará de la cuenta y quedará en el historial.</p>
        <div className="mb-3 flex flex-wrap gap-2">
          {REASONS[to].map((r) => <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={`min-h-11 rounded-lg border px-3 text-left ${reason === r ? 'border-ink bg-ink text-white' : 'border-line hover:bg-canvas'}`}>{r}</button>)}
        </div>
        <Field label="Motivo"><input className="input" required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Volver</Button>
          <Button type="submit" variant="danger" busy={busy} disabled={!reason.trim()}>{cancel ? 'Confirmar cancelación' : 'Marcar no entregado'}</Button>
        </div>
      </form>
    </Modal>
  )
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 top-3 z-50 flex flex-col items-center gap-2 sm:left-auto sm:w-96 sm:items-stretch">
      {toasts.map((t) => (
        <div key={t.id} className={`pointer-events-auto flex w-full items-center justify-between gap-3 rounded-xl py-1 pr-1 pl-4 font-medium shadow-lg ${t.tone === 'error' ? 'bg-rocoto text-white' : t.tone === 'info' ? 'bg-aji text-ink' : 'bg-ink text-white ring-1 ring-white/20'}`}>
          {t.text}<button type="button" aria-label="Cerrar aviso" onClick={() => dismissToast(t.id)} className="grid size-11 shrink-0 place-items-center"><X size={18} /></button>
        </div>
      ))}
    </div>
  )
}
