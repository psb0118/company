/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app.html', './index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#070b12',
          900: '#0b111c',
          850: '#0f1624',
          800: '#131c2c',
          700: '#1b2739',
          600: '#26344a',
        },
        accent: {
          400: '#4cc9f0',
          500: '#22b3dd',
          600: '#0f8fb8',
        },
        gold: {
          400: '#e7c463',
          500: '#d4a93c',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Pretendard', 'Malgun Gothic', 'Segoe UI', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Consolas', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        panel: '0 18px 40px -24px rgba(0,0,0,0.9)',
      },
    },
  },
  plugins: [],
};
