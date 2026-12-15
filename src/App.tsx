import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import Layout from './components/Layout'
import { ToastProvider } from './components/ui'
import { DataProvider, useData } from './data/store'
import JobCardPrint from './pages/JobCardPrint'
import Login from './pages/Login'
import FinishedGoods from './pages/owner/FinishedGoods'
import Home from './pages/owner/Home'
import InwardDetail from './pages/owner/InwardDetail'
import InwardList from './pages/owner/InwardList'
import InwardNew from './pages/owner/InwardNew'
import JobWorkers from './pages/owner/JobWorkers'
import ProductionDetail from './pages/owner/ProductionDetail'
import ProductionList from './pages/owner/ProductionList'
import ProductionNew from './pages/owner/ProductionNew'
import ProductionSlips from './pages/owner/ProductionSlips'
import Stock from './pages/owner/Stock'
import StockFabric from './pages/owner/StockFabric'
import Styles from './pages/owner/Styles'
import UnitList from './pages/unit/UnitList'
import UnitProduction from './pages/unit/UnitProduction'

function AppRoutes() {
  const { user } = useData()
  if (!user) return <Login />
  return (
    <Routes>
      {/* full-page, printable – no sidebar */}
      {user.role === 'owner' && <Route path="/productions/:id/slips" element={<ProductionSlips />} />}
      {user.role === 'owner' && <Route path="/productions/:id/jobcard/:unit" element={<JobCardPrint />} />}
      {user.role !== 'owner' && <Route path="/u/p/:id/jobcard" element={<JobCardPrint />} />}
      <Route element={<Layout />}>
        {user.role === 'owner' ? (
          <>
            <Route path="/home" element={<Home />} />
            <Route path="/inward" element={<InwardList />} />
            <Route path="/inward/new" element={<InwardNew />} />
            <Route path="/inward/:id" element={<InwardDetail />} />
            <Route path="/stock" element={<Stock />} />
            <Route path="/stock/:key" element={<StockFabric />} />
            <Route path="/styles" element={<Styles />} />
            <Route path="/job-workers" element={<JobWorkers />} />
            <Route path="/job-workers/:name" element={<JobWorkers />} />
            <Route path="/finished-goods" element={<FinishedGoods />} />
            <Route path="/productions" element={<ProductionList />} />
            <Route path="/productions/new" element={<ProductionNew />} />
            <Route path="/productions/:id" element={<ProductionDetail />} />
            <Route path="*" element={<Navigate to="/home" replace />} />
          </>
        ) : (
          <>
            <Route path="/u/new" element={<UnitList tab="new" />} />
            <Route path="/u/working" element={<UnitList tab="working" />} />
            <Route path="/u/done" element={<UnitList tab="done" />} />
            <Route path="/u/p/:id" element={<UnitProduction />} />
            <Route path="*" element={<Navigate to="/u/new" replace />} />
          </>
        )}
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <DataProvider>
          <AppRoutes />
        </DataProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
