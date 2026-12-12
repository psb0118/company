/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app.html', './index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#0e1725',
          900: '#141f31',
          850: '#19273c',
          800: '#1f2f47',
          700: '#2a3c56',
          600: '#374a66',
        },
        slate: {
          50: '#f6f9fd',
          100: '#eef4fb',
          200: '#dbe6f3',
          300: '#c2d2e4',
          400: '#a4b7cd',
          500: '#8ea2ba',
          600: '#788ca4',
          700: '#5f7388',
          800: '#45586d',
          900: '#2d3d50',
          950: '#1b2837',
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
