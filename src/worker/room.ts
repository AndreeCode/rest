import { DurableObject } from 'cloudflare:workers'
import type { Command } from '../shared/commands'
import { applyPatch, DomainError, execute, publicView } from '../shared/domain'
import type { Actor, Patch, PublicView, State, User } from '../shared/types'
import { checkPassword, hashPassword } from './passwords'
import { loadState, resetToDemo, savePatch } from './store'

export type CommandResult =
  | { ok: true; version: number; patch: Patch }
  | { ok: false; status: 403 | 404 | 409; message: string }

/**
 * Único escritor del restaurante. Procesa las operaciones de una en una (dos cajas
 * no pueden cobrar el mismo saldo), guarda en D1 y avisa a las pantallas conectadas.
 */
export class RestaurantRoom extends DurableObject<Env> {
  private state: State | null = null
  private version = 0
  private queue: Promise<unknown> = Promise.resolve()
  private failures = new Map<string, { count: number; until: number }>()

  private serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.catch(() => {})
    return run
  }

  private async load(): Promise<State> {
    if (!this.state) {
      const now = Date.now()
      this.state = (await loadState(this.env.DB, now)) ?? (await resetToDemo(this.env.DB, now))
      // Tras reiniciar el objeto la versión salta, y las pantallas vuelven a pedir todo.
      this.version = now
    }
    return this.state
  }

  async snapshot() {
    return this.serial(async () => ({ state: await this.load(), version: this.version }))
  }

  async run(cmd: Command, actor: Actor): Promise<CommandResult> {
    return this.serial(async () => {
      const state = await this.load()
      try {
        const patch = execute(state, cmd, actor, Date.now())
        if (!Object.keys(patch).length) return { ok: true as const, version: this.version, patch }
        await savePatch(this.env.DB, patch, state, cmd.type === 'user.save' ? await this.credentialWrites(patch.users![0].id, cmd.password) : [])
        this.state = applyPatch(state, patch)
        this.version++
        this.disconnectChangedUsers(state, patch, cmd.type === 'user.save' && !!cmd.password)
        this.broadcast(patch)
        return { ok: true as const, version: this.version, patch }
      } catch (error) {
        if (error instanceof DomainError) return { ok: false as const, status: error.status, message: error.message }
        this.state = null // ante un fallo de escritura, se relee D1
        throw error
      }
    })
  }

  private async credentialWrites(userId: string, password?: string) {
    if (!password) return []
    const { salt, hash } = await hashPassword(password)
    return [
      this.env.DB.prepare('INSERT INTO credentials (user_id, salt, hash) VALUES (?1, ?2, ?3) ON CONFLICT(user_id) DO UPDATE SET salt = excluded.salt, hash = excluded.hash').bind(userId, salt, hash),
      this.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(userId),
    ]
  }

  /** Comprueba la contraseña. Tras 5 fallos seguidos desde una misma IP, espera un minuto. */
  async login(username: string, password: string, ip: string): Promise<{ ok: true; user: Pick<User, 'id' | 'name' | 'role'> } | { ok: false; status: 401 | 429; message: string }> {
    const now = Date.now()
    for (const [key, entry] of this.failures) if (entry.until < now) this.failures.delete(key)
    const key = `${ip}|${username}`
    const attempts = this.failures.get(key)?.count ?? 0
    if (attempts >= 5) return { ok: false, status: 429, message: 'Demasiados intentos. Espera un minuto y vuelve a probar' }
    // Se cuenta antes de comprobar: los intentos en paralelo también suman.
    this.failures.set(key, { count: attempts + 1, until: now + 60_000 })

    const user = (await this.snapshot()).state.users.find((u) => u.username === username && u.active)
    const stored = user && await this.env.DB.prepare('SELECT salt, hash FROM credentials WHERE user_id = ?1').bind(user.id).first<{ salt: string; hash: string }>()
    const initial = user?.role === 'admin' ? this.env.ADMIN_PASSWORD : this.env.STAFF_PASSWORD
    // Aunque el usuario no exista se calcula un hash: el tiempo de respuesta no lo delata.
    const valid = await checkPassword(password, stored || await hashPassword(initial || crypto.randomUUID()))
    if (!user || !valid) return { ok: false, status: 401, message: 'Usuario o contraseña incorrectos' }
    this.failures.delete(key)
    return { ok: true, user: { id: user.id, name: user.name, role: user.role } }
  }

  async restaurantName() { return (await this.snapshot()).state.settings[0].restaurantName }

  async qrView(token: string): Promise<PublicView | null> {
    return this.serial(async () => {
      const state = await this.load()
      const table = state.tables.find((t) => t.qrToken === token && t.active)
      return table ? publicView(state, table) : null
    })
  }

  async qrTableId(token: string) {
    return this.serial(async () => (await this.load()).tables.find((t) => t.qrToken === token && t.active)?.id ?? null)
  }

  async reset() {
    await this.serial(async () => {
      this.state = await resetToDemo(this.env.DB, Date.now())
      this.version = Date.now()
      // Las sesiones se borraron: cada pantalla vuelve al inicio.
      for (const ws of this.ctx.getWebSockets('staff')) this.expel(ws)
      this.notifyTables()
    })
  }

  /** El Worker ya validó la sesión o el QR; aquí solo se acepta la conexión. */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const pair = new WebSocketPair()
    const tag = url.searchParams.get('tag')!
    // Con hibernación, las conexiones quietas no consumen duración.
    this.ctx.acceptWebSocket(pair[1], [tag, ...(url.searchParams.get('user') ? [`user:${url.searchParams.get('user')}`] : [])])
    return new Response(null, { status: 101, webSocket: pair[0], headers: { 'Sec-WebSocket-Protocol': 'comanda' } })
  }

  webSocketMessage() {}
  webSocketClose(ws: WebSocket) { try { ws.close() } catch { /* ya estaba cerrada */ } }

  /** Cambiar el rol, la contraseña o desactivar a alguien lo devuelve a la pantalla de acceso. */
  private disconnectChangedUsers(previous: State, patch: Patch, newPassword: boolean) {
    for (const user of patch.users ?? []) {
      const before = previous.users.find((u) => u.id === user.id)
      if (!before || (user.active && before.role === user.role && !newPassword)) continue
      for (const ws of this.ctx.getWebSockets(`user:${user.id}`)) this.expel(ws)
    }
  }

  private broadcast(patch: Patch) {
    const message = JSON.stringify({ version: this.version, patch })
    for (const ws of this.ctx.getWebSockets('staff')) this.send(ws, message)

    if (patch.dishes || patch.categories || patch.promotions || patch.settings?.length && !patch.orders) return this.notifyTables()
    const attentionIds = new Set([...(patch.attentions ?? []).map((a) => a.id), ...(patch.orders ?? []).map((o) => o.attentionId), ...(patch.payments ?? []).map((p) => p.attentionId)])
    const tableIds = new Set(this.state!.attentions.filter((a) => attentionIds.has(a.id)).map((a) => a.tableId))
    for (const id of tableIds) if (id) this.notifyTables(id)
  }

  /** Al celular del cliente solo le llega un aviso; luego pide su propia mesa. */
  private notifyTables(tableId?: string) {
    const ids = tableId ? [tableId] : this.state!.tables.map((t) => t.id)
    for (const id of ids) for (const ws of this.ctx.getWebSockets(`table:${id}`)) this.send(ws, '{"refresh":true}')
  }

  /** El aviso va como mensaje porque un proxy intermedio puede tragarse el código de cierre. */
  private expel(ws: WebSocket) {
    this.send(ws, '{"logout":true}')
    ws.close(1000, 'logout')
  }

  private send(ws: WebSocket, message: string) {
    try { ws.send(message) } catch { /* conexión cerrándose */ }
  }
}
