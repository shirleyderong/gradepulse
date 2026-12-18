/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Maroon (primary). 700+ gives >7:1 contrast on white.
        maroon: {
          50: '#fbf3f4',
          100: '#f5e4e6',
          200: '#e9c8cc',
          300: '#d79ea5',
          400: '#bf6b76',
          500: '#a24352',
          600: '#8a2a3b',
          700: '#741f2f',
          800: '#611b29',
          900: '#4d1621',
          950: '#2c0b12'
        },
        // Gold (accent). Use as a background/border with maroon text, never as text on white.
        gold: {
          50: '#fffaeb',
          100: '#fef0c3',
          200: '#fde08a',
          300: '#fbcc4d',
          400: '#f5b81c',
          500: '#e09e0a',
          600: '#b87606',
          700: '#8f5609'
        }
      },
      fontFamily: {
        sans: ['"Segoe UI"', 'system-ui', '-apple-system', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        serif: ['Georgia', '"Times New Roman"', 'serif']
      }
    }
  },
  plugins: []
};
