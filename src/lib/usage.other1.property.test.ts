import { expect, test } from "bun:test";
import type { ProviderUsage } from "../../shared/protocol.ts";
import { fc } from "../../shared/property.test-helpers.ts";
import { isCurrent } from "./usage.ts";

test("a fresh PC recording is current regardless of how far ahead the viewer's clock is (#3789)", () => {
  // Older clients took a viewer clock here; the current client takes the status from its aged report.
  const currentAt: (record: ProviderUsage, viewerTime: number) => boolean = isCurrent;
  fc.assert(fc.property(fc.integer({ min: 0, max: 10_000_000 }), fc.integer({ min: 30, max: 1440 }), (pcSeconds, skewMinutes) => {
    const checked = pcSeconds * 1000;
    const record: ProviderUsage = {
      id: "codex", key: "codex", account: null, plan: null, windows: [], problem: null,
      checked_at: new Date(checked).toISOString(), recorded: { by: "omp", stale: false, signed_in: false },
    };
    expect(currentAt(record, checked + skewMinutes * 60_000)).toBe(currentAt(record, checked));
    expect(currentAt(record, checked)).toBe(true);
  }));
});
