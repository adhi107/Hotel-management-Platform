import React, { useState, useEffect, useRef } from 'react';
import { TopBar } from './components/TopBar';
import { Sidebar, ActiveTab } from './components/Sidebar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileTools } from './components/MobileTools';
import { useAuthStore } from './stores/authStore';

// Feature Views
import { ExecutiveDashboard } from './features/dashboard/ExecutiveDashboard';
import { OwnerLiveOpsView } from './features/dashboard/OwnerLiveOpsView';
import { QuickSaleView } from './features/pos/QuickSaleView';
import { PosView } from './features/pos/PosView';
import { KdsView } from './features/kitchen/KdsView';
import { FloorPlanView } from './features/tables/FloorPlanView';
import { OrderListView } from './features/orders/OrderListView';
import { MenuManagementView } from './features/menu/MenuManagementView';
import { InventoryView } from './features/inventory/InventoryView';
import { RecipeCostingView } from './features/recipes/RecipeCostingView';
import { CrmKhataView } from './features/crm/CrmKhataView';
import { DayCloseView } from './features/dayclose/DayCloseView';
import { ReportsView } from './features/reports/ReportsView';
import { BusinessSettingsView } from './features/settings/BusinessSettingsView';
import { SuperAdminView } from './features/superadmin/SuperAdminView';
import { CustomerOrderingView } from './features/customer/CustomerOrderingView';
import { SetupWizard } from './features/onboarding/SetupWizard';
import { LoginPage } from './features/auth/LoginPage';
import { GuestBookingPage } from './features/customer/GuestBookingPage';

// Components & Utilities
import { SplashScreen } from './components/SplashScreen';
import { OfflineBanner } from './components/OfflineBanner';

// Modals
import { AiAssistantModal } from './features/ai/AiAssistantModal';
import { AlertCenterModal } from './features/alerts/AlertCenterModal';
import { getWorkspaceGroups, getWorkspaceRole } from './components/workspaceModules';

export const App: React.FC = () => {
  const loadSession = useAuthStore((state) => state.loadSession);
  const [sessionReady, setSessionReady] = useState(false);
  const sessionRequest = useRef<Promise<void>>();

  useEffect(() => {
    const startedAt = performance.now();
    let active = true;
    let timer: number | undefined;

    sessionRequest.current ??= loadSession();
    void sessionRequest.current.finally(() => {
      if (!active) return;
      const remaining = Math.max(0, 800 - (performance.now() - startedAt));
      timer = window.setTimeout(() => setSessionReady(true), remaining);
    });

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadSession]);

  useEffect(() => {
    const syncSession = (event: StorageEvent) => {
      if ((event.key === 'aura_tenant_id' && event.oldValue !== event.newValue)
        || (event.key === 'aura_refresh_token' && !event.newValue)) {
        window.location.reload();
      }
    };
    window.addEventListener('storage', syncSession);
    return () => window.removeEventListener('storage', syncSession);
  }, []);

  return (
    <>
      {sessionReady && (
        <>
          <OfflineBanner />
          <Workspace />
        </>
      )}
      <SplashScreen isLoading={!sessionReady} />
    </>
  );
};

const Workspace: React.FC = () => {
  const { user, tenant, uiMode, activeBranchId } = useAuthStore();
  
  // Active Tab state
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [bookingOpen, setBookingOpen] = useState(false);
  
  // Modal states
  const [isMobileToolsOpen, setIsMobileToolsOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isAlertsModalOpen, setIsAlertsModalOpen] = useState(false);
  const role = getWorkspaceRole(user);
  const saleTools = getWorkspaceGroups(user, uiMode, tenant?.features).flatMap(group => group.items);
  const saleTool = saleTools.some(item => item.id === 'pos') ? 'pos'
    : saleTools.some(item => item.id === 'quick-sale') ? 'quick-sale' : null;

  useEffect(() => {
    setActiveTab(role === 'cashier' ? 'quick-sale' : role === 'chef' ? 'kds' : 'dashboard');
  }, [role, user?.id]);


  const isSuperAdmin = user?.role === 'super_admin';


  // 1. If not authenticated, render the Enterprise Login Gateway
  if (!user) {
    return (
      <div className="h-full max-h-[100dvh] overflow-y-auto bg-aura-bg">
        {bookingOpen
          ? <GuestBookingPage onBack={() => setBookingOpen(false)} />
          : <LoginPage onBookOrder={() => setBookingOpen(true)} />}
      </div>
    );
  }

  // 2. Super Admin Dedicated Pure Console (NO restaurant sidebar, NO tenant restaurant nav)
  if (isSuperAdmin) {
    return (
      <div className="workspace-shell w-full overflow-hidden bg-aura-bg text-aura-text flex flex-col font-sans">

        {/* Dedicated Super Admin Top Header */}
        <header className="workspace-topbar bg-aura-card border-b border-aura-border px-2 sm:px-6 flex items-center justify-between shrink-0 z-30">
          <div className="flex items-center gap-3">
            <span className="brand-mark" aria-hidden="true">H</span>
            <div>
              <div className="flex items-start sm:items-center sm:gap-2 flex-col sm:flex-row">
                <span className="font-semibold text-xs sm:text-sm tracking-tight text-aura-text">Hotel Management</span>
                <span className="sm:px-2 sm:py-0.5 rounded-full sm:bg-aura-accentLight text-aura-accent text-[10px] font-bold uppercase tracking-wider">
                  Super Admin
                </span>
              </div>
            </div>
          </div>

        </header>

        {/* Super Admin Full-Screen Workspace */}
        <main className="min-h-0 flex-1 overflow-y-auto bg-aura-bg">
          <SuperAdminView />
        </main>
      </div>
    );
  }

  // 3. Restaurant Tenant (Owner, Cashier, Chef, Manager): Full Cockpit with Sidebar & Workspace
  return (
    <div className="workspace-shell w-full overflow-hidden bg-aura-bg text-aura-text flex flex-col font-sans">

      {/* TopBar */}
      <TopBar onOpenAlerts={() => setIsAlertsModalOpen(true)} />

      {/* Main Container Layout */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Fixed Enterprise Sidebar */}
        <Sidebar activeTab={activeTab} onTabChange={setActiveTab} onOpenAi={() => setIsAiModalOpen(true)} />

        {/* Independently Scrollable Workspace */}
        <main key={JSON.stringify([user.id, user.tenant_id, activeBranchId, activeTab])} className="flex-1 min-w-0 h-full overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom,0px))] lg:pb-6 bg-aura-bg">
          {activeTab === 'dashboard' && (
            <ExecutiveDashboard 
              onNavigate={setActiveTab}
              onNavigateToQuickSale={saleTool ? () => setActiveTab(saleTool) : undefined}
            />
          )}
          {activeTab === 'live-ops' && <OwnerLiveOpsView onNavigate={setActiveTab} />}
          {activeTab === 'quick-sale' && <QuickSaleView />}
          {activeTab === 'pos' && <PosView />}
          {activeTab === 'kds' && <KdsView />}
          {activeTab === 'tables' && <FloorPlanView />}
          {activeTab === 'orders' && <OrderListView />}
          {activeTab === 'menu' && <MenuManagementView />}
          {activeTab === 'inventory' && <InventoryView onNavigate={setActiveTab} />}
          {activeTab === 'recipes' && <RecipeCostingView onNavigate={setActiveTab} />}
          {activeTab === 'crm-khata' && <CrmKhataView onNavigate={setActiveTab} />}
          {activeTab === 'day-close' && <DayCloseView onNavigate={setActiveTab} />}
          {activeTab === 'reports' && <ReportsView onNavigate={setActiveTab} />}
          {activeTab === 'settings' && <BusinessSettingsView />}
          {activeTab === 'superadmin' && <SuperAdminView />}
          {activeTab === 'customer-ordering' && <CustomerOrderingView />}
          {activeTab === 'setup-wizard' && <SetupWizard onComplete={() => setActiveTab('dashboard')} />}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenMore={() => setIsMobileToolsOpen(true)}
      />

      {/* Modals */}
      <MobileTools
        isOpen={isMobileToolsOpen}
        onClose={() => setIsMobileToolsOpen(false)}
        onNavigate={setActiveTab}
        onOpenAi={() => { setIsMobileToolsOpen(false); setIsAiModalOpen(true); }}
      />

      <AiAssistantModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
      />

      <AlertCenterModal
        isOpen={isAlertsModalOpen}
        onClose={() => setIsAlertsModalOpen(false)}
      />

    </div>
  );
};
