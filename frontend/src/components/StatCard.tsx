import React from 'react';
import { LucideIcon, ArrowUpRight } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  trend?: string;
  trendPositive?: boolean;
  colorVariant?: 'blue' | 'emerald' | 'violet' | 'amber' | 'rose';
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  trendPositive = true,
  colorVariant = 'blue',
  onClick,
}) => {
  const iconColors = {
    blue: 'text-aura-blue bg-aura-primaryLight border-aura-border',
    emerald: 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800',
    violet: 'text-aura-accent bg-aura-accentLight border-aura-border',
    amber: 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800',
    rose: 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800',
  };

  const Card = onClick ? 'button' : 'div';

  return (
    <Card
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`glass-card w-full text-left rounded-2xl p-4 sm:p-5 relative overflow-hidden transition-all border border-aura-border group ${
        onClick ? 'cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-600 hover:shadow-md active:scale-[0.99]' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-xs font-semibold text-aura-muted">{title}</p>
            {onClick && (
              <ArrowUpRight className="w-3 h-3 text-aura-muted opacity-0 group-hover:opacity-100 transition-opacity" />
            )}
          </div>
          <h3 className="text-2xl sm:text-[1.7rem] font-semibold tabular-nums tracking-tight text-aura-text break-words">{value}</h3>
          {subtitle && <p className="text-xs text-aura-secondary">{subtitle}</p>}
          
          {trend && (
            <div className="pt-1.5 flex items-center gap-1.5">
              <span className={`inline-flex items-center text-[11px] font-semibold px-1.5 py-0.5 rounded border ${
                trendPositive 
                  ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800' 
                  : 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
              }`}>
                {trendPositive ? '↑' : '↓'} {trend}
              </span>
              <span className="text-[11px] text-aura-muted">vs yesterday</span>
            </div>
          )}
        </div>

        <div className={`shrink-0 p-2.5 rounded-xl border ${iconColors[colorVariant]} transition-transform group-hover:scale-105`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </Card>
  );
};
