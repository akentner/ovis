import { expect, test } from "bun:test";
import { fc } from "../../shared/property.test-helpers.ts";
import { formatBytes } from "./bridgeProgress.ts";

test("a displayed size below ten MiB reconstructs the original within half a tenth of a MiB (#670)", () => {
  const mib = 1024 * 1024;
  fc.assert(fc.property(fc.integer({ min: mib, max: 10 * mib - 1 }), (bytes) => {
    const [magnitude, unit] = formatBytes(bytes).split(" ");
    expect(unit).toBe("MB");
    expect(Math.abs(Number(magnitude) * mib - bytes)).toBeLessThanOrEqual(mib / 20);
  }));
});
