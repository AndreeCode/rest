import { lazy, StrictMode, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import type { Role } from '../shared/types'
import { Layout } from './Layout'
import { Cashier } from './pages/Cashier'
import { Kitchen } from './pages/Kitchen'
import { Login } from './pages/Login'
import { NewTakeaway, WaiterOrders, WaiterTable, WaiterTables } from './pages/Waiter'
import { useStore } from './store'
import './styles.css'
import { Toasts } from './ui'

const Qr = lazy(() => import('./pages/Qr'))
const admin = () => import('./pages/Admin')
const Dashboard = lazy(() => admin().then((m) => ({ default: m.Dashboard })))
const AdminMenu = lazy(() => admin().then((m) => ({ default: m.AdminMenu })))
const AdminTables = lazy(() => admin().then((m) => ({ default: m.AdminTables })))
const Assignment = lazy(() => admin().then((m) => ({ default: m.Assignment })))
const AdminUsers = lazy(() => admin().then((m) => ({ default: m.AdminUsers })))
const AdminOrders = lazy(() => admin().then((m) => ({ default: m.AdminOrders })))

export const HOME: Record<Role, string> = { admin: '/admin', mozo: '/mozo', caja: '/caja', cocina: '/cocina' }

function Only({ role, children }: { role: Role; children: ReactNode }) {
  const session = useStore((s) => s.session)
  if (!session) return <Navigate to="/" replace />
  return session.user.role === role ? <Layout>{children}</Layout> : <Navigate to={HOME[session.user.role]} replace />
}
const Home = () => { const s = useStore((x) => x.session); return s ? <Navigate to={HOME[s.user.role]} replace /> : <Login /> }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<p className="p-8 text-muted">Cargando…</p>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/qr/:token" element={<Qr />} />
          <Route path="/mozo" element={<Only role="mozo"><WaiterTables /></Only>} />
          <Route path="/mozo/mesa/:id" element={<Only role="mozo"><WaiterTable /></Only>} />
          <Route path="/mozo/pedidos" element={<Only role="mozo"><WaiterOrders /></Only>} />
          <Route path="/mozo/llevar" element={<Only role="mozo"><NewTakeaway /></Only>} />
          <Route path="/cocina" element={<Only role="cocina"><Kitchen /></Only>} />
          <Route path="/caja" element={<Only role="caja"><Cashier /></Only>} />
          <Route path="/caja/cuenta/:id" element={<Only role="caja"><Cashier /></Only>} />
          <Route path="/caja/llevar" element={<Only role="caja"><NewTakeaway /></Only>} />
          <Route path="/admin" element={<Only role="admin"><Dashboard /></Only>} />
          <Route path="/admin/carta" element={<Only role="admin"><AdminMenu /></Only>} />
          <Route path="/admin/mesas" element={<Only role="admin"><AdminTables /></Only>} />
          <Route path="/admin/asignacion" element={<Only role="admin"><Assignment /></Only>} />
          <Route path="/admin/usuarios" element={<Only role="admin"><AdminUsers /></Only>} />
          <Route path="/admin/pedidos" element={<Only role="admin"><AdminOrders /></Only>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <Toasts />
    </BrowserRouter>
  </StrictMode>,
)
