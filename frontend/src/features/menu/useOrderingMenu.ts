import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import type { Category, Product } from '../../types';

export function useOrderingMenu() {
  const tenantId = useAuthStore(state => state.tenant?.id);
  const [catalog, setCatalog] = useState<{ products: Product[]; categories: Category[] } | null>(null);
  const [menuError, setMenuError] = useState(false);
  const version = useRef(0);
  const refreshMenu = useCallback(async () => {
    const request = ++version.current;
    try {
      const [products, categories] = await Promise.all([api.get('/menu/products'), api.get('/menu/categories')]);
      if (request === version.current) {
        setCatalog({ products: products.data.data ?? [], categories: categories.data.data ?? [] });
        setMenuError(false);
      }
    } catch {
      if (request === version.current) setMenuError(true);
    }
  }, [tenantId]);

  useEffect(() => {
    setCatalog(null);
    void refreshMenu();
    const timer = window.setInterval(refreshMenu, 8000);
    window.addEventListener('focus', refreshMenu);
    return () => {
      version.current++;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshMenu);
    };
  }, [refreshMenu]);

  return { catalog, menuError, refreshMenu };
}
