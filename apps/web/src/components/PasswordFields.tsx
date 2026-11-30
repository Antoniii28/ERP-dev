import { useState } from 'react';
import { Icon } from './ui/Icon';

/** Mensaje único para que la validación y las pruebas usen el mismo texto. */
export const PASSWORDS_DONT_MATCH = 'Las contraseñas no coinciden';
/** Devuelve el error de confirmación o '' si es válido (la confirmación nunca se envía a la API). */
export const passwordConfirmError = (password: string, confirm: string) => (password && password !== confirm ? PASSWORDS_DONT_MATCH : '');

const Secret = ({ id, label, value, onChange, required, describedBy, invalid }: { id: string; label: string; value: string; onChange: (v: string) => void; required: boolean; describedBy?: string; invalid?: boolean }) => {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>
        <span>
          {label}
          {required && <span className="field__req" aria-hidden="true" />}
        </span>
      </label>
      <span style={{ position: 'relative', display: 'block' }}>
        <input
          id={id}
          type={show ? 'text' : 'password'}
          required={required}
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          style={{ paddingRight: 40 }}
        />
        <button
          type="button"
          className="btn btn--ghost btn--icon btn--sm"
          style={{ position: 'absolute', right: 4, top: 6 }}
          onClick={() => setShow((s) => !s)}
          aria-label={(show ? 'Ocultar ' : 'Mostrar ') + label.toLocaleLowerCase()}
          aria-pressed={show}
        >
          <Icon name="eye" />
        </button>
      </span>
    </div>
  );
};

/**
 * Contraseña + Confirmar contraseña. La confirmación solo existe en el navegador: el formulario
 * debe enviar únicamente `password`. Si `required` es falso (edición), la confirmación se pide
 * solo cuando se escribe una contraseña nueva.
 */
export const PasswordFields = ({
  idPrefix,
  label,
  hint,
  required,
  password,
  confirm,
  onPassword,
  onConfirm,
  stacked = false,
}: {
  /** En tarjetas estrechas (p. ej. restablecer contraseña) los campos van uno debajo del otro. */
  stacked?: boolean;
  idPrefix: string;
  label: string;
  hint: string;
  required: boolean;
  password: string;
  confirm: string;
  onPassword: (v: string) => void;
  onConfirm: (v: string) => void;
}) => {
  const mismatch = Boolean(confirm) && passwordConfirmError(password, confirm) !== '';
  const needsConfirm = required || password.length > 0;
  return (
    <div className={stacked ? 'stack' : 'form-grid form-grid--2'}>
      <div className="stack" style={{ gap: 4 }}>
        <Secret id={idPrefix + '-password'} label={label} value={password} onChange={onPassword} required={required} describedBy={idPrefix + '-password-hint'} />
        <span className="field__hint" id={idPrefix + '-password-hint'}>
          {hint}
        </span>
      </div>
      {needsConfirm && (
        <div className="stack" style={{ gap: 4 }}>
          <Secret id={idPrefix + '-confirm'} label="Confirmar contraseña" value={confirm} onChange={onConfirm} required describedBy={idPrefix + '-confirm-hint'} invalid={mismatch} />
          <span className="field__hint" id={idPrefix + '-confirm-hint'} role={mismatch ? 'alert' : undefined} style={mismatch ? { color: 'var(--danger)' } : undefined}>
            {mismatch ? PASSWORDS_DONT_MATCH : 'Escríbela de nuevo para evitar errores.'}
          </span>
        </div>
      )}
    </div>
  );
};
