import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Arc-inspired deep navy scale
        ink: {
          950: "#04070D",
          900: "#060B14",
          850: "#0A101C",
          800: "#0D1524",
          700: "#131E33",
          600: "#1B2A47",
        },
        // electric arc blue (primary)
        arc: {
          300: "#8FB3FF",
          400: "#5B8DEF",
          500: "#3D6FE8",
          600: "#2F5AD0",
        },
        // steel secondary text
        steel: {
          300: "#C2CFE3",
          400: "#93A4C0",
          500: "#64748B",
        },
        // semantic
        yield: "#4ADE80",
        amber: "#E8B45A",
        danger: "#F87171",
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      borderColor: {
        hairline: "rgba(148, 163, 184, 0.14)",
      },
    },
  },
  plugins: [],
};

export default config;
