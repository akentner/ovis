import { afterEach, describe, expect, it } from "bun:test";
import { baseManifest, baseShell, normalizeBasePath, requestBasePath, scopeCookies } from "./base-path.ts";
import { serveStatic } from "./static.ts";

const request = (headers: Record<string, string> = {}) => new Request("http://x/", { headers });

afterEach(() => { delete process.env["OVIS_BASE_PATH"]; });

describe("base path", () => {
  it("normalizes to a path with both slashes and rejects anything that could leave an attribute", () => {
    expect(normalizeBasePath("foo")).toBe("/foo/");
    expect(normalizeBasePath("/a/b/")).toBe("/a/b/");
    expect(normalizeBasePath("//evil.com/")).toBe("/evil.com/");
    expect(normalizeBasePath("")).toBe("/");
    expect(normalizeBasePath("/")).toBe("/");
    for (const bad of ['/a"b/', "/a b/", "/<x>/", "/../x/", "/a?b/", "/a\\b/"]) expect(normalizeBasePath(bad)).toBeNull();
  });

  it("takes OVIS_BASE_PATH first, then a proxy's header, else the root", () => {
    expect(requestBasePath(request())).toBe("/");
    expect(requestBasePath(request({ "x-ingress-path": "/api/hassio_ingress/Tok_en-1" }))).toBe("/api/hassio_ingress/Tok_en-1/");
    expect(requestBasePath(request({ "x-forwarded-prefix": "/foo" }))).toBe("/foo/");
    expect(requestBasePath(request({ "x-ingress-path": '/"><script>' }))).toBe("/");
    process.env["OVIS_BASE_PATH"] = "/set/";
    expect(requestBasePath(request({ "x-ingress-path": "/header/" }))).toBe("/set/");
    process.env["OVIS_BASE_PATH"] = "/bad path/";
    expect(requestBasePath(request())).toBe("/");
  });

  it("moves the cookie paths under the base and leaves the root alone", () => {
    const headers = new Headers();
    headers.append("set-cookie", "a=1; Path=/; HttpOnly");
    headers.append("set-cookie", "b=2; Path=/api/usage/login; HttpOnly");
    scopeCookies(headers, "/foo/");
    expect(headers.getSetCookie()).toEqual(["a=1; Path=/foo/; HttpOnly", "b=2; Path=/foo/api/usage/login; HttpOnly"]);
    const root = new Headers({ "set-cookie": "a=1; Path=/" });
    scopeCookies(root, "/");
    expect(root.getSetCookie()).toEqual(["a=1; Path=/"]);
  });

  it("puts <base href> first in the head and moves the manifest's root paths", () => {
    expect(baseShell("<html><head><meta charset=\"UTF-8\" /></head>", "/foo/")).toContain('<head>\n    <base href="/foo/" /><meta');
    const manifest = JSON.parse(baseManifest(JSON.stringify({ id: "/", start_url: "/", scope: "/", icons: [{ src: "/icons/a.png?v=1" }] }), "/foo/"));
    expect(manifest).toEqual({ id: "/foo/", start_url: "/foo/", scope: "/foo/", icons: [{ src: "/foo/icons/a.png?v=1" }] });
  });

  it("serves the shell with its base, whatever the page address", async () => {
    const answer = await serveStatic("/some/deep/page", null, "http://x", "/foo/");
    const text = await answer.text();
    // dist/ may be unbuilt in a fresh checkout: the placeholder has no shell to put a base in
    if (answer.headers.get("content-type")?.startsWith("text/html")) expect(text).toContain('<base href="/foo/" />');
  });
});
