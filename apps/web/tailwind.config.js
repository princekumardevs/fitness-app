/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // Dark mode: handled by prefers-color-scheme + data-theme in CSS (DESIGN.md)
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        // DESIGN.md tokens — always reference via CSS var so dark-mode flips automatically
        background: 'var(--color-background)',
        surface: 'var(--color-surface)',
        'surface-raised': 'var(--color-surface-raised)',
        border: 'var(--color-border)',
        text: 'var(--color-text)',
        muted: 'var(--color-muted)',
        primary: 'var(--color-primary)',
        'on-primary': 'var(--color-on-primary)',
        accent: 'var(--color-accent)',
        'on-accent': 'var(--color-on-accent)',
        danger: 'var(--color-danger)',
        'on-danger': 'var(--color-on-danger)',
      },
      fontFamily: {
        // text → Geist (body), mono → JetBrains Mono (data/numbers)
        sans: [
          'Geist',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
        mono: [
          '"JetBrains Mono"',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
      fontSize: {
        overline: ['0.64rem', { lineHeight: '1.4', letterSpacing: '0.08em' }],
        sm: ['0.8rem', { lineHeight: '1.5' }],
        base: ['1rem', { lineHeight: '1.5' }],
        h3: ['1.25rem', { lineHeight: '1.3' }],
        h2: ['1.563rem', { lineHeight: '1.25' }],
        h1: ['1.953rem', { lineHeight: '1.2', letterSpacing: '-0.01em' }],
        stat: ['3.052rem', { lineHeight: '1.1', letterSpacing: '-0.02em' }],
      },
      borderRadius: {
        sm: '3px',
        md: '6px',
        lg: '12px',
        full: '9999px',
      },
      height: {
        control: '48px',
        stepper: '56px',
        'tap-min': '44px',
        'tab-bar': '56px',
      },
      minHeight: {
        control: '48px',
        stepper: '56px',
        'tap-min': '44px',
      },
      minWidth: {
        'tap-min': '44px',
        stepper: '56px',
      },
      transitionDuration: {
        fast: '120ms',
        base: '200ms',
        slow: '320ms',
      },
      transitionTimingFunction: {
        design: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      },
      boxShadow: {
        // Flat — DESIGN.md
        sm: 'none',
        md: 'none',
        lg: 'none',
        DEFAULT: 'none',
      },
    },
  },
  plugins: [],
};
