/** @type {import('tailwindcss').Config} */
const token = (name) => `hsl(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: Object.fromEntries(
        [
          'bg',
          'surface',
          'raise',
          'line',
          'fg',
          'muted',
          'spot',
          'hit',
          'gel',
          'miss',
          'p1',
          'p2',
          'p3',
          'p4',
        ].map((n) => [n, token(n)]),
      ),
      fontFamily: { sans: ['"Bricolage Grotesque Variable"', 'system-ui', 'sans-serif'] },
      borderRadius: { ctl: '4px', media: '8px' },
      transitionTimingFunction: { out: 'var(--ease-out)' },
      fontSize: {
        display: ['6rem', { lineHeight: '0.9' }],
        hero: ['2.75rem', { lineHeight: '1' }],
      },
    },
  },
};
