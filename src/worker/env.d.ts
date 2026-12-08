interface Env {
  DB: D1Database
  ROOM: DurableObjectNamespace<import('./room').RestaurantRoom>
}
