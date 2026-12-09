/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: { DEFAULT: "#fbf6ec", 50: "#fffdf8", 100: "#fbf6ec", 200: "#f3ead8", 300: "#e8dcc2" },
        forest: { DEFAULT: "#1f4d3a", 50: "#eef5f1", 100: "#d5e6dc", 200: "#a9ccb8", 500: "#2f6b4f", 600: "#1f4d3a", 700: "#183d2e", 800: "#122e23" },
        coral: { DEFAULT: "#e0654f", 50: "#fdf0ed", 100: "#fadcd5", 500: "#e0654f", 600: "#c9503a", 700: "#a63f2d" },
        lavender: { DEFAULT: "#b9a7d9", 50: "#f4f0fa", 100: "#e6dff3", 300: "#c9bbe3", 500: "#8a78b8", 700: "#5e4d8a" },
        ink: { DEFAULT: "#23302a", 500: "#4c5a53", 400: "#6b7871" },
      },
      fontFamily: { display: ['"Fraunces"', "Georgia", "serif"], sans: ['"DM Sans"', "system-ui", "sans-serif"] },
      borderRadius: { "4xl": "2rem" },
      boxShadow: { card: "0 1px 2px rgba(35,48,42,.06), 0 8px 24px -12px rgba(35,48,42,.18)", lift: "0 2px 4px rgba(35,48,42,.08), 0 18px 36px -16px rgba(35,48,42,.28)" },
    },
  },
  plugins: [],
};
