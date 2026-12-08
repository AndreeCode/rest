export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const { body, token } = options
  const raw = body instanceof Blob
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': raw ? body.type : 'application/json' }),
      },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('Sin conexión con el servidor. Revisa tu internet', 0)
  }
  const data = await response.json().catch(() => null) as (T & { message?: string }) | null
  if (!response.ok || !data) throw new ApiError(data?.message ?? 'No se pudo completar la operación', response.status)
  return data
}

/** WebSocket que se reconecta solo. Devuelve la función para cerrarlo. */
export function connect(path: string, token: string | null, on: { open(): void; message(data: unknown): void; down(): void; logout?(): void }) {
  let socket: WebSocket | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let attempt = 0
  const start = () => {
    socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api${path}`, token ? ['comanda', token] : ['comanda'])
    socket.onopen = () => { attempt = 0; on.open() }
    socket.onmessage = (event) => {
      const data = JSON.parse(event.data)
      if (!data.logout) return on.message(data)
      stopped = true
      on.logout?.()
    }
    socket.onclose = () => {
      if (stopped) return
      on.down()
      timer = setTimeout(start, Math.min(15_000, 1000 * 2 ** attempt++))
    }
  }
  start()
  return () => { stopped = true; clearTimeout(timer); socket?.close() }
}
