import React from 'react';
import { LogOut, Moon, Sun } from 'lucide-react';
import { useAuthStore } from '../stores/authStore';
import { 
  Building2, 
  CreditCard, 
  TrendingUp, 
  Activity, 
  FileText, 
  Sliders, 
  Server,
  Megaphone,
  ShieldCheck
} from 'lucide-react';

export type SuperAdminTab = 
  | 'businesses' 
  | 'analytics' 
  | 'permissions' 
  | 'subscriptions' 
  | 'broadcast'
  | 'system-health' 
  | 'audit-logs';

interface SuperAdminSidebarProps {
  activeTab: SuperAdminTab;
  onTabChange: (tab: SuperAdminTab) => void;
  tenantsCount: number;
}

export const SuperAdminSidebar: React.FC<SuperAdminSidebarProps> = ({
  activeTab,
  onTabChange,
  tenantsCount
}) => {
  const { themeMode, setThemeMode, logout } = useAuthStore();
  const navItems: Array<{
    id: SuperAdminTab;
    label: string;
    icon: React.ElementType;
    badge?: string | number;
    description: string;
  }> = [
    {
      id: 'businesses',
      label: 'Businesses',
      icon: Building2,
      badge: tenantsCount,
      description: 'View or add businesses'
    },
    {
      id: 'permissions',
      label: 'Business tools',
      icon: Sliders,
      description: 'Choose which tools each business can use'
    },
    {
      id: 'broadcast',
      label: 'Announcements',
      icon: Megaphone,
      badge: 'Live',
      description: 'Send updates to businesses'
    },
    {
      id: 'subscriptions',
      label: 'Plans & Pricing',
      icon: CreditCard,
      description: 'Starter, Pro, Enterprise'
    },
    {
      id: 'analytics',
      label: 'Platform revenue',
      icon: TrendingUp,
      description: 'See subscription and sales totals'
    },
    {
      id: 'system-health',
      label: 'System health',
      icon: Activity,
      badge: '99.99%',
      description: 'Check services and maintenance'
    },
    {
      id: 'audit-logs',
      label: 'Activity log',
      icon: FileText,
      description: 'Review changes made by administrators'
    }
  ];

  return (
    <aside className="workspace-sidebar w-full lg:w-60 lg:h-full border-b lg:border-b-0 lg:border-r border-aura-border flex flex-col shrink-0 select-none font-sans z-20">
      
      {/* Platform Title Banner */}
      <div className="hidden lg:block p-4 border-b border-aura-border">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-[11px] font-bold text-aura-muted uppercase tracking-wider">
            Super Admin
          </span>
        </div>
        <div className="text-sm font-extrabold text-aura-text mt-0.5">
          Business administration
        </div>
      </div>

      {/* Navigation List */}
      <nav aria-label="Platform navigation" className="flex lg:block gap-1 flex-1 p-2 lg:p-3 lg:space-y-1 overflow-x-auto lg:overflow-y-auto">
        <div className="hidden lg:block px-2 py-1 text-[10px] font-bold text-aura-muted uppercase tracking-wider">
          Navigation
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`shrink-0 lg:w-full flex items-center justify-between p-2.5 rounded-lg border border-transparent text-left transition-all cursor-pointer group ${
                isActive
                  ? 'font-bold'
                  : 'text-aura-text hover:bg-aura-dark/60 font-semibold'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? '' : 'text-aura-muted group-hover:text-aura-text'}`} />
                <div className="truncate">
                  <div className="text-xs truncate">{item.label}</div>
                  <div className="hidden lg:block text-[10px] font-normal truncate text-aura-muted">
                    {item.description}
                  </div>
                </div>
              </div>

              {item.badge !== undefined && (
                <span className={`hidden lg:inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  isActive
                    ? 'bg-white/15 text-white'
                    : 'bg-aura-dark text-aura-text'
                }`}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Super Admin Status Footer */}
      <div className="hidden lg:block p-3.5 border-t border-aura-border bg-aura-dark/30">
        <div className="p-2.5 rounded-xl bg-aura-card border border-aura-border space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-aura-muted">
            <span>Server Health</span>
            <span className="text-emerald-300 font-bold">Online</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-aura-muted font-mono">
            <Server className="w-3 h-3 text-aura-muted" />
            <span>SaaS Cluster v2.4</span>
          </div>
        </div>
      </div>

      <footer className="px-2 py-1.5 lg:p-3 flex lg:grid gap-1.5 border-t border-aura-border">
        <button type="button" onClick={() => setThemeMode(themeMode === 'dark' ? 'bw' : 'dark')}
          className="min-h-9 px-2 flex items-center gap-2 rounded-lg text-xs text-aura-secondary hover:bg-aura-dark">
          {themeMode === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          {themeMode === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
        <button type="button" onClick={logout}
          className="min-h-9 px-2 flex items-center gap-2 rounded-lg text-xs text-aura-secondary hover:bg-aura-dark">
          <LogOut size={16} aria-hidden="true" /> Sign out
        </button>
      </footer>
    </aside>
  );
};
