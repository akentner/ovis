### Added
- Ovis can run under a path of a reverse proxy, such as `/ovis/` or Home Assistant's ingress.
  Set `OVIS_BASE_PATH`, or let the proxy send `X-Forwarded-Prefix` or `X-Ingress-Path`; the proxy
  strips the path. The page, the service worker and the cookies follow the prefix at run time.
