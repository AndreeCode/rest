-- Dinero en céntimos (INTEGER) y fechas en milisegundos UTC (INTEGER).
CREATE TABLE settings (
  id TEXT PRIMARY KEY,
  restaurant_name TEXT NOT NULL,
  restrict_tables INTEGER NOT NULL DEFAULT 1,
  last_order_number INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','mozo','caja','cocina')),
  active INTEGER NOT NULL DEFAULT 1,
  shift_type TEXT CHECK (shift_type IN ('completo','medio')),
  shift_start TEXT,
  shift_end TEXT,
  available INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_expires ON sessions(expires_at);

CREATE TABLE tables (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  zone TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  active INTEGER NOT NULL DEFAULT 1,
  waiter_id TEXT REFERENCES users(id),
  qr_token TEXT NOT NULL UNIQUE
);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE dishes (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  prep_minutes INTEGER NOT NULL CHECK (prep_minutes > 0),
  image TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sold_out INTEGER NOT NULL DEFAULT 0
);

-- dish_ids guarda un arreglo JSON con los platos incluidos.
CREATE TABLE promotions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  discount_pct INTEGER NOT NULL CHECK (discount_pct BETWEEN 1 AND 90),
  dish_ids TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1
);

-- Fotos subidas por el administrador, ya reducidas en el navegador.
CREATE TABLE images (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE attentions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('mesa','llevar')),
  table_id TEXT REFERENCES tables(id),
  waiter_id TEXT REFERENCES users(id),
  customer_name TEXT,
  customer_phone TEXT,
  opened_by TEXT NOT NULL,
  opened_at INTEGER NOT NULL,
  closed_by TEXT,
  closed_at INTEGER,
  CHECK ((kind = 'mesa') = (table_id IS NOT NULL))
);
-- Una mesa no puede tener dos atenciones abiertas a la vez.
CREATE UNIQUE INDEX attentions_one_open ON attentions(table_id) WHERE closed_at IS NULL AND table_id IS NOT NULL;
CREATE INDEX attentions_closed ON attentions(closed_at);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  number INTEGER NOT NULL UNIQUE,
  attention_id TEXT NOT NULL REFERENCES attentions(id),
  origin TEXT NOT NULL CHECK (origin IN ('mozo','qr','llevar')),
  status TEXT NOT NULL,
  created_by TEXT NOT NULL,
  waiter_id TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  ready_at INTEGER,
  delivered_at INTEGER,
  delivered_by TEXT,
  cancelled_by TEXT
);
CREATE INDEX orders_attention ON orders(attention_id);

-- El nombre y el precio se copian al pedir: cambiar la carta no altera cuentas abiertas.
CREATE TABLE order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  dish_id TEXT NOT NULL REFERENCES dishes(id),
  name TEXT NOT NULL,
  unit_cents INTEGER NOT NULL CHECK (unit_cents >= 0),
  qty INTEGER NOT NULL CHECK (qty > 0),
  notes TEXT NOT NULL DEFAULT '',
  prep_minutes INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pendiente','en_preparacion','listo','entregado','cancelado','no_entregado')),
  reason TEXT,
  delivered_by TEXT,
  cancelled_by TEXT
);
CREATE INDEX order_items_order ON order_items(order_id);

-- Las devoluciones se guardan con monto negativo.
CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  attention_id TEXT NOT NULL REFERENCES attentions(id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents <> 0),
  method TEXT NOT NULL CHECK (method IN ('efectivo','tarjeta','transferencia','billetera')),
  registered_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX payments_attention ON payments(attention_id);

-- item_id nulo = cambio de estado del pedido completo.
CREATE TABLE history (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  item_id TEXT REFERENCES order_items(id),
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor TEXT NOT NULL,
  reason TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX history_order ON history(order_id);

-- La cuenta se calcula, no se guarda: así nunca queda desactualizada.
CREATE VIEW accounts AS
SELECT a.id AS attention_id, a.table_id, a.closed_at,
  COALESCE((SELECT SUM(i.unit_cents * i.qty) FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE o.attention_id = a.id AND i.status NOT IN ('cancelado','no_entregado')), 0) AS total_cents,
  COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.attention_id = a.id), 0) AS paid_cents
FROM attentions a;
