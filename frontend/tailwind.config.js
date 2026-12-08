const token = (name) =>
  `color-mix(in srgb, var(--${name}) calc(<alpha-value> * 100%), transparent)`;

// Legacy neutral utilities are used across the operational screens.
const neutral = {
  50: '#f8f5ef',
  100: '#f2ece2',
  200: '#e3d9ca',
  300: '#c9bcaa',
  400: '#a79b88',
  500: '#776e60',
  600: '#645e50',
  700: '#4c544a',
  800: '#343e35',
  900: '#254339',
  950: '#141e18',
};

const teal = {
  50: '#edf5f2',
  100: '#deebe6',
  200: '#c3dad2',
  300: '#a3c3b9',
  400: '#83b0a6',
  500: '#537e75',
  600: '#426e64',
  700: '#355b53',
  800: '#2a4942',
  900: '#233c37',
  950: '#172c27',
};

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        white: '#fffcf7',
        black: '#101713',
        zinc: neutral,
        slate: neutral,
        gray: neutral,
        blue: teal,
        aura: {
          bg: token('bg-app'),
          dark: token('bg-surface-subtle'),
          card: token('bg-surface'),
          cardHover: token('bg-surface-hover'),
          border: token('border-subtle'),
          borderStrong: token('border-strong'),
          text: token('text-primary'),
          muted: token('text-muted'),
          secondary: token('text-secondary'),
          black: token('accent-black'),
          blue: token('accent-blue'),
          action: token('color-action'),
          accent: token('color-accent'),
          accentLight: token('color-accent-light'),
          primaryLight: token('color-primary-light'),
          emerald: token('accent-emerald'),
          amber: token('accent-amber'),
          rose: token('accent-rose'),
        },
      },
      fontFamily: {
        sans: ['Inter', '"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      fontWeight: {
        normal: '500',
        medium: '600',
        semibold: '650',
      },
      fontSize: {
        xs: ['0.8125rem', { lineHeight: '1.35' }],
        sm: ['0.9375rem', { lineHeight: '1.45' }],
      },
      boxShadow: {
        'card': 'var(--shadow-card)',
        'card-elevated': 'var(--shadow-card-elevated)',
        'subtle': 'var(--shadow-xs)',
      },
      borderRadius: {
        'xl': '12px',
        '2xl': '16px',
        '3xl': '20px',
      }
    },
  },
  plugins: [],
}
