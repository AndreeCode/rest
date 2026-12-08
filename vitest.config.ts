import { defineConfig } from 'vitest/config'

// Las pruebas cubren el dominio puro: no necesitan el plugin de Cloudflare.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } })
