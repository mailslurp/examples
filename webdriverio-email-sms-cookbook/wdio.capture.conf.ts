// Config for capture/: the screenshots used in the guide, taken at 2x. Not part of `npm test`.
import { config as base } from "./wdio.conf.ts";

export const config: WebdriverIO.Config = {
  ...base,
  specs: ["./capture/**/*.e2e.ts"],
  maxInstances: 1,
  capabilities: [
    {
      browserName: "chrome",
      "goog:chromeOptions": {
        // Two device pixels per CSS pixel, so screenshots stay sharp on high-density screens.
        args: ["--headless=new", "--window-size=1280,960", "--force-device-scale-factor=2"],
      },
    },
  ],
};
