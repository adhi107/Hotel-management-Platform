import React, { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { useAuthStore } from '../stores/authStore';

const clockFormat = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
const readClock = () => clockFormat.format(new Date()).toUpperCase();

const HeaderClock: React.FC = () => {
  const [time, setTime] = useState(readClock);
  useEffect(() => {
    const timer = window.setInterval(() => setTime(readClock()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <time title="Local time" className="whitespace-nowrap text-xs font-bold tabular-nums text-aura-text sm:text-sm">{time}</time>;
};

export const TopBar: React.FC<{ onOpenAlerts: () => void }> = ({ onOpenAlerts }) => {
  const { branches, activeBranchId, tenant } = useAuthStore();
  const location = branches.find(branch => branch.id === activeBranchId)?.name || tenant?.name;

  return (
    <header className="workspace-topbar flex items-center justify-between gap-3 shrink-0 border-b border-aura-border bg-aura-card px-3 sm:px-5">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="brand-mark" aria-hidden="true">H</span>
        <div className="min-w-0">
          <div className="truncate text-xs font-bold text-aura-text sm:text-sm">Hotel Management</div>
          {location && <p className="text-xs text-aura-muted truncate" title={location}>{location}</p>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <HeaderClock />
        <button type="button" onClick={onOpenAlerts} aria-label="Notifications" aria-haspopup="dialog" title="Notifications"
          className="min-w-11 min-h-11 grid place-items-center rounded-xl border border-aura-border text-aura-text hover:bg-aura-dark">
          <Bell size={19} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};
