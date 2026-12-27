import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react()],

  // O `wails3 dev` espera o Vite numa porta fixa e falha se ela estiver ocupada.
  clearScreen: false,
  build: {
    // Mantém light-dark() no CSS. A conversão para navegadores antigos exige color-scheme com valor fixo, e o nosso
    // vem do tema: as cores ficavam inválidas só no app compilado.
    cssTarget: ["chrome123", "safari17.5"],
  },
  server: {
    // O proxy do Wails só usa IPv4. No Windows, o padrão do Vite escuta só em IPv6 e o app mostra erro 502.
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
    watch: {
      // O backend Go, o protótipo e as pastas geradas não fazem parte do frontend.
      ignored: ["**/node_modules/**", "**/.git/**", "**/prototype/**", "**/dist/**", "**/bin/**", "**/bindings/**", "**/internal/**", "**/*.go"],
    },
  },
}));
