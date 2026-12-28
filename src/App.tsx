import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router'
import Layout from './components/Layout'
import { ToastProvider } from './components/ui'
import { DataProvider, useData } from './data/store'
import JobCardPrint from './pages/JobCardPrint'
import Login from './pages/Login'
import FinishedGoods from './pages/owner/FinishedGoods'
import Home from './pages/owner/Home'
import InwardDetail from './pages/owner/InwardDetail'
import { InwardInvoicePrint, InwardSheetPrint } from './pages/owner/InwardDocs'
import InwardList from './pages/owner/InwardList'
import InwardNew from './pages/owner/InwardNew'
import InwardPackingSlip from './pages/owner/InwardPackingSlip'
import InwardPrint from './pages/owner/InwardPrint'
import People from './pages/owner/People'
import IssueJobCardPrint from './pages/IssueJobCardPrint'
import UnitCutting from './pages/unit/UnitCutting'
import UnitIssue from './pages/unit/UnitIssue'
import BomMaster from './pages/owner/masters/BomMaster'
import PurchaseMaster from './pages/owner/masters/PurchaseMaster'
import FabricMasterPage from './pages/owner/masters/FabricMasterPage'
import MastersHub from './pages/owner/masters/MastersHub'
import PartyMaster from './pages/owner/masters/PartyMaster'
import TransportMaster from './pages/owner/masters/TransportMaster'
import ProductMasterPrint from './pages/owner/ProductMasterPrint'
import ProductionDetail from './pages/owner/ProductionDetail'
import ProductionList from './pages/owner/ProductionList'
import ProductionNew from './pages/owner/ProductionNewV2'
import { ProductionRegisterPrint, ProductionSheetPrint } from './pages/owner/ProductionPrint'
import ProductionSlips from './pages/owner/ProductionSlips'
import Stock from './pages/owner/Stock'
import StockFabric from './pages/owner/StockFabric'
import StyleDetail from './pages/owner/StyleDetail'
import Styles from './pages/owner/Styles'
import UnitList from './pages/unit/UnitList'
import UnitProduction from './pages/unit/UnitProduction'

function RedirectWithId({ to }: { to: (id: string, extra?: string) => string }) {
  const { id = '', unit, key } = useParams()
  return <Navigate to={to(id || key || '', unit)} replace />
}

function AppRoutes() {
  const { user } = useData()
  if (!user) return <Login />
  return (
    <Routes>
      {/* full-page, printable – no sidebar */}
      {user.role === 'owner' && <Route path="/inward/print" element={<InwardPrint />} />}
      {user.role === 'owner' && <Route path="/inward/:id/print" element={<InwardSheetPrint />} />}
      {user.role === 'owner' && <Route path="/inward/:id/invoice" element={<InwardInvoicePrint />} />}
      {user.role === 'owner' && <Route path="/inward/:id/packing-slip" element={<InwardPackingSlip />} />}
      {user.role === 'owner' && <Route path="/product-master/print" element={<ProductMasterPrint />} />}
      {user.role === 'owner' && <Route path="/product-master/print/:category" element={<ProductMasterPrint />} />}
      {user.role === 'owner' && <Route path="/production/print" element={<ProductionRegisterPrint />} />}
      {user.role === 'owner' && <Route path="/production/:id/print" element={<ProductionSheetPrint />} />}
      {user.role === 'owner' && <Route path="/production/:id/slips" element={<ProductionSlips />} />}
      {user.role === 'owner' && <Route path="/production/:id/jobcard/:unit" element={<JobCardPrint />} />}
      {user.role === 'owner' && <Route path="/productions/:id/slips" element={<RedirectWithId to={(id) => `/production/${id}/slips`} />} />}
      {user.role === 'owner' && <Route path="/productions/:id/jobcard/:unit" element={<RedirectWithId to={(id, unit) => `/production/${id}/jobcard/${unit}`} />} />}
      {user.role === 'owner' && <Route path="/production/:id/issue/:iid/jobcard" element={<IssueJobCardPrint />} />}
      {user.role !== 'owner' && <Route path="/u/p/:id/jobcard" element={<JobCardPrint />} />}
      {user.role !== 'owner' && <Route path="/u/i/:pid/:iid/jobcard" element={<IssueJobCardPrint />} />}
      <Route element={<Layout />}>
        {user.role === 'owner' ? (
          <>
            <Route path="/home" element={<Home />} />
            <Route path="/inward" element={<InwardList />} />
            <Route path="/inward/new" element={<InwardNew />} />
            <Route path="/inward/:id/edit" element={<InwardNew />} />
            <Route path="/inward/:id" element={<InwardDetail />} />
            <Route path="/masters" element={<MastersHub />} />
            <Route path="/masters/product" element={<Navigate to="/product-master" replace />} />
            <Route path="/masters/party" element={<PartyMaster />} />
            <Route path="/masters/transport" element={<TransportMaster />} />
            <Route path="/masters/fabric" element={<FabricMasterPage />} />
            <Route path="/masters/purchase" element={<PurchaseMaster />} />
            <Route path="/masters/bom" element={<BomMaster />} />
            <Route path="/product-master" element={<Styles />} />
            <Route path="/product-master/category/:category" element={<Styles />} />
            <Route path="/product-master/fabric/:fabric" element={<Styles />} />
            <Route path="/product-master/style/new" element={<StyleDetail />} />
            <Route path="/product-master/style/:id" element={<StyleDetail />} />
            <Route path="/fabric-master" element={<Stock />} />
            <Route path="/fabric-master/:key" element={<StockFabric />} />
            <Route path="/production" element={<ProductionList />} />
            <Route path="/production/new" element={<ProductionNew />} />
            <Route path="/production/:id" element={<ProductionDetail />} />
            <Route path="/people" element={<People />} />
            <Route path="/job-workers" element={<Navigate to="/people" replace />} />
            <Route path="/job-workers/:name" element={<Navigate to="/people" replace />} />
            <Route path="/finished-goods" element={<FinishedGoods />} />
            {/* Old URL redirects */}
            <Route path="/styles" element={<Navigate to="/product-master" replace />} />
            <Route path="/stock" element={<Navigate to="/fabric-master" replace />} />
            <Route path="/stock/:key" element={<RedirectWithId to={(k) => `/fabric-master/${encodeURIComponent(k)}`} />} />
            <Route path="/productions" element={<Navigate to="/production" replace />} />
            <Route path="/productions/new" element={<Navigate to="/production/new" replace />} />
            <Route path="/productions/:id" element={<RedirectWithId to={(id) => `/production/${id}`} />} />
            <Route path="*" element={<Navigate to="/home" replace />} />
          </>
        ) : (
          <>
            <Route path="/u/new" element={<UnitList tab="new" />} />
            <Route path="/u/working" element={<UnitList tab="working" />} />
            <Route path="/u/done" element={<UnitList tab="done" />} />
            <Route path="/u/p/:id" element={<UnitProduction />} />
            {user.role === 'cutting' && <Route path="/u/c/:pid/:cid" element={<UnitCutting />} />}
            {user.role !== 'cutting' && <Route path="/u/i/:pid/:iid" element={<UnitIssue />} />}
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
