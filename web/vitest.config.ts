import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

// Match Next.js/TypeScript's @/* path mapping in Node-driven Vitest suites.
// Without this alias the OAuth callback suite fails to import authFeedback.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
});
