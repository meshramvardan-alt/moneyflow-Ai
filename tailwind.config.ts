import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: { 900: "#0b1530", 800: "#111e40", 700: "#1a2a55", 600: "#26386b" },
        brand: { DEFAULT: "#16a34a", dark: "#15803d", soft: "#dcfce7" },
        danger: { DEFAULT: "#dc2626", soft: "#fee2e2" },
        surface: "#f6f7fb",
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      borderRadius: { xl: "0.9rem", "2xl": "1.2rem" },
      boxShadow: { card: "0 1px 2px rgba(16,24,40,.04), 0 1px 3px rgba(16,24,40,.06)" },
    },
  },
  plugins: [],
};
export default config;
