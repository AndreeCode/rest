import { useEffect, useState } from 'react'
import { create } from 'zustand'
import type { CommandInput } from '../shared/commands'
import { applyPatch } from '../shared/domain'
import { CLIENT_ID, type Patch, type Role, type State, type User } from '../shared/types'
import { api, ApiError, connect } from './api'

interface Session { token: string; user: Pick<User, 'id' | 'name' | 'role'> }
interface Toast { id: number; text: string; tone: 'ok' | 'error' | 'info' }

interface Store {
  session: Session | null
  state: State | null
  version: number
  online: boolean
  toasts: Toast[]
}

// sessionStorage es por pestaña: permite abrir un rol distinto en cada una.
const KEY = 'comanda.session'
const saved = sessionStorage.getItem(KEY)
export const useStore = create<Store>(() => ({ session: saved ? JSON.parse(saved) : null, state: null, version: 0, online: true, toasts: [] }))
const { getState: get, setState: set } = useStore

let toastId = 0
export function toast(text: string, tone: Toast['tone'] = 'ok') {
  const id = ++toastId
  set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }))
  setTimeout(() => dismissToast(id), tone === 'error' ? 6000 : 4000)
}
export const dismissToast = (id: number) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))

export async function login(username: string, password: string) {
  const session = await api<Session>('/session', { body: { username, password } })
  sessionStorage.setItem(KEY, JSON.stringify(session))
  set({ session, state: null, version: 0 })
}
export function logout(remote = true) {
  const token = get().session?.token
  if (remote && token) api('/session', { method: 'DELETE', token }).catch(() => {})
  sessionStorage.removeItem(KEY)
  set({ session: null, state: null, version: 0, online: true })
}

function fail(error: unknown) {
  if (error instanceof ApiError && error.status === 401) logout(false)
  toast(error instanceof Error ? error.message : 'Ocurrió un error', 'error')
}

/** Última versión anunciada por el servidor, aunque la pantalla aún no la tenga. */
let announced = 0

async function refresh(attempt = 0): Promise<void> {
  const token = get().session?.token
  if (!token) return
  try {
    const data = await api<{ state: State; version: number }>('/state', { token })
    if (get().session?.token !== token) return
    // Una respuesta lenta no debe pisar cambios más nuevos que ya llegaron en vivo.
    if (data.version >= get().version) set(data)
    // Si hubo un cambio mientras cargaba, esta copia ya nació vieja.
    if (get().version < announced && attempt < 4) return refresh(attempt + 1)
  } catch (error) {
    if (attempt >= 4 || (error instanceof ApiError && error.status === 401)) throw error
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt))
    return refresh(attempt + 1)
  }
}

function receive(version: number, patch: Patch) {
  announced = Math.max(announced, version)
  const { state, version: current } = get()
  if (!state || version <= current) return
  if (version !== current + 1) return void refresh().catch(fail)
  const next = applyPatch(state, patch)
  set({ state: next, version })
  notify(next, patch)
}

/** Avisos según el rol, solo por lo que hicieron otras personas. */
function notify(state: State, patch: Patch) {
  const me = get().session?.user
  if (!me) return
  for (const entry of patch.history ?? []) {
    if (entry.itemId || entry.actor === me.id) continue
    const order = state.orders.find((o) => o.id === entry.orderId)!
    const where = placeOf(state, order.attentionId)
    const mine = me.role !== 'mozo' || !state.settings[0].restrictTables || order.origin === 'llevar' || order.waiterId === me.id
    if (entry.toStatus === 'pendiente' && (me.role === 'cocina' || (me.role === 'mozo' && mine && entry.actor === CLIENT_ID)))
      toast(`Nuevo pedido #${order.number} · ${where}`, 'info')
    if (entry.toStatus === 'listo' && (me.role === 'mozo' || (me.role === 'caja' && order.origin === 'llevar')) && mine)
      toast(`Pedido #${order.number} listo · ${where}`, 'info')
    if (entry.toStatus === 'cancelado' && me.role === 'cocina') toast(`Pedido #${order.number} cancelado · ${where}`, 'error')
  }
}

/**
 * Ejecuta una operación en el servidor. Devuelve false si fue rechazada.
 * Van de una en una: dos toques rápidos no pueden llegar en orden invertido.
 */
let queue: Promise<unknown> = Promise.resolve()
export function dispatch(cmd: CommandInput, done?: string): Promise<boolean> {
  const result = queue.then(() => send(cmd, done))
  queue = result
  return result
}

async function send(cmd: CommandInput, done?: string): Promise<boolean> {
  try {
    const { version, patch } = await api<{ version: number; patch: Patch }>('/commands', { body: cmd, token: get().session?.token })
    receive(version, patch)
    if (done) toast(done)
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

export async function uploadImage(file: File): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height))
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) })
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))
    if (!blob) throw new Error()
    return (await api<{ url: string }>('/images', { body: blob, token: get().session?.token })).url
  } catch (error) {
    fail(error instanceof ApiError ? error : new Error('No se pudo leer esa foto. Usa JPG, PNG o WebP'))
    return null
  }
}

export async function resetDemo() {
  try {
    await api('/demo/reset', { method: 'POST', token: get().session?.token })
    logout(false)
    toast('Datos de demostración restaurados')
  } catch (error) { fail(error) }
}

export function useLiveState() {
  const token = useStore((s) => s.session?.token)
  useEffect(() => {
    if (!token) return
    refresh().catch(fail)
    return connect('/ws', token, {
      open: () => { set({ online: true }); refresh().catch(fail) },
      down: () => {
        set({ online: false })
        // Si la sesión venció, la consulta responde 401 y vuelve al inicio.
        refresh().catch((e) => { if (e instanceof ApiError && e.status === 401) fail(e) })
      },
      message: (data) => { const { version, patch } = data as { version: number; patch: Patch }; receive(version, patch) },
      logout: () => { logout(false); toast('Tu sesión se cerró. Ingresa otra vez', 'info') },
    })
  }, [token])
}

/** Estado compartido; las pantallas solo se montan cuando ya cargó. */
export const useData = () => useStore((s) => s.state!)
export function useMe(): Pick<User, 'id' | 'name' | 'role'> { return useStore((s) => s.session!.user) }

export function useNow(everyMs = 10_000) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), everyMs); return () => clearInterval(t) }, [everyMs])
  return now
}

// ───── Textos compartidos ─────
export const money = (cents: number) => `${cents < 0 ? '−' : ''}S/ ${(Math.abs(cents) / 100).toFixed(2)}`
export const clock = (at: number | null) => at ? new Date(at).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima' }) : '—'
export const duration = (minutes: number) => minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
export const minutesSince = (from: number, to: number) => Math.max(0, Math.floor((to - from) / 60_000))
export const ROLE_NAMES: Record<Role, string> = { admin: 'Administrador', mozo: 'Mozo', caja: 'Caja', cocina: 'Cocina' }
export const personName = (state: State, id: string | null) =>
  !id ? 'Sin asignar' : id === CLIENT_ID ? 'Cliente (QR)' : state.users.find((u) => u.id === id)?.name ?? 'Usuario'
export function placeOf(state: State, attentionId: string) {
  const attention = state.attentions.find((a) => a.id === attentionId)
  return attention?.tableId ? state.tables.find((t) => t.id === attention.tableId)!.name : `Para llevar · ${attention?.customerName}`
}
/** Convierte "12.50" en céntimos; null si no es un monto válido. */
export function toCents(value: string) {
  const clean = value.trim().replace(',', '.')
  return /^\d{1,6}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null
}
