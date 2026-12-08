import React, { useEffect, useId, useRef } from 'react';
import { ChevronRight, LogOut, Moon, Sparkles, Sun, X } from 'lucide-react';
import { useAuthStore } from '../stores/authStore';
import { getWorkspaceGroups, type ActiveTab } from './workspaceModules';

interface MobileToolsProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tab: ActiveTab) => void;
  onOpenAi: () => void;
}

export const MobileTools: React.FC<MobileToolsProps> = ({ isOpen, onClose, onNavigate, onOpenAi }) => {
  const { user, tenant, uiMode, themeMode, setThemeMode, logout, branches, activeBranchId, setActiveBranch } = useAuthStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (isOpen && !element?.open) element?.showModal();
    else if (!isOpen) element?.close();
  }, [isOpen]);

  const open = (action: () => void) => {
    onClose();
    action();
  };
  const itemClass = 'w-full flex items-center gap-3 rounded-lg px-2.5 py-2.5 text-left hover:bg-aura-dark focus:bg-aura-dark';

  return (
    <dialog ref={dialog} aria-labelledby={titleId} className="workspace-tool-dialog"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="workspace-tool-dialog__layout">
        <header className="p-4 border-b border-aura-border space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="workspace-title" id={titleId}>All tools</h2>
            <button type="button" onClick={onClose} aria-label="Close tools" className="btn-secondary min-h-11 min-w-11 justify-center">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          {branches.length > 1 && (
            <select aria-label="Business location" value={activeBranchId || ''} onChange={event => setActiveBranch(event.target.value)}
              className="input-base min-h-11">
              {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </select>
          )}
        </header>

        <div className="min-h-0 overflow-y-auto overscroll-contain p-2">
          {getWorkspaceGroups(user, uiMode, tenant?.features).map(group => (
            <section key={group.title} aria-label={group.title}>
              <h3 className="px-2.5 pt-2.5 pb-1 text-xs text-aura-muted">{group.title}</h3>
              {group.items.map(({ id, title, description, icon: Icon }) => (
                <button type="button" key={id} onClick={() => open(() => onNavigate(id))} className={itemClass}>
                  <span className="grid place-items-center w-9 h-9 rounded-lg shrink-0 bg-aura-accentLight text-aura-accent">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold">{title}</span>
                    <span className="block text-xs text-aura-muted">{description}</span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-aura-muted" aria-hidden="true" />
                </button>
              ))}
            </section>
          ))}
          {tenant?.features?.ai_features !== false && (
            <button type="button" className={itemClass} onClick={() => open(onOpenAi)}>
              <span className="grid place-items-center w-9 h-9 rounded-lg bg-aura-accentLight text-aura-accent"><Sparkles size={18} aria-hidden="true" /></span>
              <span className="text-sm font-semibold">AI assistant</span>
            </button>
          )}
        </div>

        <footer className="border-t border-aura-border flex flex-wrap items-center justify-between gap-2 p-3">
          <button type="button" className="btn-secondary min-h-11" onClick={() => setThemeMode(themeMode === 'dark' ? 'bw' : 'dark')}>
            {themeMode === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            {themeMode === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
          <button type="button" className="btn-ghost min-h-11 text-aura-rose" onClick={() => open(logout)}>
            <LogOut size={16} aria-hidden="true" /> Sign out
          </button>
        </footer>
      </div>
    </dialog>
  );
};
