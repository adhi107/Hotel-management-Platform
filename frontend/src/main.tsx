import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { ToastProvider } from './context/ToastContext';
import { useAuthStore } from './stores/authStore';
import './theme/tokens.css';
import './index.css';

document.documentElement.classList.toggle('dark', useAuthStore.getState().themeMode === 'dark');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </React.StrictMode>
);
