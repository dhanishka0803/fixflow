/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: '#123C32',
        deep: '#092B25',
        cream: '#F7F5EE',
        sage: '#DCE7DD',
        charcoal: '#202723',
        lime: '#C8E56A',
        muted: '#858B85',
      },
      fontFamily: {
        manrope: ['Manrope', 'system-ui', 'sans-serif'],
        instrument: ['"Instrument Serif"', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
}
