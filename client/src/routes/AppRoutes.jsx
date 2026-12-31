import { Routes, Route } from 'react-router-dom';
import Login from '../pages/auth/Login';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import DashboardLayout from '../layouts/DashboardLayout';
import Dashboard from '../pages/common/Dashboard';
import { Unauthorized, NotFound } from '../pages/common/StatusPages';
import { OwnerShopsPage, EmployeeDashboard } from '../pages/shops/ShopPages';
import { OwnerEmployeesPage as EmployeesPage, OwnerAgentsPage as AgentsPage } from '../pages/shops/OwnerTeamPages';
import { MedicinesPage, InventoryPage, StockListPage } from '../pages/inventory/InventoryPages';
import LedgerPage from '../pages/inventory/LedgerPage';
import AdminDashboard from '../pages/admin/AdminDashboard';
import AdminShopsPage from '../pages/admin/AdminShopsPage';
import AdminUsersPage from '../pages/admin/AdminUsersPage';
import AdminMedicinesPage from '../pages/admin/AdminMedicinesPage';
import OwnerDashboard from '../pages/owner/OwnerDashboard';
import { BillingPage } from '../pages/sales/SalesPages';
import OwnerSalesPage from '../pages/sales/OwnerSalesPage';
import { VerificationHome, CountVerification, OwnerVerifications, ReviewVerification } from '../pages/verifications/VerificationPages';
import NotificationsPage from '../pages/notifications/NotificationsPage';
import { PurchaseRequestsPage, PurchaseRequestDetailPage } from '../pages/purchasing/OwnerPurchasingPages';
import { AgentRequestsPage, AgentQuotePage, AgentQuotationsPage } from '../pages/purchasing/AgentPurchasingPages';
import { OrdersListPage, OrderDetailPage } from '../pages/orders/OrderPages';
import ReportsPage from '../pages/reports/ReportsPage';
import AuditLogsPage from '../pages/audit/AuditLogsPage';
import ChangePassword from '../pages/auth/ChangePassword';
const roleRoutes = [['owner', 'owner'], ['employee', 'employee'], ['agent', 'agent'], ['distributor', 'distributor'], ['admin', 'super_admin']];
export default function AppRoutes() { return <Routes><Route path="/login" element={<Login />}/><Route element={<ProtectedRoute/>}><Route element={<DashboardLayout/>}>{roleRoutes.map(([path, role]) => <Route key={path} element={<RoleRoute roles={[role]}/> }><Route path={`/${path}/dashboard`} element={role === 'employee' ? <EmployeeDashboard/> : role === 'super_admin' ? <AdminDashboard/> : role === 'owner' ? <OwnerDashboard/> : <Dashboard title={`${path[0].toUpperCase()}${path.slice(1)}`}/>}/></Route>)}<Route element={<RoleRoute roles={['super_admin']}/> }><Route path="/admin/shops" element={<AdminShopsPage/>}/><Route path="/admin/users" element={<AdminUsersPage/>}/><Route path="/admin/medicines" element={<AdminMedicinesPage/>}/><Route path="/admin/reports" element={<ReportsPage/>}/><Route path="/admin/audit-logs" element={<AuditLogsPage/>}/></Route><Route element={<RoleRoute roles={['owner']}/> }><Route path="/owner/shops" element={<OwnerShopsPage/>}/><Route path="/owner/employees" element={<EmployeesPage/>}/><Route path="/owner/agents" element={<AgentsPage/>}/><Route path="/owner/medicines" element={<MedicinesPage/>}/><Route path="/owner/inventory" element={<InventoryPage/>}/><Route path="/owner/low-stock" element={<StockListPage kind="low"/>}/><Route path="/owner/expiring" element={<StockListPage kind="expiring"/>}/><Route path="/owner/sales" element={<OwnerSalesPage/>}/><Route path="/owner/verification" element={<VerificationHome/>}/><Route path="/owner/verification/:id" element={<CountVerification/>}/><Route path="/owner/verifications" element={<OwnerVerifications/>}/><Route path="/owner/verifications/:id" element={<ReviewVerification/>}/>
<Route path="/owner/purchase-requests" element={<PurchaseRequestsPage/>}/>
<Route path="/owner/purchase-requests/:id" element={<PurchaseRequestDetailPage/>}/>
<Route path="/owner/orders" element={<OrdersListPage/>}/>
<Route path="/owner/orders/:id" element={<OrderDetailPage/>}/>
<Route path="/owner/reports" element={<ReportsPage/>}/>
<Route path="/owner/audit-logs" element={<AuditLogsPage/>}/>
<Route path="/owner/ledger" element={<LedgerPage/>}/>
</Route>
<Route element={<RoleRoute roles={['agent']}/> }>
<Route path="/agent/requests" element={<AgentRequestsPage/>}/>
<Route path="/agent/requests/:id" element={<AgentQuotePage/>}/>
<Route path="/agent/quotations" element={<AgentQuotationsPage/>}/>
</Route>
<Route element={<RoleRoute roles={['distributor']}/> }>
<Route path="/distributor/orders" element={<OrdersListPage distributor/>}/>
<Route path="/distributor/orders/:id" element={<OrderDetailPage/>}/>
</Route>
<Route element={<RoleRoute roles={['employee']}/> }><Route path="/employee/inventory" element={<InventoryPage readOnly/>}/><Route path="/employee/low-stock" element={<StockListPage kind="low"/>}/><Route path="/employee/expiring" element={<StockListPage kind="expiring"/>}/><Route path="/employee/billing" element={<BillingPage/>}/><Route path="/employee/sales" element={<SalesPage/>}/><Route path="/employee/verification" element={<VerificationHome/>}/><Route path="/employee/verification/:id" element={<CountVerification/>}/>
<Route path="/employee/orders" element={<OrdersListPage/>}/>
<Route path="/employee/orders/:id" element={<OrderDetailPage/>}/>
</Route><Route path="/account/password" element={<ChangePassword/>}/><Route path="/notifications" element={<NotificationsPage/>}/></Route></Route><Route path="/unauthorized" element={<Unauthorized/>}/><Route path="*" element={<NotFound/>}/></Routes>; }
