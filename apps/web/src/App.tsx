import { Navigate, Route, Routes } from 'react-router-dom';

import { ProtectedRoute } from './auth/ProtectedRoute';
import { MainLayout } from './layouts/MainLayout';
import { RequirePermission } from './components/ui';
import { CatalogPage } from './screens/CatalogPage';
import { CommercialPage } from './screens/CommercialPage';
import { ContactsPage } from './screens/ContactsPage';
import { FinancePage } from './screens/FinancePage';
import { CoreOperationsPage } from './screens/CoreOperationsPage';
import { CrmPage } from './screens/CrmPage';
import { DashboardPage } from './screens/DashboardPage';
import { ForgotPasswordPage } from './screens/ForgotPasswordPage';
import { LoginPage } from './screens/LoginPage';
import { OrganizationsPage } from './screens/OrganizationsPage';
import { PosPage } from './screens/PosPage';
import { PurchasesPage } from './screens/PurchasesPage';
import { ReportsPage } from './screens/ReportsPage';
import { ResetPasswordPage } from './screens/ResetPasswordPage';
import { RolesPage } from './screens/RolesPage';
import { SalesPage } from './screens/SalesPage';
import { StockPage } from './screens/StockPage';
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
        <Route path="/pos" element={<PosPage />} />
        <Route path="/sales" element={<SalesPage />} />
        <Route path="/catalog" element={<CatalogPage />} />
        <Route path="/stock" element={<StockPage />} />
        <Route path="/purchases" element={<PurchasesPage />} />
        <Route path="/purchase-orders" element={<PurchasesPage />} />
        <Route path="/customers" element={<ContactsPage key="customers" kind="customers" />} />
        <Route path="/suppliers" element={<ContactsPage key="suppliers" kind="suppliers" />} />
        <Route path="/crm" element={<CrmPage />} />
        <Route path="/finance" element={<FinancePage />} />
        <Route path="/reports" element={<ReportsPage />} />
        {/* Las alertas se integraron al Inicio («Necesita atención»); se conserva el enlace anterior. */}
        <Route path="/insights" element={<Navigate to="/dashboard" replace />} />
        <Route path="/organizations" element={<OrganizationsPage />} />
        <Route path="/users" element={<RequirePermission any={['users.read', 'users.create']} title="Usuarios"><UsersPage /></RequirePermission>} />
        <Route path="/roles" element={<RequirePermission any={['roles.read', 'roles.create']} title="Roles y permisos"><RolesPage /></RequirePermission>} />
        {/* Rutas de compatibilidad (registros anteriores), accesibles desde el menú de cuenta. */}
        <Route path="/operations" element={<CoreOperationsPage key="legacy-operations" />} />
        <Route path="/commercial" element={<CommercialPage key="legacy-commercial" />} />
      </Route>
    </Route>
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes>
);

export default App;
