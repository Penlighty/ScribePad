import type { Config } from 'tailwindcss';

export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        surface: {
          DEFAULT: 'hsl(var(--background))',
          low: 'hsl(var(--surface-container-low))',
          mid: 'hsl(var(--surface-container))',
          high: 'hsl(var(--surface-container-high))',
        },
      },
      fontSize: {
        xs: ['calc(0.75rem * var(--sp-ui-scale, 1))', { lineHeight: '1.35' }],
        sm: ['calc(0.875rem * var(--sp-ui-scale, 1))', { lineHeight: '1.45' }],
        base: ['calc(1rem * var(--sp-ui-scale, 1))', { lineHeight: '1.5' }],
        lg: ['calc(1.125rem * var(--sp-ui-scale, 1))', { lineHeight: '1.45' }],
        xl: ['calc(1.25rem * var(--sp-ui-scale, 1))', { lineHeight: '1.35' }],
        '2xl': ['calc(1.5rem * var(--sp-ui-scale, 1))', { lineHeight: '1.25' }],
        '3xl': ['calc(1.875rem * var(--sp-ui-scale, 1))', { lineHeight: '1.2' }],
        '4xl': ['calc(2.25rem * var(--sp-ui-scale, 1))', { lineHeight: '1.15' }],
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['Newsreader', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
        script: ['"Excalifont"', 'cursive'],
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [],
} satisfies Config;
