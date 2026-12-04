/**
 * The URL prefix this page is served under behind a reverse proxy (`/foo/`, Home Assistant's
 * `/api/hassio_ingress/<token>/`), read from the `<base href>` the server puts in the shell
 * (server/base-path.ts). Without one (the dev server, the hosted shell, the phone apps) it is `/`.
 *
 * The app keeps naming its own endpoints by their route (`/api/…`, `/ws`): only a transport that
 * talks to this origin turns them into addresses, through `withBase`.
 */
export function basePath(): string {
  if (typeof document === "undefined" || typeof document.querySelector !== "function") return "/";
  const href = document.querySelector<HTMLBaseElement>("base[href]")?.href;
  if (href === undefined) return "/";
  const { pathname } = new URL(href);
  return pathname.endsWith("/") ? pathname : `${pathname}/`;
}

/** A root-absolute path under the base: `/api/health` is `/foo/api/health` behind `/foo/`. Anything else is returned as it is. */
export function withBase(path: string): string {
  const base = basePath();
  return base === "/" || !path.startsWith("/") || path.startsWith("//") ? path : `${base}${path.slice(1)}`;
}

/** The pathname without the base: what the app's own routes see, `/` for the page itself. */
export function withoutBase(pathname: string): string {
  const base = basePath();
  if (base === "/") return pathname;
  if (pathname === base.slice(0, -1)) return "/";
  return pathname.startsWith(base) ? pathname.slice(base.length - 1) : pathname;
}

/** A same-origin URL for one of this server's API routes under the base; other URLs pass unchanged. */
export function routeUrl(url: URL, origin: string): URL {
  if (url.origin !== origin || !url.pathname.startsWith("/api/")) return url;
  const own = new URL(url);
  own.pathname = withBase(url.pathname);
  return own;
}

/** This page's own `/ws` socket address, under the base; another host's socket address passes unchanged. */
export function socketUrl(address: string): string {
  if (basePath() === "/" || typeof location === "undefined") return address;
  const url = new URL(address);
  if (url.host !== location.host || !url.pathname.startsWith("/ws")) return address;
  url.pathname = withBase(url.pathname);
  return url.href;
}
