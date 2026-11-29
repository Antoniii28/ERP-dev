import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { BrandLogo } from '../components/BrandLogo';
import { Alert } from '../components/ui';
import { AuthLayout } from './LoginPage';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api/v1';

export const ResetPasswordPage = () => {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setMessage('');
    if (!token) { setError('El enlace de recuperación no contiene un token válido.'); return; }
    if (password !== confirm) { setError('Las contraseñas no coinciden.'); return; }
    setSubmitting(true);
    try {
      const response = await fetch(`${API}/auth/reset-password`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const body = await response.json().catch(() => ({ message: 'Respuesta inválida del servidor' }));
      if (!response.ok) throw new Error(body.message ?? 'No fue posible actualizar la contraseña');
      setMessage(body.message);
      setPassword(''); setConfirm('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible actualizar la contraseña');
    } finally { setSubmitting(false); }
  };

  return (
    <AuthLayout>
      <form className="auth__form" onSubmit={submit}>
        <BrandLogo />
        <div>
          <h2>Nueva contraseña</h2>
          <p className="muted">Debe tener al menos 8 caracteres.</p>
        </div>
        {!token && <Alert tone="warning">El enlace no es válido o está incompleto. Solicita uno nuevo.</Alert>}
        <label className="field">
          Nueva contraseña
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} maxLength={128} required />
        </label>
        <label className="field">
          Confirmar contraseña
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" minLength={8} maxLength={128} required />
        </label>
        {message && <Alert tone="success">{message} <Link to="/login">Iniciar sesión</Link></Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={submitting || !token}>
          {submitting ? 'Actualizando…' : 'Actualizar contraseña'}
        </button>
        <Link to="/login" className="small">← Volver a iniciar sesión</Link>
      </form>
    </AuthLayout>
  );
};