import React, { useState } from 'react';
import { ArrowRight, ShoppingBag, CircleAlert, Eye, EyeOff, LoaderCircle, LockKeyhole, UserRound } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import hospitalityPhoto from './hospitality-login.webp';
import './login-page.css';

export const LoginPage: React.FC<{ onBookOrder: () => void }> = ({ onBookOrder }) => {
  const { login, isLoading, error } = useAuthStore();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isLoading || !identifier.trim()) return;

    await login(identifier, password);
  };

  return (
    <main className="login-page">
      <aside className="login-hero" aria-label="Hotel Management">
        <img className="login-hero__photo" src={hospitalityPhoto} alt="" fetchPriority="high" />

        <div className="login-brand" aria-hidden="true">
          <span className="brand-mark login-brand__mark">H</span>
          <span>Hotel Management</span>
        </div>

        <p className="login-hero__caption">
          Hospitality
          <em>operations.</em>
        </p>
      </aside>

      <section className="login-panel" aria-labelledby="login-title">
        <div className="login-panel__content">
          <header className="login-heading">
            <h1 id="login-title">Welcome back</h1>
            <p>Sign in to your workspace.</p>
          </header>

          <form className="login-form" onSubmit={handleSubmit} aria-busy={isLoading}>
            {error && (
              <div className="login-error" role="alert">
                <CircleAlert size={18} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="login-field">
              <label htmlFor="login-identifier">Username or email</label>
              <div className="login-input">
                <UserRound className="login-input__icon" size={18} aria-hidden="true" />
                <input
                  id="login-identifier"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  pattern={'.*\\S.*'}
                  value={identifier}
                  onChange={(event) => setIdentifier(event.target.value)}
                  placeholder="Enter username or email"
                />
              </div>
            </div>

            <div className="login-field">
              <label htmlFor="login-password">Password</label>
              <div className="login-input">
                <LockKeyhole className="login-input__icon" size={18} aria-hidden="true" />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                />
                <button
                  className="login-input__toggle"
                  type="button"
                  aria-controls="login-password"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <button className="login-submit" type="submit" disabled={isLoading}>
              {isLoading ? 'Signing in…' : 'Sign in'}
              {isLoading
                ? <LoaderCircle className="login-submit__spinner" size={18} aria-hidden="true" />
                : <ArrowRight className="login-submit__arrow" size={18} aria-hidden="true" />}
            </button>
          </form>

          <div className="login-booking">
            <button type="button" className="btn-secondary login-booking__button" onClick={onBookOrder}>
              <ShoppingBag size={17} aria-hidden="true" /> Book my order
            </button>
          </div>
          <p className="login-help">
            <strong>Need help signing in?</strong> Contact your workspace administrator.
          </p>
        </div>
      </section>
    </main>
  );
};
