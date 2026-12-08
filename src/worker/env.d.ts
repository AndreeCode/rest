interface Env {
  DB: D1Database
  ROOM: DurableObjectNamespace<import('./room').RestaurantRoom>
  /** Claves iniciales: valen hasta que el administrador le pone una propia a cada usuario. */
  ADMIN_PASSWORD?: string
  STAFF_PASSWORD?: string
}
