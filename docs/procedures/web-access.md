# Reach the web app from another machine

The web server listens on loopback. For remote access, publish it with tailnet-only
`tailscale serve`, on its own or as an app-portal member. Tailnet policy controls who can reach
the app. Every request still passes the Host allowlist, and browser writes pass the write checks.

Run the server supervised on the host first. See [Run it as a service](web-run.md#run-it-as-a-service).
`<web port>` is the server's `[web] port`, which defaults to 4810.

### On its own, with `tailscale serve`

On host-b, mount the server at `/beads` on the tailnet name, and tell the server its base path:

```sh
tailscale serve --bg --set-path /beads http://127.0.0.1:<web port>
```

```toml
[web]
base_path = "/beads"

[auth]
hosts = ["127.0.0.1", "host-b.<tailnet>.ts.net"]
origins = ["https://host-b.<tailnet>.ts.net"]
dispatch_identities = ["you@example.com"]     # the tailnet logins that may dispatch
```

`tailscale serve` strips `/beads` before it proxies, so the server routes the request as `/`,
and the app shell carries `<base href="/beads/">` so every asset and API call the page makes goes
back under `/beads`. Open `https://host-b.<tailnet>.ts.net/beads/` from a device allowed by
tailnet policy. Tailscale adds the caller's tailnet identity to each request. The server records it
on browser writes and checks it against `dispatch_identities` before a dispatch.

### As an app-portal member

app-portal publishes its members on the same tailnet origin and lists them in its shell. The
`beads` row in app-portal's `apps.yaml` points `/beads` at the server's loopback upstream with
`kind: portal` and `health: /healthz`; `app-portal serve-sync` then converges the host's
`tailscale serve` rules to it, so the command above is not run by hand. The server performs the
member duties app-portal's FastAPI helper performs for its other members:

| Duty | How the server meets it |
|---|---|
| Base path | `[web] base_path = "/beads"`: routes stay unprefixed, the shell's `<base>` carries the prefix |
| App shell | Any path below the base that is not a file, `/api/` or `/healthz` gets the shell |
| `/healthz` | 200 `{"status":"ok"}` while the allowlist reads, a store is open and, while a page is open, the change feed reads every head; 503 `{"status":"unavailable"}` otherwise. The Host allowlist still applies, so `[auth] hosts` keeps `127.0.0.1` for the portal's probe |
| Headers | `Cache-Control: no-store`, `Referrer-Policy: strict-origin-when-cross-origin` and `X-Content-Type-Options: nosniff` on every reply (a hashed asset is cached instead); the Content Security Policy is set beside them |
| Manifest | The build emits `manifest.webmanifest`, scoped to the base path; the app registers no service worker, since the portal's shell owns the one service worker |

The app opens both ways: directly at `https://host-b.<tailnet>.ts.net/beads/`, and from the
portal shell's app switcher, which links to the same path.

## Check the route

From a device on the tailnet:

```sh
curl -s https://host-b.<tailnet>.ts.net/beads/healthz
```

Each answers `{"status":"ok"}` when the server is up and can read its stores. A 403 means the Host
the request carried is not on `[auth] hosts`.
