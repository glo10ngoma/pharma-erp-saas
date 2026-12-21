import axios from 'axios';
import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { consumeSessionExpiredMessage } from '../../auth/authSession';
import {
  completeDesktopFreshLaunchLogin,
  isDesktopFreshLaunchSession,
  isDesktopShellSession,
} from '../../auth/desktopSession';
import { landingPathForUser } from '../../auth/landing';
import { Icon } from '../../ui/icons';

export function LoginPage() {
  const navigate = useNavigate();
  const auth = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    const expiredMessage = consumeSessionExpiredMessage();
    if (expiredMessage) {
      setInfo(expiredMessage);
    }

    if (auth.offlineAuthenticated && !auth.accessToken) {
      navigate('/pos', { replace: true });
      return;
    }

    if (auth.loading || auth.accessToken || auth.offlineAuthenticated) {
      return;
    }

    let cancelled = false;

    async function tryOfflineRestore() {
      const candidate = await auth.inspectOfflineRestore();
      if (cancelled) return;
      if (!candidate.allowed) {
        if (!navigator.onLine) {
          setInfo(candidate.reason === 'WORKSTATION_REVOKED'
            ? 'Ce poste n est plus autorise pour le mode hors ligne.'
            : candidate.reason === 'UNAUTHORIZED'
              ? 'Ce poste n est pas autorise pour le mode hors ligne.'
              : 'Connexion Internet requise pour vous connecter sur ce poste.');
        }
        return;
      }

      setRestoring(true);
      const user = await auth.restoreOfflineSession();
      if (cancelled) return;
      setRestoring(false);
      if (user) {
        navigate('/pos', { replace: true });
      }
    }

    if (!navigator.onLine && !isDesktopFreshLaunchSession()) {
      void tryOfflineRestore();
    }

    return () => {
      cancelled = true;
    };
  }, [auth, navigate]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);

    try {
      const user = await auth.login(email, password);
      const target = isDesktopShellSession()
        ? '/dashboard'
        : user.siteId
          ? landingPathForUser(user)
          : '/organization-select';
      completeDesktopFreshLaunchLogin();
      navigate(target, { replace: true });
    } catch (error) {
      if (!navigator.onLine || (axios.isAxiosError(error) && !error.response)) {
        const candidate = await auth.inspectOfflineRestore();
        if (candidate.allowed) {
          const restored = await auth.restoreOfflineSession();
          if (restored) {
            navigate('/pos', { replace: true });
            return;
          }
        }
        setError(candidate.reason === 'WORKSTATION_REVOKED'
          ? 'Ce poste n est plus autorise pour le mode hors ligne.'
          : candidate.reason === 'UNAUTHORIZED'
            ? 'Ce poste n est pas autorise pour le mode hors ligne.'
            : 'Impossible de joindre le serveur.');
      } else {
        setError('Identifiants invalides ou utilisateur inactif.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-shell">
      <aside className="login-aside">
        <div className="login-brand">
          <span aria-hidden="true" className="rail-mark"><Icon name="cross" size={20} strokeWidth={2.4} /></span>
          <strong>PharmaERP</strong>
        </div>
        <div className="login-pitch">
          <h2>Chaque lot, du fournisseur au comptoir.</h2>
          <p>Stock FEFO, caisse en dollars et en francs, assurances et créances : une seule application pour toute votre pharmacie, même quand le réseau tombe.</p>
        </div>
        <p className="login-foot">Conçu pour les pharmacies, dépôts et cliniques de RDC.</p>
      </aside>
      <div className="login-main">
        <form className="login-panel" onSubmit={handleSubmit}>
          <h1>Connexion</h1>
          <p className="muted">Accédez à l’espace de votre pharmacie.</p>
          {auth.offlineAuthenticated ? (
            <p className="muted">
              Session hors ligne restauree.
            </p>
          ) : null}
          <label>
            Adresse e-mail
            <input
              autoComplete="username"
              className="input"
              placeholder="exemple@pharmacie.cd"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              type="email"
              required
            />
          </label>
          <label>
            Mot de passe
            <input
              autoComplete="current-password"
              className="input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              required
            />
          </label>
          {info && <p className="muted">{info}</p>}
          {error && <p className="form-error">{error}</p>}
          <button className="button" disabled={loading || restoring}>
            {loading || restoring ? 'Connexion en cours…' : 'Se connecter'}
          </button>
        </form>
      </div>
    </div>
  );
}
