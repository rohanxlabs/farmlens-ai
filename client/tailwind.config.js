/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{ts,tsx,js,jsx}",
  ],
  theme: {
    extend: {
      zIndex: {
        60: '60',
      },
      colors: {
        paper: '#F1EDE3',
        'paper-card': '#FBF8F0',
        ink: '#2C2A1F',
        'ink-soft': '#5C5847',
        moss: '#41573A',
        'moss-deep': '#2E3E28',
        'moss-soft': '#E1E8D8',
        rust: '#A8503A',
        'rust-soft': '#F0DDD4',
        gold: '#B8912B',
        'gold-soft': '#F3E7C4',
        sky: '#3D5E7A',
        'sky-deep': '#2A4457',
        'sky-soft': '#DCE6EC',
        line: '#DCD5C3',
      },
      fontFamily: {
        display: ['Fraunces', 'serif'],
        sans: ['"Work Sans"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
}
