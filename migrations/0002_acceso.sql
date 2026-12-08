-- Acceso con usuario y contraseña, y pedidos por QR opcionales.
ALTER TABLE users ADD COLUMN username TEXT;
UPDATE users SET username = CASE id
  WHEN 'u-admin' THEN 'rosa' WHEN 'u-mozo1' THEN 'luis' WHEN 'u-mozo2' THEN 'carla'
  WHEN 'u-mozo3' THEN 'diego' WHEN 'u-caja' THEN 'elena' WHEN 'u-cocina' THEN 'marco'
  ELSE substr(lower(id), 1, 30) END;
CREATE UNIQUE INDEX users_username ON users(username);

-- Aparte de users: el hash nunca viaja a las pantallas.
CREATE TABLE credentials (
  user_id TEXT PRIMARY KEY,
  salt TEXT NOT NULL,
  hash TEXT NOT NULL
);

ALTER TABLE settings ADD COLUMN qr_orders INTEGER NOT NULL DEFAULT 0;

-- Las sesiones anteriores se abrieron sin contraseña.
DELETE FROM sessions;
