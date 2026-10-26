import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "node"
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // Fuera de Next, "server-only" no se resuelve (allí es un módulo vacío vía
      // la condición react-server); los tests corren en Node, no en cliente.
      "server-only": path.resolve(__dirname, "./tests/stubs/server-only.ts")
    }
  }
});
