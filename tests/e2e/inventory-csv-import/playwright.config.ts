import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

try {
  process.loadEnvFile(path.resolve(__dirname, "../../../.env.local"));
} catch {
  // Optional in CI environments where env vars are already set.
}

const authFile = path.join(__dirname, ".auth/user.json");

export default defineConfig({
  testDir: __dirname,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "/tmp/pw-inventory-csv-import-report" }],
  ],
  use: {
    baseURL: "http://localhost:3000",
    channel: "chrome",
    trace: "off",
    screenshot: "only-on-failure",
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: "desktop-chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        storageState: authFile,
      },
      dependencies: ["setup"],
      testIgnore: /auth\.setup\.ts/,
    },
  ],
});
