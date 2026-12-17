import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      /*
       * CFX "calm botanical" theme layer.
       * Every component already uses these palette names, so re-pointing them restyles the whole app:
       *   slate   -> warm stone surfaces + charcoal ink   (was cool blue-grey)
       *   indigo  -> sage green primary                   (was purple-blue)
       *   violet  -> same sage family (flattens old purple gradients)
       *   rose    -> professional red (destructive actions and errors only)
       *   amber   -> warm ochre (pending / warning)
       *   emerald -> softer verified green
       *   sky     -> muted teal-slate (info)
       */
      colors: {
        slate: {
          50: "#F8F6F1",
          100: "#F1EEE6",
          200: "#E6E1D6",
          300: "#D6D0C2",
          400: "#A39D8F",
          500: "#6E695D",
          600: "#55514A",
          700: "#3D3F3A",
          800: "#2A2F2B",
          900: "#1E2421",
          950: "#151A17",
        },
        indigo: {
          50: "#F2F6F2",
          100: "#E2EBE4",
          200: "#C6D8CB",
          300: "#9FBDA9",
          400: "#6F9A83",
          500: "#3A6B52",
          600: "#2F5D46",
          700: "#264C39",
          800: "#1F3D2E",
          900: "#183024",
          950: "#10211A",
        },
        violet: {
          50: "#F2F6F2",
          100: "#E2EBE4",
          200: "#C6D8CB",
          300: "#9FBDA9",
          400: "#6F9A83",
          500: "#3A6B52",
          600: "#2F5D46",
          700: "#264C39",
          800: "#1F3D2E",
          900: "#183024",
          950: "#10211A",
        },
        rose: {
          50: "#FDF3F3",
          100: "#FADFDF",
          200: "#F3C0C0",
          300: "#E99595",
          400: "#DB6666",
          500: "#CC4444",
          600: "#B53030",
          700: "#962727",
          800: "#7A2222",
          900: "#641F1F",
        },
        amber: {
          50: "#FAF5E8",
          100: "#F4E8C8",
          200: "#EAD395",
          300: "#DDB964",
          400: "#CD9F44",
          500: "#B8862F",
          600: "#996D26",
          700: "#7A5622",
          800: "#5F441F",
          900: "#4B361C",
        },
        emerald: {
          50: "#EFF6F1",
          100: "#DBEBE0",
          200: "#B9D6C3",
          300: "#8CB99D",
          400: "#62A078",
          500: "#44855D",
          600: "#357049",
          700: "#2B5B3B",
          800: "#234A31",
          900: "#1C3C28",
        },
        sky: {
          50: "#EFF4F5",
          100: "#DDE9EB",
          200: "#BDD3D8",
          300: "#93B6BE",
          400: "#6C9BA5",
          500: "#51808B",
          600: "#406874",
          700: "#35545E",
          800: "#2C454D",
          900: "#253A41",
        },
      },
      // Enterprise: tight, consistent corners (no pill-shaped cards)
      borderRadius: {
        md: "0.25rem",
        lg: "0.3125rem",
        xl: "0.375rem",
        "2xl": "0.5rem",
        "3xl": "0.5rem",
      },
      boxShadow: {
        sm: "0 1px 2px 0 rgb(30 36 33 / 0.05)",
        DEFAULT: "0 1px 3px 0 rgb(30 36 33 / 0.07), 0 1px 2px -1px rgb(30 36 33 / 0.05)",
        md: "0 3px 8px -2px rgb(30 36 33 / 0.08), 0 2px 4px -2px rgb(30 36 33 / 0.05)",
        lg: "0 4px 12px -4px rgb(30 36 33 / 0.12), 0 2px 4px -2px rgb(30 36 33 / 0.06)",
        xl: "0 8px 20px -8px rgb(30 36 33 / 0.16), 0 3px 6px -3px rgb(30 36 33 / 0.07)",
        "2xl": "0 12px 28px -10px rgb(30 36 33 / 0.2)",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      keyframes: {
        float: {
          "0%,100%": { transform: "translate3d(0,0,0) scale(1)" },
          "50%": { transform: "translate3d(0,-24px,0) scale(1.06)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "200% 0" },
          "100%": { backgroundPosition: "-200% 0" },
        },
      },
      animation: {
        float: "float 9s ease-in-out infinite",
        "float-slow": "float 14s ease-in-out infinite",
        shimmer: "shimmer 6s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
