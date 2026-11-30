import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Configuración pensada para Tauri: puerto fijo y sin vigilar la carpeta de Rust.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  // App de escritorio: el tamaño del bundle no afecta a la carga (se sirve desde disco).
  build: { chunkSizeWarningLimit: 1500 },
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
});
