// A second Mocha root hook, added by wdio.conf.ts only when TIMINGS_FILE is set (scripts/timing-runs.sh):
// after each test, write one CSV row per email, SMS or TOTP wait the test recorded.
import { writeTimings } from "./timings.ts";

export const mochaHooks = {
  afterEach(this: Mocha.Context) {
    const test = this.currentTest;
    if (test) writeTimings({ file: test.file, parent: test.parent?.title, title: test.title }, test.state === "passed", test.duration ?? 0);
  },
};
