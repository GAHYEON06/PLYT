import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 35000,
  use: { baseURL: "http://127.0.0.1:5198", channel: "chrome", headless: true },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5198 --strictPort --bypass-lock",
    url: "http://127.0.0.1:5198",
    reuseExistingServer: false,
  },
});
