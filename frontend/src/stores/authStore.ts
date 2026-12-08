import { create } from 'zustand';
import api, { getApiAccessToken, setApiBranch, setApiSession } from '../services/api';
import { User, Tenant, Branch, UiMode, BusinessType, WhiteLabelConfig, BillTemplate } from '../types';

export type ThemeMode = 'bw' | 'dualtone' | 'dark';

interface AuthState {
  user: User | null;
  tenant: Tenant | null;
  branches: Branch[];
  activeBranchId: string | null;
  uiMode: UiMode;
  themeMode: ThemeMode;
  isLoading: boolean;
  error: string | null;
  
  // Actions
  login: (identifier: string, password: string) => Promise<boolean>;
  logout: () => void;
  setUiMode: (mode: UiMode) => void;
  setThemeMode: (mode: ThemeMode) => void;
  setActiveBranch: (branchId: string) => void;
  applyBusinessTemplate: (templateName: string) => Promise<boolean>;
  updateBusinessProfile: (businessType: BusinessType, size: string, uiMode: UiMode, features?: Record<string, boolean>, config?: Pick<WhiteLabelConfig, 'restaurant_name' | 'tax_percent'>) => Promise<boolean>;
  saveBillTemplate: (template: BillTemplate) => Promise<void>;
  loadSession: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  tenant: null,
  branches: [],
  activeBranchId: localStorage.getItem('aura_branch_id'),
  uiMode: (localStorage.getItem('aura_ui_mode') as UiMode) || 'standard',
  themeMode: (localStorage.getItem('aura_theme_mode') as ThemeMode) || 'bw',
  isLoading: false,
  error: null,

  login: async (identifier: string, password: string) => {
    set({ isLoading: true, error: null });
    try {
      const loginId = identifier.trim();
      const credentials = loginId.includes('@') ? { email: loginId } : { username: loginId };
      const res = await api.post('/auth/login', { ...credentials, password });
      const data = res.data.data;
      
      setApiSession(data.access_token, data.refresh_token);
      
      const availableBranches: Branch[] = data.user.role === 'super_admin' ? [] : data.branches || [];
      const activeBranch = availableBranches.find((branch) => branch.id === data.user.branch_id)?.id
        ?? availableBranches[0]?.id ?? null;
      setApiBranch(activeBranch);
      if (data.tenant?.id) {
        localStorage.setItem('aura_tenant_id', data.tenant.id);
      } else {
        localStorage.removeItem('aura_tenant_id');
      }
      const tenantUiMode = (data.tenant?.ui_mode as UiMode) || 'standard';
      localStorage.setItem('aura_ui_mode', tenantUiMode);

      set({
        user: data.user,
        tenant: data.tenant,
        branches: availableBranches,
        activeBranchId: activeBranch,
        uiMode: tenantUiMode,
        isLoading: false
      });
      return true;
    } catch (err: any) {
      const response = err.response;
      const error = !response || response.status >= 500
        ? 'The sign-in service is unavailable. Try again in a moment.'
        : response.data?.detail?.message || response.data?.error?.message || 'Enter a valid username or email and password.';
      set({ isLoading: false, error });
      return false;
    }
  },

  logout: () => {
    setApiSession(null, null);
    setApiBranch(null);
    localStorage.removeItem('aura_tenant_id');
    set({ user: null, tenant: null, branches: [], activeBranchId: null });
  },

  setUiMode: (mode: UiMode) => {
    localStorage.setItem('aura_ui_mode', mode);
    set({ uiMode: mode });
  },

  setThemeMode: (mode: ThemeMode) => {
    localStorage.setItem('aura_theme_mode', mode);
    if (typeof document !== 'undefined') {
      document.documentElement.className = mode === 'dark' ? 'dark' : (mode === 'dualtone' ? 'theme-dualtone' : 'theme-bw');
    }
    set({ themeMode: mode });
  },

  setActiveBranch: (branchId: string) => {
    if (!get().branches.some((branch) => branch.id === branchId)) return;
    setApiBranch(branchId);
    set({ activeBranchId: branchId });
  },

  applyBusinessTemplate: async (templateName: string) => {
    const user = get().user;
    try {
      const res = await api.post(`/tenants/apply-template/${encodeURIComponent(templateName)}`);
      const updatedTenant = res.data.data;
      if (get().user?.id !== user?.id || updatedTenant.id !== user?.tenant_id) return false;
      const newMode = (updatedTenant.ui_mode as UiMode) || 'standard';
      localStorage.setItem('aura_ui_mode', newMode);
      set({ tenant: updatedTenant, uiMode: newMode });
      return true;
    } catch (err) {
      console.error('Failed to apply template:', err);
      return false;
    }
  },

  updateBusinessProfile: async (businessType: BusinessType, size: string, uiMode: UiMode, features, config) => {
    const user = get().user;
    try {
      const existingConfig = get().tenant?.config;
      const res = await api.put('/tenants/profile', {
        business_type: businessType,
        business_size: size,
        ui_mode: uiMode,
        features,
        config: config ? { ...existingConfig, ...config } : undefined,
      });
      const updatedTenant = res.data.data;
      if (get().user?.id !== user?.id || updatedTenant.id !== user?.tenant_id) return false;
      localStorage.setItem('aura_ui_mode', uiMode);
      set({ tenant: updatedTenant, uiMode: uiMode });
      return true;
    } catch (err) {
      console.error('Failed to update business profile:', err);
      return false;
    }
  },

  saveBillTemplate: async template => {
    const user = get().user;
    const response = await api.put('/pos/bill-template', template);
    set(state => state.tenant && state.user?.id === user?.id && state.tenant.id === user?.tenant_id
      ? { tenant: { ...state.tenant, bill_template: response.data.data } } : state);
  },

  loadSession: async () => {
    const token = getApiAccessToken();
    if (!token) return;
    try {
      const meRes = await api.get('/auth/me');
      const sessionUser = meRes.data.data;
      if (sessionUser.role === 'super_admin') {
        set({ user: sessionUser, tenant: null, branches: [], activeBranchId: null });
        return;
      }
      const profileRes = await api.get('/tenants/profile');
      const branchRes = await api.get('/tenants/branches');
      
      const tData = profileRes.data.data;
      if (!tData || tData.id !== sessionUser.tenant_id) {
        get().logout();
        return;
      }
      const bData: Branch[] = branchRes.data.data || [];
      const previousBranch = localStorage.getItem('aura_tenant_id') === tData.id
        ? localStorage.getItem('aura_branch_id') : null;
      const storedBranch = bData.find((branch) => branch.id === previousBranch)?.id
        ?? bData.find((branch) => branch.id === sessionUser.branch_id)?.id ?? bData[0]?.id ?? null;
      const mode = tData.ui_mode || 'standard';
      setApiBranch(storedBranch);
      localStorage.setItem('aura_tenant_id', tData.id);

      set({
        user: sessionUser,
        tenant: tData,
        branches: bData,
        activeBranchId: storedBranch,
        uiMode: mode
      });
    } catch (e) {
      // Session invalid, clear
      get().logout();
    }
  }
}));
