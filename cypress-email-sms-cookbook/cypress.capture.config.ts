// Config for capture/: the screenshots used in the guide, taken at 2x. Not part of npm test.
import { defineConfig } from "cypress";
import base from "./cypress.config.ts";

process.env.DEVICE_SCALE_FACTOR ??= "2"; // read when Chrome launches

export default defineConfig({
  ...base,
  video: false,
  screenshotsFolder: "capture/screenshots",
  e2e: { ...base.e2e, specPattern: "capture/**/*.cy.ts" },
});
