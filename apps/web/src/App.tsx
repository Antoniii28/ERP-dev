import { PurchaseOrdersPage } from './screens/PurchaseOrdersPage';
import { TradeDeskPage } from './screens/TradeDeskPage';
import { PosPage } from './screens/PosPage';
import { SalesPage } from './screens/SalesPage';
import { StockPage } from './screens/StockPage';
import { CatalogPage } from './screens/CatalogPage';
import { Navigate, Route, Routes } from 'react-router-dom';

import { ProtectedRoute } from './auth/ProtectedRoute';
import { MainLayout } from './layouts/MainLayout';
import { DashboardPage } from './screens/DashboardPage';
import { CoreOperationsPage } from './screens/CoreOperationsPage';
import { CommercialPage } from './screens/CommercialPage';
import { ForgotPasswordPage } from './screens/ForgotPasswordPage';
import { LoginPage } from './screens/LoginPage';
import { ResetPasswordPage } from './screens/ResetPasswordPage';
import { ReportsPage } from './screens/ReportsPage';
import { CrmPage } from './screens/CrmPage';
import { InsightsPage } from './screens/InsightsPage';
import { OrganizationsPage } from './screens/OrganizationsPage';
import { RolesPage } from './screens/RolesPage';
import { UsersPage } from './screens/UsersPage';

const App = () => (
  <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route path="/reset-password" element={<ResetPasswordPage />} />
    <Route element={<ProtectedRoute />}>
      <Route element={<MainLayout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/roles" element={<RolesPage />} />
        <Route path="/organizations" element={<OrganizationsPage />} />
        <Route path="/purchase-orders" element={<PurchaseOrdersPage />} />
        <Route path="/pos" element={<PosPage />} />
        <Route path="/sales" element={<SalesPage />} />
        <Route path="/stock" element={<StockPage />} />
        <Route path="/catalog" element={<CatalogPage />} />
        <Route
          path="/customers"
          element={<CoreOperationsPage key="customers" view="customers" />}
        />
        <Route
          path="/suppliers"
          element={<CoreOperationsPage key="suppliers" view="suppliers" />}
        />
        <Route path="/finance" element={<CommercialPage key="finance" financeOnly />} />
        <Route
          path="/purchases"
          element={<TradeDeskPage key="purchases" initialKind="purchase" />}
        />
        <Route path="/operations" element={<CoreOperationsPage key="legacy-operations" />} />
        <Route path="/commercial" element={<CommercialPage key="legacy-commercial" />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/crm" element={<CrmPage />} />
        <Route path="/insights" element={<InsightsPage />} />
      </Route>
    </Route>
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes>
);

export default App;
