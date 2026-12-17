import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  // Password hashing (scrypt) is deliberately slow; small CI runners need more than the 5 s default.
  test: { include: ["tests/**/*.test.ts"], environment: "node", testTimeout: 20_000 },
});
