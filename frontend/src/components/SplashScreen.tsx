import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

interface SplashScreenProps {
  isLoading: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ isLoading }) => {
  const reduceMotion = useReducedMotion();

  return (
    <AnimatePresence initial={false}>
      {isLoading && (
        <motion.div
          className="app-loading"
          role="status"
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.28 }}
        >
          <span className="brand-mark" aria-hidden="true">H</span>
          <p className="app-loading__name">Hotel Management</p>
          <p className="app-loading__message">Loading workspace…</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
