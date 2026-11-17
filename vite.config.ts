import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react()],

  // O `wails3 dev` espera o Vite numa porta fixa e falha se ela estiver ocupada.
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      // O backend Go, o protótipo e as pastas geradas não fazem parte do frontend.
      ignored: ["**/node_modules/**", "**/.git/**", "**/prototype/**", "**/dist/**", "**/bin/**", "**/bindings/**", "**/internal/**", "**/*.go"],
    },
  },
}));
