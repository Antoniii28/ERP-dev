import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';

import { BrandLogo } from '../components/BrandLogo';
import { Alert } from '../components/ui';
import { AuthLayout } from './LoginPage';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api/v1';

export const ForgotPasswordPage = () => {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setMessage(''); setSubmitting(true);
    try {
      const response = await fetch(`${API}/auth/forgot-password`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const body = await response.json().catch(() => ({ message: 'Respuesta inválida del servidor' }));
      if (!response.ok) throw new Error(body.message ?? 'No fue posible procesar la solicitud');
      setMessage(body.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible procesar la solicitud');
    } finally { setSubmitting(false); }
  };

  return (
    <AuthLayout>
      <form className="auth__form" onSubmit={submit}>
        <BrandLogo />
        <div>
          <h2>Recuperar acceso</h2>
          <p className="muted">Escribe el correo de tu cuenta. Si existe, recibirás un enlace temporal.</p>
        </div>
        <label className="field">
          Correo electrónico
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="usuario@empresa.com" autoComplete="email" required autoFocus />
        </label>
        {message && <Alert tone="success">{message}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={submitting}>
          {submitting ? 'Enviando…' : 'Enviar enlace de recuperación'}
        </button>
        <Link to="/login" className="small">← Volver a iniciar sesión</Link>
      </form>
    </AuthLayout>
  );
};