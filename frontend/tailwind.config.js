/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        warroom: {
          canvas: '#0B111C',
          surface: '#111A2B',
          elevated: '#162238',
          border: '#1F2E46',
          'border-strong': '#2C4163',
        },
        c9: {
          cyan: '#00AEEF',
          'cyan-dim': '#0082B3',
        },
        draft: {
          blue: '#3B82F6',
          red: '#EF4444',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
