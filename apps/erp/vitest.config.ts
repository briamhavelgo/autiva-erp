import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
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
