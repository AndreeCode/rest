import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { commandSchema, lines } from '../shared/commands'
import { CLIENT_ID, type Role, type User } from '../shared/types'

export { RestaurantRoom } from './room'

type Vars = { user: Pick<User, 'id' | 'name' | 'role'>; token: string }
const SESSION_MS = 12 * 60 * 60 * 1000
const IMAGE_TYPES = ['image/webp', 'image/jpeg', 'image/png']

const room = (env: Env) => env.ROOM.get(env.ROOM.idFromName('principal'))

async function parse<T extends z.ZodType>(schema: T, request: Request): Promise<z.output<T>> {
  const result = schema.safeParse(await request.json().catch(() => null))
  if (!result.success) throw new HTTPException(400, { message: result.error.issues[0]?.message ?? 'Datos no válidos' })
  return result.data
}

const findSession = (env: Env, token: string) =>
  env.DB.prepare('SELECT u.id, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?1 AND s.expires_at > ?2 AND u.active = 1')
    .bind(token, Date.now()).first<{ id: string; name: string; role: Role }>()

const auth = createMiddleware<{ Bindings: Env; Variables: Vars }>(async (c, next) => {
  const token = c.req.header('Authorization')?.replace(/^Bearer /, '') ?? ''
  const user = token ? await findSession(c.env, token) : null
  if (!user) throw new HTTPException(401, { message: 'Tu sesión terminó. Elige tu usuario otra vez' })
  c.set('user', user)
  c.set('token', token)
  await next()
})

const app = new Hono<{ Bindings: Env; Variables: Vars }>().basePath('/api')

app.use(bodyLimit({ maxSize: 400 * 1024, onError: () => { throw new HTTPException(413, { message: 'El archivo es demasiado grande' }) } }))

app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ message: error.message }, error.status)
  console.error(error)
  return c.json({ message: 'No se pudo completar la operación. Inténtalo otra vez' }, 500)
})

app.get('/health', (c) => c.json({ ok: true }))

// Acceso de demostración: se elige un usuario, sin contraseña (ver docs/sdd/spec.md).
app.get('/demo/users', async (c) => {
  const { state } = await room(c.env).snapshot()
  return c.json({
    restaurantName: state.settings[0].restaurantName,
    users: state.users.filter((u) => u.active),
    tables: state.tables.filter((t) => t.active).map(({ name, qrToken }) => ({ name, qrToken })),
  })
})

app.post('/session', async (c) => {
  const { userId } = await parse(z.object({ userId: z.string().max(64) }), c.req.raw)
  const user = await c.env.DB.prepare('SELECT id, name, role FROM users WHERE id = ?1 AND active = 1').bind(userId).first()
  if (!user) throw new HTTPException(404, { message: 'Ese usuario no está activo' })
  const token = crypto.randomUUID() + crypto.randomUUID()
  const now = Date.now()
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?1').bind(now),
    c.env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?1, ?2, ?3)').bind(token, userId, now + SESSION_MS),
  ])
  return c.json({ token, user })
})

app.delete('/session', auth, async (c) => {
  await c.env.DB.prepare('DELETE FROM sessions WHERE token = ?1').bind(c.var.token).run()
  return c.json({ ok: true })
})

app.get('/state', auth, async (c) => c.json(await room(c.env).snapshot()))

app.post('/commands', auth, async (c) => {
  const cmd = await parse(commandSchema, c.req.raw)
  const result = await room(c.env).run(cmd, { id: c.var.user.id, role: c.var.user.role })
  return result.ok ? c.json({ version: result.version, patch: result.patch }) : c.json({ message: result.message }, result.status)
})

app.post('/demo/reset', auth, async (c) => {
  if (c.var.user.role !== 'admin') throw new HTTPException(403, { message: 'Solo el administrador puede reiniciar la demo' })
  await room(c.env).reset()
  return c.json({ ok: true })
})

app.post('/images', auth, async (c) => {
  if (c.var.user.role !== 'admin') throw new HTTPException(403, { message: 'Solo el administrador puede subir fotos' })
  const mime = c.req.header('Content-Type') ?? ''
  if (!IMAGE_TYPES.includes(mime)) throw new HTTPException(415, { message: 'Usa una foto JPG, PNG o WebP' })
  const data = await c.req.arrayBuffer()
  if (!data.byteLength) throw new HTTPException(400, { message: 'La foto está vacía' })
  const id = crypto.randomUUID()
  await c.env.DB.prepare('INSERT INTO images (id, mime, data, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, mime, data, Date.now()).run()
  return c.json({ url: `/api/images/${id}` })
})

app.get('/images/:id', async (c) => {
  const row = await c.env.DB.prepare('SELECT mime, data FROM images WHERE id = ?1').bind(c.req.param('id')).first<{ mime: string; data: number[] }>()
  if (!row) return c.json({ message: 'La foto no existe' }, 404)
  return new Response(new Uint8Array(row.data), {
    headers: { 'Content-Type': row.mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
  })
})

// ───── Cliente por QR: el token de la mesa es su único permiso ─────

const missingTable = () => new HTTPException(404, { message: 'Este código QR no corresponde a una mesa activa' })

app.get('/qr/:token', async (c) => {
  const view = await room(c.env).qrView(c.req.param('token'))
  if (!view) throw missingTable()
  return c.json(view)
})

app.post('/qr/:token/orders', async (c) => {
  const body = await parse(z.object({ id: z.uuid(), items: lines }), c.req.raw)
  const stub = room(c.env)
  const tableId = await stub.qrTableId(c.req.param('token'))
  if (!tableId) throw missingTable()
  const result = await stub.run({ type: 'order.create', tableId, ...body }, { id: CLIENT_ID, role: 'cliente', tableId })
  return result.ok ? c.json({ ok: true }) : c.json({ message: result.message }, result.status)
})

// ───── Tiempo real ─────

app.get('/ws', async (c) => {
  if (c.req.header('Upgrade') !== 'websocket') throw new HTTPException(426, { message: 'Se esperaba un WebSocket' })
  // El token viaja como subprotocolo para que no quede en la URL ni en los registros.
  const [, token = ''] = (c.req.header('Sec-WebSocket-Protocol') ?? '').split(',').map((s) => s.trim())
  const params = new URLSearchParams()
  const qr = c.req.query('qr')
  if (qr) {
    const tableId = await room(c.env).qrTableId(qr)
    if (!tableId) throw missingTable()
    params.set('tag', `table:${tableId}`)
  } else {
    const user = await findSession(c.env, token)
    if (!user) throw new HTTPException(401, { message: 'Sesión no válida' })
    params.set('tag', 'staff')
    params.set('user', user.id)
  }
  return room(c.env).fetch(new Request(`https://room/ws?${params}`, { headers: { Upgrade: 'websocket' } }))
})

app.notFound((c) => c.json({ message: 'Ruta no encontrada' }, 404))

export default app
