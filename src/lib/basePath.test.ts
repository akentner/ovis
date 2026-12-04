import { afterEach, describe, expect, it } from "bun:test";
import { basePath, routeUrl, socketUrl, withBase, withoutBase } from "./basePath.ts";

const globals = globalThis as unknown as { document?: unknown; location?: unknown };

function pageUnder(href: string | null): void {
  globals.document = { querySelector: () => (href === null ? null : { href }) };
  globals.location = { host: "pc.example", origin: "https://pc.example" };
}

afterEach(() => { delete globals.document; delete globals.location; });

describe("base path", () => {
  it("is the root without a <base>", () => {
    pageUnder(null);
    expect(basePath()).toBe("/");
    expect(withBase("/api/health")).toBe("/api/health");
    expect(withoutBase("/callback")).toBe("/callback");
  });

  it("prefixes routes and strips the prefix again", () => {
    pageUnder("https://pc.example/api/hassio_ingress/t/");
    expect(basePath()).toBe("/api/hassio_ingress/t/");
    expect(withBase("/icons/a.png?v=1")).toBe("/api/hassio_ingress/t/icons/a.png?v=1");
    expect(withBase("relative")).toBe("relative");
    expect(withBase("//other.example/x")).toBe("//other.example/x");
    expect(withoutBase("/api/hassio_ingress/t/callback")).toBe("/callback");
    expect(withoutBase("/api/hassio_ingress/t")).toBe("/");
  });

  it("moves only this origin's API urls and this host's /ws", () => {
    pageUnder("https://pc.example/foo/");
    expect(routeUrl(new URL("https://pc.example/api/x?a=1"), "https://pc.example").href).toBe("https://pc.example/foo/api/x?a=1");
    expect(routeUrl(new URL("https://other.example/api/x"), "https://pc.example").href).toBe("https://other.example/api/x");
    expect(socketUrl("wss://pc.example/ws?machine_id=local")).toBe("wss://pc.example/foo/ws?machine_id=local");
    expect(socketUrl("wss://relay.example/ws")).toBe("wss://relay.example/ws");
  });
});
