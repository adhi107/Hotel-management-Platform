import React from 'react';
import { LogOut, Moon, Sparkles, Sun } from 'lucide-react';
import { useAuthStore } from '../stores/authStore';
import { getWorkspaceGroups, type ActiveTab } from './workspaceModules';

export type { ActiveTab } from './workspaceModules';

interface SidebarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onOpenAi: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, onTabChange, onOpenAi }) => {
  const { tenant, uiMode, user, branches, activeBranchId, setActiveBranch, themeMode, setThemeMode, logout } = useAuthStore();
  const groups = getWorkspaceGroups(user, uiMode, tenant?.features);

  return (
    <aside className="workspace-sidebar w-60 border-r border-aura-border hidden lg:flex flex-col shrink-0 min-h-0">
      {branches.length > 1 && (
        <div className="border-b border-aura-border px-3 py-3">
          <select aria-label="Business location" value={activeBranchId || ''} onChange={event => setActiveBranch(event.target.value)}
            className="w-full rounded-lg bg-aura-dark border border-aura-border text-xs text-aura-text px-2 py-2">
            {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </div>
      )}
      <nav aria-label="Workspace tools" className="p-3 space-y-4 min-h-0 flex-1 overflow-y-auto">
        {groups.map(group => (
          <div key={group.title}>
            <h2 className="px-2 pb-1 text-[11px] font-semibold tracking-wide uppercase text-aura-muted">{group.title}</h2>
            <ul className="space-y-0.5">
              {group.items.map(({ id, title, icon: Icon }) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => onTabChange(id)}
                    aria-current={activeTab === id ? 'page' : undefined}
                    className="min-h-9 w-full flex items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-1.5 text-left text-xs text-aura-secondary hover:bg-aura-dark"
                  >
                    <Icon size={17} className="shrink-0 text-aura-muted" aria-hidden="true" />
                    <span>{title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <footer className="p-2 border-t border-aura-border grid gap-0.5">
        {tenant?.features?.ai_features !== false && (
          <button type="button" onClick={onOpenAi} className="min-h-9 flex items-center gap-2 px-2.5 rounded-lg text-xs text-aura-secondary hover:bg-aura-dark">
            <Sparkles size={17} aria-hidden="true" /> AI assistant
          </button>
        )}
        <button type="button" onClick={() => setThemeMode(themeMode === 'dark' ? 'bw' : 'dark')}
          className="min-h-9 flex items-center gap-2 px-2.5 rounded-lg text-xs text-aura-secondary hover:bg-aura-dark">
          {themeMode === 'dark' ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
          {themeMode === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
        <button type="button" onClick={logout} className="min-h-9 flex items-center gap-2 px-2.5 rounded-lg text-xs text-aura-secondary hover:bg-aura-dark">
          <LogOut size={17} aria-hidden="true" /> Sign out
        </button>
      </footer>
    </aside>
  );
};
