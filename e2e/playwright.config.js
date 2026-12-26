// SPDX-License-Identifier: Apache-2.0
// The lab must be running; ZEHIRR_URL points somewhere else. No test needs a model that can think:
// CI runs them against the stub model, and the attacks are on Rusty, who has none.
"use strict";
module.exports = {
  testDir: ".",
  timeout: 60_000,
  retries: 0,  // a flaky test is a bug, here or in the dashboard
  workers: 2,
  reporter: [["list"]],
  use: { baseURL: process.env.ZEHIRR_URL || "http://127.0.0.1:8080", locale: "en-US", colorScheme: "dark", trace: "retain-on-failure" },
};
