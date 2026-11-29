import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import { BrandLogo } from '../components/BrandLogo';
import { Alert, Icon } from '../components/ui';

export const AuthLayout = ({ children }: { children: React.ReactNode }) => (
  <main className="auth">
    <section className="auth__aside" aria-hidden="true">
      <BrandLogo />
      <div className="auth__pitch">
        <h1>Tu zapatería, en orden y a la vista.</h1>
        <p>Vende por talla y color, consulta existencias por sucursal y cierra el día con cifras claras.</p>
        <ul className="auth__features">
          <li><Icon name="pos" /> Punto de venta con tallas y existencias al instante</li>
          <li><Icon name="boxes" /> Inventario por sucursal con alertas de reposición</li>
          <li><Icon name="report" /> Reportes PDF de ventas, compras e inventario</li>
        </ul>
      </div>
      <span className="auth__foot">JAFORA ERP · Gestión comercial para calzado</span>
    </section>
    <section className="auth__panel">{children}</section>
  </main>
);

export const LoginPage = () => {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to="/dashboard" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/dashboard', { replace: true });
    } catch (e) {
      setError(
        e instanceof TypeError
          ? 'No hay conexión con el servidor. Revisa tu red e inténtalo de nuevo.'
          : e instanceof Error
            ? e.message
            : 'No fue posible iniciar sesión',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <form className="auth__form" onSubmit={submit}>
        <BrandLogo />
        <div>
          <h2>Iniciar sesión</h2>
          <p className="muted">Ingresa con el correo de tu cuenta de JAFORA.</p>
        </div>
        <label className="field">
          Correo electrónico
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="usuario@empresa.com"
            autoComplete="email"
            required
            autoFocus
          />
        </label>
        <div className="field">
          <span className="row row--between">
            <label htmlFor="login-password">Contraseña</label>
            <Link to="/forgot-password" className="small" style={{ fontWeight: 500 }}>
              ¿La olvidaste?
            </Link>
          </span>
          <span style={{ position: 'relative', display: 'block' }}>
            <input
              id="login-password"
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              minLength={8}
              required
              style={{ paddingRight: 40 }}
            />
            <button
              type="button"
              className="btn btn--ghost btn--icon btn--sm"
              style={{ position: 'absolute', right: 4, top: 6 }}
              onClick={() => setShow((s) => !s)}
              aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              aria-pressed={show}
            >
              <Icon name="eye" />
            </button>
          </span>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={submitting}>
          {submitting ? 'Ingresando…' : 'Ingresar a JAFORA'}
        </button>
        <p className="muted small">¿No tienes cuenta? Solicítala al administrador de tu empresa.</p>
      </form>
    </AuthLayout>
  );
};
