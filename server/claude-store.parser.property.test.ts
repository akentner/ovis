import { expect, test } from "bun:test";
import { fc } from "../shared/property.test-helpers.ts";
import * as store from "./claude-store.ts";

test("Claude attach reads a complete job id after its root options and their values (#1897)", () => {
  fc.assert(fc.property(fc.nat(0xffffffff), fc.constantFrom("opus", "sonnet", "haiku"), fc.boolean(), (value, model, inline) => {
    const job = value.toString(16).padStart(8, "0");
    const argv = ["claude", ...(inline ? [`--model=${model}`] : ["--model", model]), "attach", job];
    // The old parser returned only the resolved id; compare only the common output.
    const parsed = typeof store.claudeAttachArgs === "function" ? store.claudeAttachArgs(argv)?.ref ?? null
      : "attachedJob" in store && typeof store.attachedJob === "function" ? store.attachedJob(argv) : null;
    expect(parsed).toBe(job);
  }));
});
