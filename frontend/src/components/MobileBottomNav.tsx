import React from 'react';
import { Grid2X2 } from 'lucide-react';
import { useAuthStore } from '../stores/authStore';
import { getWorkspaceGroups, getWorkspaceRole, type ActiveTab, type WorkspaceModuleId } from './workspaceModules';

interface MobileBottomNavProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onOpenMore: () => void;
}

const shortcuts: Record<ReturnType<typeof getWorkspaceRole>, WorkspaceModuleId[]> = {
  general: ['dashboard', 'quick-sale', 'kds', 'live-ops', 'orders'],
  cashier: ['quick-sale', 'pos', 'orders', 'crm-khata'],
  chef: ['kds', 'tables', 'orders', 'menu'],
};

const itemClass = 'flex flex-col items-center justify-start gap-1 flex-1 min-w-0 min-h-12 py-1 px-0.5 rounded-xl text-[10px] leading-none text-center';

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ activeTab, onTabChange, onOpenMore }) => {
  const { user, uiMode, tenant } = useAuthStore();
  const available = getWorkspaceGroups(user, uiMode, tenant?.features).flatMap(group => group.items);
  const items = shortcuts[getWorkspaceRole(user)].flatMap(id => available.filter(module => module.id === id));

  return (
    <nav aria-label="Workspace navigation" className="lg:hidden fixed bottom-0 inset-x-0 bg-aura-card border-t border-aura-border flex items-stretch z-40 px-1 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom,0px))] shadow-card-elevated select-none">
      {items.map(({ id, shortTitle, icon: Icon }) => (
        <button key={id} type="button" onClick={() => onTabChange(id)}
          aria-current={activeTab === id ? 'page' : undefined}
          className={`${itemClass} ${activeTab === id ? 'text-aura-blue font-bold' : 'text-aura-secondary font-semibold'}`}>
          <span className={`p-1 rounded-lg ${activeTab === id ? 'bg-aura-primaryLight' : ''}`}>
            <Icon size={18} aria-hidden="true" />
          </span>
          <span className="break-words">{shortTitle}</span>
        </button>
      ))}
      <button type="button" onClick={onOpenMore} aria-haspopup="dialog"
        className={`${itemClass} text-aura-secondary font-semibold`}>
        <span className="p-1"><Grid2X2 size={18} aria-hidden="true" /></span>
        <span>All tools</span>
      </button>
    </nav>
  );
};
