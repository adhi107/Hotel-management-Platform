import React, { useEffect, useState } from 'react';
import { getCurrencySymbol } from '../../utils/currency';
import { 
  TrendingUp, 
  ShoppingBag, 
  IndianRupee,
  Activity, 

  Zap,
  ArrowUpRight,
  ChevronRight,
  BarChart3,
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { StatCard } from '../../components/StatCard';
import { GuestOrderOverview } from '../orders/GuestOrderOverview';
import { getWorkspaceGroups, type ActiveTab } from '../../components/workspaceModules';
import api from '../../services/api';
import { useAuthStore } from '../../stores/authStore';

interface ExecutiveDashboardProps {
  onNavigateToQuickSale?: () => void;
  onNavigate?: (tab: ActiveTab) => void;
}

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({ 
  onNavigateToQuickSale,
  onNavigate 
}) => {
  const { tenant, uiMode, user } = useAuthStore();
  const shortcutIds = ['quick-sale', 'pos', 'kds', 'tables', 'orders', 'inventory', 'recipes', 'crm-khata'];
  const shortcuts = getWorkspaceGroups(user, uiMode, tenant?.features).flatMap(group => group.items)
    .filter(module => shortcutIds.includes(module.id));
  const [metrics, setMetrics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    const fetchMetrics = async () => {
      try {
        const res = await api.get('/reports/dashboard-metrics', { signal: controller.signal });
        if (!controller.signal.aborted) setMetrics(res.data.data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    fetchMetrics();
    return () => controller.abort();
  }, [attempt]);

  const currency = getCurrencySymbol(tenant?.config?.currency_symbol);

  const handleNav = (tab: ActiveTab) => {
    if (onNavigate) {
      onNavigate(tab);
    }
  };

  if (loading) {
    return (
      <div className="p-6 space-y-6 animate-pulse">
        <div className="h-8 w-64 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 bg-zinc-200 dark:bg-zinc-800 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (failed) {
    return (
      <div className="p-6 text-sm">
        <p role="alert">Could not load the dashboard for {tenant?.name || 'this restaurant'}.</p>
        <button type="button" className="mt-2 font-semibold text-aura-accent underline"
          onClick={() => setAttempt((value) => value + 1)}>Try again</button>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header & Fast Actions */}
      <div className="workspace-banner workspace-banner--compact flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="workspace-title">
              {tenant?.name || 'Hotel Management'}
            </h1>
          </div>
          <p className="workspace-banner__description text-xs sm:text-sm mt-1">
            Sales, orders, and kitchen activity.
          </p>
        </div>

        {onNavigateToQuickSale && (
        <div className="flex items-center gap-2">
          <button
            onClick={onNavigateToQuickSale}
            className="btn-primary workspace-banner__action min-h-11 whitespace-nowrap"
          >
            <Zap className="w-4 h-4 fill-current" />
            <span>New sale</span>
          </button>
        </div>
        )}
      </div>

      {user?.role === 'organization_owner' && <GuestOrderOverview currency={currency} />}

      {/* Clickable KPI Stat Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Today's Revenue"
          value={`${currency}${metrics?.total_revenue?.toLocaleString() || '0'}`}
          subtitle={`Across ${metrics?.total_orders || 0} completed orders`}
          icon={TrendingUp}
          colorVariant="blue"
          onClick={() => handleNav('orders')}
        />
        <StatCard
          title="Average Order Value"
          value={`${currency}${metrics?.average_order_value || '0'}`}
          subtitle="Spend per ticket"
          icon={ShoppingBag}
          colorVariant="emerald"
          onClick={() => handleNav('reports')}
        />
        <StatCard
          title="Estimated Net Profit"
          value={`${currency}${metrics?.net_profit_estimate?.toLocaleString() || '0'}`}
          subtitle={`Expenses: ${currency}${metrics?.total_expenses || 0}`}
          icon={IndianRupee}
          colorVariant="violet"
          onClick={() => handleNav('day-close')}
        />
        <StatCard
          title="Active Orders"
          value={String(metrics?.active_orders ?? 0)}
          subtitle="Open orders placed today"
          icon={Activity}
          colorVariant="amber"
          onClick={() => handleNav('kds')}
        />
      </div>

      {/* Core Operation Modules Navigation Cards */}
      <div className="space-y-2.5">
        <h2 className="text-base font-semibold text-aura-text">Common tasks</h2>

        {/* Live Ops Featured Banner */}
        <button
          onClick={() => handleNav('live-ops')}
          className="w-full p-4 rounded-2xl border border-aura-border bg-aura-primaryLight text-aura-text text-left flex items-center justify-between gap-2 group transition-colors hover:border-aura-borderStrong active:scale-[0.99] cursor-pointer"
        >
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-aura-card flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5 text-aura-blue" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-0.5">
                <h4 className="font-semibold text-base text-aura-text">Live overview</h4>
              </div>
              <p className="text-aura-secondary text-xs">Revenue, active orders, and kitchen status</p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-aura-blue group-hover:translate-x-1 transition-transform shrink-0" />
        </button>

        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
          {shortcuts.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.id}
                onClick={() => handleNav(mod.id)}
                className="glass-card p-3 rounded-xl border border-aura-border hover:border-zinc-400 dark:hover:border-zinc-600 hover:shadow-md transition-all text-left flex flex-col justify-between group cursor-pointer active:scale-95"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className={"p-2 rounded-lg bg-aura-accentLight text-aura-accent"}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-aura-muted opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-aura-text group-hover:text-aura-accent transition-colors">{mod.title}</h4>
                  <p className="text-xs text-aura-muted mt-0.5">{mod.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>


      {/* Revenue Velocity Chart & Tender Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Clickable Revenue Area Chart */}
        <div 
          onClick={() => handleNav('reports')}
          className="lg:col-span-2 glass-card rounded-xl p-5 border border-aura-border flex flex-col justify-between cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-600 transition-all group"
        >
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-aura-border">
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-bold text-aura-text">Sales & orders over time</h3>
                <ArrowUpRight className="w-3.5 h-3.5 text-aura-muted opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
              <p className="text-xs text-aura-muted">Weekly revenue trajectory and transaction trends</p>
            </div>
            <span className="badge-info flex items-center gap-1">
              <BarChart3 className="w-3 h-3" />
              <span>Full Analytics →</span>
            </span>
          </div>

          <div className="h-64 w-full pointer-events-none">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics?.revenue_trend || []} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                <defs>
                  <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.25}/>
                    <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="day" stroke="var(--text-muted)" fontSize={11} tickLine={false} />
                <YAxis stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'var(--bg-surface)', 
                    borderColor: 'var(--border-subtle)', 
                    borderRadius: '8px', 
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                  }}
                  itemStyle={{ color: 'var(--text-primary)', fontWeight: 'bold' }}
                />
                <Area type="monotone" dataKey="revenue" stroke="var(--color-primary)" strokeWidth={2} fillOpacity={1} fill="url(#revenueGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Clickable Settlement Tender Split & Operations */}
        <div className="glass-card rounded-xl p-5 border border-aura-border flex flex-col justify-between space-y-5">
          <div>
            <div 
              onClick={() => handleNav('day-close')}
              className="flex items-center justify-between pb-2 border-b border-aura-border mb-4 cursor-pointer group"
            >
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-bold text-aura-text">Tender Breakdown</h3>
                  <ArrowUpRight className="w-3.5 h-3.5 text-aura-muted opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
                <p className="text-xs text-aura-muted">Payments by method</p>
              </div>
              <span className="text-[11px] font-semibold text-aura-muted group-hover:text-aura-text">Day Close →</span>
            </div>

            <div className="space-y-3.5">
              {metrics?.payment_split && Object.entries(metrics.payment_split).map(([method, amount]: any) => {
                const total = metrics.total_revenue || 1;
                const pct = Math.round((amount / total) * 100) || 0;
                return (
                  <div 
                    key={method} 
                    onClick={() => handleNav(method === 'Khata' ? 'crm-khata' : 'day-close')}
                    className="space-y-1 cursor-pointer p-1.5 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors"
                  >
                    <div className="flex justify-between text-xs font-medium">
                      <span className="text-aura-text font-semibold">{method}</span>
                      <span className="text-aura-secondary font-mono">{currency}{amount.toLocaleString()} ({pct}%)</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden border border-aura-border">
                      <div 
                        className={`h-full rounded-full ${
                          method === 'UPI' ? 'bg-zinc-900 dark:bg-white' : (method === 'Cash' ? 'bg-emerald-600' : 'bg-blue-600')
                        }`} 
                        style={{ width: `${pct}%` }} 
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Operational Metrics Panel */}
          <div className="pt-3 border-t border-aura-border">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-aura-text">Operational Dimensions</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div 
                onClick={() => handleNav('kds')}
                className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-aura-border cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors group"
              >
                <div className="flex items-center justify-between">
                  <p className="font-bold text-aura-text text-sm">{metrics?.sla_breaches ?? 0}</p>
                  <ArrowUpRight className="w-3 h-3 text-aura-muted opacity-0 group-hover:opacity-100" />
                </div>
                <p className="text-[11px] text-aura-muted mt-0.5">Late kitchen orders →</p>
              </div>
              <div 
                onClick={() => handleNav('reports')}
                className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-aura-border cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors group"
              >
                <div className="flex items-center justify-between">
                  <p className="font-bold text-aura-text text-sm">{currency}{metrics?.tax_collected?.toLocaleString('en-IN') ?? 0}</p>
                  <ArrowUpRight className="w-3 h-3 text-aura-muted opacity-0 group-hover:opacity-100" />
                </div>
                <p className="text-[11px] text-aura-muted mt-0.5">Tax collected →</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Clickable Top Selling Products */}
      {metrics?.top_products && metrics.top_products.length > 0 && (
        <div className="glass-card rounded-xl p-5 border border-aura-border">
          <div 
            onClick={() => handleNav('menu')}
            className="flex items-center justify-between mb-3 pb-2 border-b border-aura-border cursor-pointer group"
          >
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-bold text-aura-text">Most ordered dishes</h3>
                <ArrowUpRight className="w-3.5 h-3.5 text-aura-muted opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
              <p className="text-xs text-aura-muted">Highest turnover items contributing to volume</p>
            </div>
            <span className="text-[11px] font-semibold text-aura-muted group-hover:text-aura-text">Manage Menu →</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            {metrics.top_products.map((item: any, idx: number) => (
              <div 
                key={idx} 
                onClick={() => handleNav('menu')}
                className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-aura-border flex items-center justify-between cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-600 hover:shadow-xs transition-all"
              >
                <div className="min-w-0 pr-2">
                  <p className="text-xs font-bold text-aura-text truncate">{item.name}</p>
                  <p className="text-[11px] text-aura-muted font-mono">{item.sales} units sold</p>
                </div>
                <span className="w-6 h-6 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-bold text-[11px] flex items-center justify-center shrink-0">
                  #{idx + 1}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
