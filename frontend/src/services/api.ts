import axios from 'axios';

let accessToken = localStorage.getItem('aura_access_token');
let refreshToken = localStorage.getItem('aura_refresh_token');
let activeBranchId = localStorage.getItem('aura_branch_id');

export const getApiAccessToken = () => accessToken;
export const getApiBranch = () => activeBranchId;

export function setApiSession(access: string | null, refresh: string | null) {
  accessToken = access;
  refreshToken = refresh;
  if (access && refresh) {
    localStorage.setItem('aura_access_token', access);
    localStorage.setItem('aura_refresh_token', refresh);
  } else {
    localStorage.removeItem('aura_access_token');
    localStorage.removeItem('aura_refresh_token');
  }
}

export function setApiBranch(branchId: string | null) {
  activeBranchId = branchId;
  if (branchId) localStorage.setItem('aura_branch_id', branchId);
  else localStorage.removeItem('aura_branch_id');
}

const api = axios.create({
  baseURL: '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  if (activeBranchId) {
    config.headers['X-Branch-ID'] = activeBranchId;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const retryRefreshToken = refreshToken;
    const requestBranch = originalRequest?.headers?.['X-Branch-ID'] ?? null;
    if (error.response?.status === 401 && originalRequest && !originalRequest._retry
      && !originalRequest.signal?.aborted && accessToken
      && originalRequest.headers.Authorization === `Bearer ${accessToken}`
      && requestBranch === activeBranchId && retryRefreshToken
      && !['/auth/login', '/auth/register'].includes(originalRequest.url)) {
      originalRequest._retry = true;
      const sessionIsCurrent = () => refreshToken === retryRefreshToken
        && localStorage.getItem('aura_refresh_token') === retryRefreshToken;
      try {
        const res = await axios.post('/api/v1/auth/refresh', { refresh_token: retryRefreshToken });
        if (sessionIsCurrent() && !originalRequest.signal?.aborted && requestBranch === activeBranchId) {
          setApiSession(res.data.data.access_token, res.data.data.refresh_token);
          return api(originalRequest);
        }
      } catch {
        if (sessionIsCurrent()) setApiSession(null, null);
      }
    }
    return Promise.reject(error);
  }
);

export default api;
