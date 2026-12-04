/**
 * The URL prefix a reverse proxy serves this app under (`/foo/`, or Home Assistant's
 * `/api/hassio_ingress/<token>/`). The proxy strips it before the request reaches the server, so no route
 * changes; the server only needs to know it to tell the page (`<base href>`), and to scope the cookies it sets.
 *
 * `OVIS_BASE_PATH` wins when set. Otherwise a proxy states it per request: `X-Ingress-Path` (Home Assistant)
 * or `X-Forwarded-Prefix`. A header value goes into the page, so only plain path segments pass; anything
 * else is ignored and the app runs at `/`.
 */

const SEGMENT = /^[A-Za-z0-9._~-]+$/;

/** `foo`, `/foo` and `/foo/` all become `/foo/`; the empty string and `/` become `/`; anything unsafe is null. */
export function normalizeBasePath(raw: string | null | undefined): string | null {
  const text = raw?.trim() ?? "";
  if (text === "" || text === "/") return "/";
  const segments = text.split("/").filter((segment) => segment !== "");
  if (!segments.every((segment) => SEGMENT.test(segment) && segment !== "." && segment !== "..")) return null;
  return `/${segments.join("/")}/`;
}

export function requestBasePath(request: Request): string {
  const configured = process.env["OVIS_BASE_PATH"];
  if (configured !== undefined && configured.trim() !== "") return normalizeBasePath(configured) ?? "/";
  for (const name of ["x-ingress-path", "x-forwarded-prefix"]) {
    const base = normalizeBasePath(request.headers.get(name));
    if (base !== null && base !== "/") return base;
  }
  return "/";
}

/** Moves every `Path=` of the Set-Cookie headers under `base`, in place: a cookie stays out of the proxy's other apps. */
export function scopeCookies(headers: Headers, base: string): void {
  if (base === "/") return;
  const cookies = headers.getSetCookie();
  if (cookies.length === 0) return;
  headers.delete("set-cookie");
  const prefix = base.slice(0, -1);
  for (const cookie of cookies) headers.append("set-cookie", cookie.replace(/(;\s*Path=)(\/[^;]*)/i, (_, name: string, path: string) => `${name}${prefix}${path}`));
}

/** The shell with `<base href>` first in `<head>`, so the build's relative URLs resolve under the prefix from any page address. */
export function baseShell(html: string, base: string): string {
  return html.replace(/<head>/i, () => `<head>\n    <base href="${base}" />`);
}

/** The manifest with its root-absolute `id`, `start_url`, `scope` and icon URLs moved under `base`. */
export function baseManifest(text: string, base: string): string {
  if (base === "/") return text;
  const under = (url: unknown): unknown => typeof url === "string" && url.startsWith("/") ? `${base}${url.slice(1)}` : url;
  const manifest = JSON.parse(text) as Record<string, unknown>;
  for (const key of ["id", "start_url", "scope"]) if (key in manifest) manifest[key] = under(manifest[key]);
  if (Array.isArray(manifest["icons"])) manifest["icons"] = manifest["icons"].map((icon: Record<string, unknown>) => ({ ...icon, src: under(icon["src"]) }));
  return JSON.stringify(manifest, null, 2);
}
