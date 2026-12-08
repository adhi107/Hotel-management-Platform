import React, { useState, useEffect, useMemo } from 'react';
import { getCurrencySymbol } from '../../utils/currency';
import {
  BarChart3, TrendingUp, TrendingDown, Sparkles, Printer, Download,
  Search, Filter, Calendar, ArrowUpRight, Flame, Snowflake, IndianRupee, Receipt,
  ShoppingBag, Clock, Percent, AlertTriangle, CheckCircle2, ChevronRight,
  Utensils, HelpCircle, Layers, Award, Tag, RefreshCw, Eye, Lightbulb,
  FileSpreadsheet, ArrowDownRight, Coffee, ShieldAlert
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis,
  Tooltip, CartesianGrid, Legend, Cell, AreaChart, Area
} from 'recharts';
import api from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { ActiveTab } from '../../components/Sidebar';
import { toCSV, getTodayLabel } from '../../utils/exportUtils';
import { Pagination } from '../../components/Pagination';

interface ReportsViewProps {
  onNavigate?: (tab: ActiveTab) => void;
}

type TimeframeType = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'last_month' | 'all_time';
type ChartViewType = 'day_wise' | 'week_wise' | 'month_wise' | 'peak_hours';

export const ReportsView: React.FC<ReportsViewProps> = ({ onNavigate }) => {
  const { tenant } = useAuthStore();
  const currency = getCurrencySymbol(tenant?.config?.currency_symbol);
  const money = (value?: number) => value == null ? '—' : currency + value.toLocaleString('en-IN');

  // State
  const [timeframe, setTimeframe] = useState<TimeframeType>('this_week');
  const [chartView, setChartView] = useState<ChartViewType>('day_wise');
  const [loading, setLoading] = useState<boolean>(true);
  const [data, setData] = useState<any>(null);

  // Table Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [performanceFilter, setPerformanceFilter] = useState<'all' | 'most_ordered' | 'least_ordered' | 'high_margin' | 'low_margin'>('all');
  const [sortBy, setSortBy] = useState<'qty_desc' | 'qty_asc' | 'revenue_desc' | 'margin_desc' | 'price_desc'>('qty_desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [showCosts, setShowCosts] = useState(false);
  const pageSize = 10;

  // Fetch sales analytics
  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/reports/sales-analytics?timeframe=${timeframe}`);
      if (res.data && res.data.data) {
        setData(res.data.data);
      }
    } catch (err) {
      console.error('Failed to load sales analytics:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, [timeframe]);

  // Extract data sections with fallbacks
  const summary = data?.summary || {
    total_sales: 0,
    total_orders: 0,
    completed_orders: 0,
    cancelled_orders: 0,
    average_order_value: 0,
    total_items_sold: 0,
    gross_profit: 0,
    net_profit: 0,
    profit_margin_pct: 0,
    growth_vs_previous_pct: 0,
  };

  const mostOrdered: Array<{ name: string; quantity_sold: number }> = data?.most_ordered_items || [];
  const leastOrdered: Array<{ name: string; quantity_sold: number }> = data?.least_ordered_items || [];
  const allItems: any[] = data?.all_items || [];
  const dayWiseSales: any[] = data?.day_wise_sales || [];
  const weekWiseSales: any[] = data?.week_wise_sales || [];
  const monthWiseSales: any[] = data?.month_wise_sales || [];

  // Get list of unique categories
  const categories = useMemo(() => {
    const set = new Set<string>();
    allItems.forEach(it => {
      if (it.category) set.add(it.category);
    });
    return ['all', ...Array.from(set)];
  }, [allItems]);

  // Filtered and Sorted Items Table
  const filteredItems = useMemo(() => {
    let list = [...allItems];

    // Search
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      list = list.filter(it =>
        it.name.toLowerCase().includes(q) ||
        (it.category && it.category.toLowerCase().includes(q))
      );
    }

    // Category
    if (selectedCategory !== 'all') {
      list = list.filter(it => it.category === selectedCategory);
    }

    // Performance filter
    if (performanceFilter === 'most_ordered') {
      list = list.filter(it => it.quantity_sold >= 5);
    } else if (performanceFilter === 'least_ordered') {
      list = list.filter(it => it.quantity_sold < 5);
    } else if (performanceFilter === 'high_margin') {
      list = list.filter(it => it.margin_percent >= 70);
    } else if (performanceFilter === 'low_margin') {
      list = list.filter(it => it.margin_percent < 50);
    }

    // Sorting
    list.sort((a, b) => {
      if (sortBy === 'qty_desc') return b.quantity_sold - a.quantity_sold;
      if (sortBy === 'qty_asc') return a.quantity_sold - b.quantity_sold;
      if (sortBy === 'revenue_desc') return b.total_revenue - a.total_revenue;
      if (sortBy === 'margin_desc') return b.margin_percent - a.margin_percent;
      if (sortBy === 'price_desc') return b.unit_price - a.unit_price;
      return 0;
    });

    return list;
  }, [allItems, searchTerm, selectedCategory, performanceFilter, sortBy]);

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedCategory, performanceFilter, sortBy]);

  const paginatedItems = filteredItems.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Export handlers
  const handleExportCSV = (type: 'items' | 'days' | 'summary') => {
    const today = getTodayLabel();
    if (type === 'items') {
      const exportData = allItems.map((it, idx) => ({
        Rank: idx + 1,
        'Dish Name': it.name,
        Category: it.category,
        'Selling Price': `${currency}${it.unit_price}`,
        'Cost Price': `${currency}${it.cost_price}`,
        'Quantity Sold': it.quantity_sold,
        'Total Sales': `${currency}${it.total_revenue}`,
        'Profit Margin %': `${it.margin_percent}%`,
        'Orders Count': it.orders_count,
      }));
      toCSV(exportData, `dish_sales_report_${timeframe}_${today}`);
    } else if (type === 'days') {
      const exportData = dayWiseSales.map(d => ({
        Date: d.date,
        Day: d.day_name,
        'Total Sales': `${currency}${d.sales}`,
        'Orders Count': d.orders,
        'Average Order Value': `${currency}${d.aov}`,
        'Items Sold': d.items_sold,
      }));
      toCSV(exportData, `daily_sales_trend_${timeframe}_${today}`);
    } else {
      const exportData = [
        { Metric: 'Total Sales Revenue', Value: `${currency}${summary.total_sales}` },
        { Metric: 'Total Orders', Value: summary.total_orders },
        { Metric: 'Completed Orders', Value: summary.completed_orders },
        { Metric: 'Cancelled Orders', Value: summary.cancelled_orders },
        { Metric: 'Average Order Value (AOV)', Value: `${currency}${summary.average_order_value}` },
        { Metric: 'Total Servings Sold', Value: summary.total_items_sold },
        { Metric: 'Estimated Gross Profit', Value: `${currency}${summary.gross_profit}` },
        { Metric: 'Profit Margin %', Value: `${summary.profit_margin_pct}%` },
      ];
      toCSV(exportData, `sales_summary_${timeframe}_${today}`);
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-7xl mx-auto font-sans">
      
      {/* ── Top Header & Controls ────────────────────────────────────────── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--border-default)]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-[var(--color-primary-light)] text-[var(--color-primary)] flex items-center justify-center font-bold shadow-sm">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-black text-[var(--text-primary)] tracking-tight flex items-center gap-2">
                <span>Sales reports</span>
              </h1>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Track sales, popular dishes, and profit over time.
              </p>
            </div>
          </div>
        </div>

        {/* Timeframe & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Timeframe Selector */}
          <div className="grid w-full grid-cols-3 sm:flex sm:w-auto items-center bg-[var(--bg-card)] p-1 rounded-xl border border-[var(--border-default)] shadow-sm">
            {[
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: 'this_week', label: 'Last 7 Days' },
              { id: 'this_month', label: 'Last 30 Days' },
              { id: 'last_month', label: 'Last Month' },
              { id: 'all_time', label: 'All Time' },
            ].map(t => (
              <button
                key={t.id}
                onClick={() => setTimeframe(t.id as TimeframeType)}
                className={`min-h-9 px-2 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  timeframe === t.id
                    ? 'bg-aura-action text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-app)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Export Dropdown */}
          <details className="relative">
            <summary className="list-none [&::-webkit-details-marker]:hidden flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] text-xs font-bold text-[var(--text-primary)] hover:border-[var(--color-primary)] shadow-sm transition-all cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[var(--color-primary)]" />
              <span>Export CSV</span>
            </summary>
            <div className="absolute left-0 lg:left-auto lg:right-0 top-full mt-1 w-48 bg-[var(--bg-card)] rounded-xl border border-[var(--border-default)] shadow-xl p-1 z-30 animate-scale-in">
              <button
                onClick={(event) => {
                  handleExportCSV('items');
                  event.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className="w-full text-left px-3 py-2 text-xs font-semibold rounded-lg hover:bg-[var(--bg-app)] text-[var(--text-primary)] flex items-center justify-between"
              >
                <span>Sales by dish</span>
                <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              </button>
              <button
                onClick={(event) => {
                  handleExportCSV('days');
                  event.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className="w-full text-left px-3 py-2 text-xs font-semibold rounded-lg hover:bg-[var(--bg-app)] text-[var(--text-primary)] flex items-center justify-between"
              >
                <span>Sales by day</span>
                <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              </button>
              <button
                onClick={(event) => {
                  handleExportCSV('summary');
                  event.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className="w-full text-left px-3 py-2 text-xs font-semibold rounded-lg hover:bg-[var(--bg-app)] text-[var(--text-primary)] flex items-center justify-between"
              >
                <span>Summary totals</span>
                <Award className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              </button>
            </div>
          </details>

          {/* Print Button */}
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] text-xs font-bold text-[var(--text-primary)] hover:border-[var(--border-strong)] shadow-sm transition-all cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <span>Print</span>
          </button>
        </div>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3" aria-label="Sales totals">
        {[
          { label: 'Sales', value: money(summary.total_sales), Icon: IndianRupee, detail: `Gross profit ${money(summary.gross_profit)}` },
          { label: 'Orders', value: summary.total_orders ?? 0, Icon: ShoppingBag, detail: `${summary.completed_orders ?? 0} complete · ${summary.cancelled_orders ?? 0} cancelled` },
          { label: 'Average bill', value: money(summary.average_order_value), Icon: Receipt },
          { label: 'Items sold', value: summary.total_items_sold ?? 0, Icon: Utensils },
        ].map(({ label, value, Icon, detail }) => (
          <article key={label} className="glass-card rounded-xl p-3 min-w-0">
            <h2 className="flex items-center gap-1.5 text-xs text-aura-muted">
              <Icon size={15} className="shrink-0 text-aura-accent" aria-hidden="true" />{label}
            </h2>
            <p className="text-lg sm:text-xl font-bold tabular-nums break-words mt-1">{value}</p>
            {detail && <p className="text-[11px] text-aura-muted mt-0.5">{detail}</p>}
          </article>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {[
          { title: 'Most sold', items: mostOrdered, tab: 'menu', action: 'View menu', Icon: Flame },
          { title: 'Least sold', items: leastOrdered, tab: 'recipes', action: 'View costs', Icon: Snowflake },
        ].map(({ title, items, tab, action, Icon }) => (
          <section key={title} aria-label={title} className="glass-card rounded-xl p-3 sm:p-4">
            <header className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-aura-border">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <Icon size={17} className="text-aura-accent shrink-0" aria-hidden="true" /> {title}
              </h2>
              {onNavigate && (
                <button type="button" className="btn-ghost text-aura-blue" onClick={() => onNavigate(tab as ActiveTab)}>
                  {action} <ChevronRight size={15} aria-hidden="true" />
                </button>
              )}
            </header>
            {items.length ? (
              <ul className="divide-y divide-aura-border">
                {items.slice(0, 5).map((item, index) => (
                  <li key={item.name + ':' + index} className="flex items-start justify-between gap-3 py-2 text-xs">
                    <span className="min-w-0 break-words font-semibold">{item.name}</span>
                    <strong className="tabular-nums shrink-0">{item.quantity_sold} sold</strong>
                  </li>
                ))}
              </ul>
            ) : <p className="pt-3 text-xs text-aura-muted">No dishes for this period.</p>}
          </section>
        ))}
      </div>

      {(mostOrdered[0] || leastOrdered[0]) && (
        <details className="glass-card rounded-xl px-4 py-3 text-xs">
          <summary className="cursor-pointer font-semibold">Sales tips</summary>
          <ul className="mt-2 space-y-1 text-aura-secondary">
            {mostOrdered[0] && <li>Keep {mostOrdered[0].name} in stock.</li>}
            {leastOrdered[0] && <li>Review costs for {leastOrdered[0].name}.</li>}
          </ul>
        </details>
      )}

      {/* ── Sales Trends: Day-wise, Week-wise, Month-wise Charts ─────────── */}
      <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-default)] shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-default)]">
          <div>
            <h3 className="text-sm font-black text-[var(--text-primary)] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--color-primary)]" />
              <span>Sales over time</span>
            </h3>
          </div>

          {/* View Switcher */}
          <div className="flex items-center bg-[var(--bg-app)] p-1 rounded-xl border border-[var(--border-default)]">
            {[
              { id: 'day_wise', label: 'Daily' },
              { id: 'week_wise', label: 'Weekly' },
              { id: 'month_wise', label: 'Monthly' },
            ].map(v => (
              <button
                key={v.id}
                onClick={() => setChartView(v.id as ChartViewType)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  chartView === v.id
                    ? 'bg-aura-action text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>

        {/* Dynamic Chart Display */}
        <div className="h-72 w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            {chartView === 'day_wise' ? (
              <AreaChart data={dayWiseSales} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0.0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-default)" />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} tickFormatter={v => `${currency}${v}`} />
                <Tooltip
                  formatter={(value: any, name: any) => [
                    name === 'sales' ? `${currency}${value?.toLocaleString('en-IN')}` : value,
                    name === 'sales' ? 'Revenue' : 'Orders Count'
                  ]}
                  labelFormatter={(label: any) => `Date: ${label}`}
                  contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-default)', borderRadius: '12px', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                <Area type="monotone" dataKey="sales" name="Sales Revenue" stroke="var(--color-primary)" strokeWidth={2.5} fillOpacity={1} fill="url(#salesGradient)" />
                <Line type="monotone" dataKey="orders" name="Order Count" stroke="var(--color-success)" strokeWidth={2} dot={{ r: 3 }} />
              </AreaChart>
            ) : chartView === 'week_wise' ? (
              <BarChart data={weekWiseSales} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-default)" />
                <XAxis dataKey="week_label" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} tickFormatter={v => `${currency}${v}`} />
                <Tooltip
                  formatter={(value: any, name: any) => [
                    name === 'sales' ? `${currency}${value?.toLocaleString('en-IN')}` : value,
                    name === 'sales' ? 'Revenue' : 'Orders'
                  ]}
                  contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-default)', borderRadius: '12px', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                <Bar dataKey="sales" name="Sales Revenue" fill="var(--color-primary)" radius={[6, 6, 0, 0]} />
                <Bar dataKey="orders" name="Total Orders" fill="var(--color-success)" radius={[6, 6, 0, 0]} />
              </BarChart>
            ) : (
              <BarChart data={monthWiseSales} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-default)" />
                <XAxis dataKey="month_name" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} tickFormatter={v => `${currency}${v}`} />
                <Tooltip
                  formatter={(value: any, name: any) => [
                    name === 'sales' ? `${currency}${value?.toLocaleString('en-IN')}` : name === 'profit_est' ? `${currency}${value?.toLocaleString('en-IN')}` : value,
                    name === 'sales' ? 'Sales Revenue' : name === 'profit_est' ? 'Est. Profit' : 'Orders'
                  ]}
                  contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-default)', borderRadius: '12px', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                <Bar dataKey="sales" name="Gross Revenue" fill="var(--color-primary)" radius={[6, 6, 0, 0]} />
                <Bar dataKey="profit_est" name="Net Profit Est." fill="var(--color-success)" radius={[6, 6, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>

        {/* Day-wise Table Summary List */}
        {chartView === 'day_wise' && (
          <details className="border-t border-aura-border pt-2">
            <summary className="text-xs font-semibold cursor-pointer">Daily totals</summary>
            <div className="overflow-x-auto mt-2">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-default)] text-[var(--text-muted)] font-bold">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Day</th>
                  <th className="py-2 px-3 text-right">Orders</th>
                  <th className="py-2 px-3 text-right">Items Sold</th>
                  <th className="py-2 px-3 text-right">Avg. Order Value</th>
                  <th className="py-2 px-3 text-right">Daily Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {dayWiseSales.slice(-7).map((d, i) => (
                  <tr key={i} className="hover:bg-[var(--bg-app)] transition-colors">
                    <td className="py-2.5 px-3 font-semibold text-[var(--text-primary)]">{d.label}</td>
                    <td className="py-2.5 px-3 text-[var(--text-secondary)]">{d.day_name}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-[var(--text-primary)]">{d.orders}</td>
                    <td className="py-2.5 px-3 text-right text-[var(--text-secondary)]">{d.items_sold}</td>
                    <td className="py-2.5 px-3 text-right font-semibold text-[var(--text-primary)]">{currency}{d.aov}</td>
                    <td className="py-2.5 px-3 text-right font-black text-[var(--color-primary)]">{currency}{d.sales?.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </details>
        )}
      </div>

      {/* ── Complete Dish Performance Table with Search & Smart Filters ── */}
      <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-default)] shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-default)]">
          <div>
            <h3 className="text-sm font-black text-[var(--text-primary)] flex items-center gap-2">
              <Utensils className="w-4 h-4 text-[var(--color-primary)]" />
              <span>Dish performance</span>
            </h3>
          </div>
          <button type="button" className="btn-secondary" aria-expanded={showCosts}
            onClick={() => setShowCosts(visible => !visible)}>{showCosts ? 'Hide costs' : 'Show costs'}</button>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {/* Search Box */}
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search dishes" placeholder="Search dishes"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-[var(--bg-app)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--color-primary)] font-medium"
            />
            {searchTerm && (
              <button
                aria-label="Clear dish search" onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                ✕
              </button>
            )}
          </div>

          {/* Performance Filter Dropdown */}
          <div>
            <select
              aria-label="Sales filter" value={performanceFilter}
              onChange={e => setPerformanceFilter(e.target.value as any)}
              className="w-full py-2 px-3 rounded-xl bg-[var(--bg-app)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-primary)] font-semibold"
            >
              <option value="all">All dishes</option>
              <option value="most_ordered">Sold 5 or more</option>
              <option value="least_ordered">Sold fewer than 5</option>
              <option value="high_margin">Margin 70% or more</option>
              <option value="low_margin">Margin below 50%</option>
            </select>
          </div>

          {/* Sort By Dropdown */}
          <div>
            <select
              aria-label="Sort dishes" value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              className="w-full py-2 px-3 rounded-xl bg-[var(--bg-app)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-primary)] font-semibold"
            >
              <option value="qty_desc">Most sold</option>
              <option value="qty_asc">Least sold</option>
              <option value="revenue_desc">Highest sales</option>
              <option value="margin_desc">Highest margin</option>
              <option value="price_desc">Highest price</option>
            </select>
          </div>
        </div>

        <select aria-label="Dish category" value={selectedCategory} onChange={event => setSelectedCategory(event.target.value)}
          className="input-base min-h-10 max-w-56">
          {categories.map(category => <option key={category} value={category}>{category === 'all' ? 'All categories' : category}</option>)}
        </select>

        <div className="overflow-x-auto rounded-xl border border-aura-border">
          <table className="w-full text-left text-xs">
            <thead className="bg-aura-dark border-b border-aura-border text-aura-muted">
              <tr>
                <th scope="col" className="p-2 sm:px-3">Dish</th>
                <th scope="col" className="p-2 text-right">Sold</th>
                <th scope="col" className="p-2 text-right">Sales</th>
                <th scope="col" className="p-2 text-right">Margin</th>
                {showCosts && <>
                  <th scope="col" className="p-2 text-right">Price</th>
                  <th scope="col" className="p-2 text-right">Cost</th>
                </>}
              </tr>
            </thead>
            <tbody className="divide-y divide-aura-border">
              {paginatedItems.length === 0 ? (
                <tr><td colSpan={showCosts ? 6 : 4} className="p-6 text-center text-aura-muted">No matching dishes.</td></tr>
              ) : paginatedItems.map((item, index) => (
                <tr key={item.name + ':' + index}>
                  <th scope="row" className="p-2 sm:px-3 text-left font-semibold break-words">{item.name}</th>
                  <td className="p-2 text-right tabular-nums">{item.quantity_sold}</td>
                  <td className="p-2 text-right tabular-nums whitespace-nowrap">{money(item.total_revenue)}</td>
                  <td className="p-2 text-right tabular-nums">{item.margin_percent}%</td>
                  {showCosts && <>
                    <td className="p-2 text-right tabular-nums whitespace-nowrap">{money(item.unit_price)}</td>
                    <td className="p-2 text-right tabular-nums whitespace-nowrap">{money(item.cost_price)}</td>
                  </>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filteredItems.length > pageSize && (
          <div className="pt-2">
            <Pagination
              currentPage={currentPage}
              totalItems={filteredItems.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </div>

    </div>
  );
};
