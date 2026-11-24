import { useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { navigation } from './navigation';
export const AppHeader = ({ onMenu }: { onMenu: () => void }) => {
  const { user } = useAuth();
  const location = useLocation();
  const name = user?.firstName || user?.username || 'Usuario';
  const title =
    navigation.flatMap((g) => g.items).find((i) => i.to === location.pathname)?.label ??
    'Herramientas anteriores';
  return (
    <header className="app-header">
      <button
        className="icon-button app-header__menu"
        onClick={onMenu}
        aria-label="Abrir navegación"
      >
        ☰
      </button>
      <div className="app-header__context">
        <span>Mi tienda / </span>
        <strong>{title}</strong>
      </div>
      <div className="user-chip" aria-label={'Sesión de ' + name}>
        <span className="user-chip__avatar" aria-hidden="true">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span>{name}</span>
      </div>
    </header>
  );
};
