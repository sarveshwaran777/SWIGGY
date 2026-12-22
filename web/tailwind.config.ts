import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // Swiggy-inspired orange brand palette
        brand: {
          DEFAULT: "#FC8019",
          700: "#D96A0B",
          600: "#FC8019",
          500: "#E8720C",
          400: "#FF9A4D",
          300: "#FFC08A",
          100: "#FFE8D4",
          50: "#FFF6EE",
        },
        ink: "#1C1C1C",
      },
      boxShadow: {
        soft: "0 8px 30px rgba(28,28,28,0.06)",
        orange: "0 10px 30px rgba(252,128,25,0.28)",
      },
      borderRadius: {
        xl: "14px",
      },
    },
  },
  plugins: [],
};
export default config;
