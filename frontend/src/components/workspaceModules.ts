import {
  LayoutDashboard, Activity, Zap, ShoppingCart, ChefHat, LayoutGrid, ClipboardList,
  UtensilsCrossed, Package, Layers, BookOpen, Receipt, BarChart3, QrCode, Sliders, Wand2,
  type LucideIcon,
} from 'lucide-react';
import type { FeatureFlags, UiMode, User } from '../types';

const modules = {
  dashboard: { title: 'Home', description: 'See today’s sales and orders.', icon: LayoutDashboard },
  'live-ops': { title: 'Live overview', description: 'See live sales and kitchen delays.', icon: Activity, shortTitle: 'Live' },
  'quick-sale': { title: 'Quick sale', description: 'Take a counter payment.', icon: Zap },
  pos: { title: 'Table orders', description: 'Start an order for a table.', icon: ShoppingCart },
  kds: { title: 'Kitchen orders', description: 'See what to cook next.', icon: ChefHat, shortTitle: 'Kitchen' },
  tables: { title: 'Tables', description: 'Check which tables are free.', icon: LayoutGrid },
  orders: { title: 'Order history', description: 'Find orders and receipts.', icon: ClipboardList, shortTitle: 'Orders' },
  menu: { title: 'Menu', description: 'Edit dishes and prices.', icon: UtensilsCrossed },
  inventory: { title: 'Inventory', description: 'Check and adjust stock.', icon: Package },
  recipes: { title: 'Recipes & costs', description: 'See recipes and dish costs.', icon: Layers },
  'crm-khata': { title: 'Customers & credit', description: 'Track customer balances.', icon: BookOpen, shortTitle: 'Customers' },
  'day-close': { title: 'Close the day', description: 'Count cash and check payments.', icon: Receipt },
  reports: { title: 'Sales reports', description: 'Compare sales and profit.', icon: BarChart3 },
  'customer-ordering': { title: 'Guest ordering', description: 'Open the guest menu.', icon: QrCode },
  settings: { title: 'Settings', description: 'Change receipts, tax, and tools.', icon: Sliders },
  'setup-wizard': { title: 'Business setup', description: 'Choose tools for your business.', icon: Wand2 },
} satisfies Record<string, { title: string; description: string; icon: LucideIcon; shortTitle?: string }>;

export type WorkspaceModuleId = keyof typeof modules;
export type ActiveTab = WorkspaceModuleId | 'superadmin';

export interface WorkspaceModule {
  id: WorkspaceModuleId;
  title: string;
  shortTitle: string;
  description: string;
  icon: LucideIcon;
}

export function getWorkspaceModule(id: WorkspaceModuleId): WorkspaceModule {
  const module = modules[id];
  return { id, ...module, shortTitle: 'shortTitle' in module ? module.shortTitle : module.title };
}

export function getWorkspaceRole(user: Pick<User, 'role' | 'email'> | null) {
  if (user?.role === 'cashier' || user?.email === 'cashier@aura.io') return 'cashier';
  if (user?.role === 'chef' || user?.role === 'kitchen' || user?.email === 'chef@aura.io') return 'chef';
  return 'general';
}

export const workspaceModeLabels: Record<UiMode, string> = {
  simple: 'Counter basics',
  standard: 'Table service',
  advanced: 'Full workspace',
};

type ModuleGroup = { title: string; items: WorkspaceModule[] };
const group = (title: string, ids: WorkspaceModuleId[]): ModuleGroup => ({ title, items: ids.map(getWorkspaceModule) });

export function getWorkspaceGroups(user: User | null, uiMode: UiMode, features?: FeatureFlags): ModuleGroup[] {
  const role = getWorkspaceRole(user);
  if (role === 'cashier') {
    return [
      group('Sales', ['quick-sale', 'pos', 'orders']),
      group('Customers & payments', ['crm-khata', 'day-close']),
      group('Menu & settings', ['menu', 'settings']),
    ];
  }
  if (role === 'chef') {
    return [
      group('Kitchen', ['kds', 'tables', 'orders']),
      group('Menu & stock', ['menu', 'inventory', 'recipes']),
      group('Customers & payments', ['crm-khata', 'day-close']),
      group('Settings', ['settings']),
    ];
  }

  const enabled = (id: WorkspaceModuleId, show: boolean) => show ? [id] : [];
  return [
    group('Daily work', [
      'dashboard', 'live-ops',
      ...enabled('quick-sale', uiMode === 'simple' || features?.quick_sale !== false),
      ...enabled('pos', uiMode !== 'simple' && features?.pos !== false),
      ...enabled('kds', uiMode !== 'simple' && features?.kitchen_display !== false),
      ...enabled('tables', uiMode === 'advanced' || (uiMode === 'standard' && features?.tables !== false)),
      'orders',
    ]),
    group('Menu & stock', [
      'menu',
      ...enabled('inventory', features?.simple_inventory !== false || features?.advanced_inventory !== false),
      ...enabled('recipes', uiMode === 'advanced' || features?.recipes !== false),
    ]),
    group('Customers & payments', [
      ...enabled('crm-khata', features?.crm !== false || features?.khata_credit !== false),
      ...enabled('day-close', features?.day_close !== false),
      ...enabled('reports', uiMode !== 'simple' && features?.advanced_analytics !== false),
      ...enabled('customer-ordering', features?.qr_ordering !== false || features?.online_ordering !== false),
    ]),
    group('Settings', ['settings', 'setup-wizard']),
  ].filter(section => section.items.length > 0);
}
