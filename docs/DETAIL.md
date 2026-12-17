# Desktop remote connection

Use a browser to access an existing Windows DSH Desktop instance without starting a separate Web profile. The native Remote connection page shows access addresses, QR sign-in, pairing requests, and the official device directory. A separate card configures private access and optional startup restoration.

**Minimum DSH Desktop version:** 0.3.0-rc.1 (`engines.dsh: >=0.3.0-rc.1`, no upper bound). A matching version is not a guarantee that future host versions have been tested. Paste `github:code-new-bie/dsh-desktop-web-bridge` in **Plugins → Add plugin**, then open **Settings → Remote connection**.

Private access is off by default and binds only to a selected private IPv4 address. HTTPS requires trusting the exported certificate. HTTP needs no certificate but does not encrypt the traffic. Both use DSH device pairing or a short-lived, one-use login invitation. The plugin never provides the host's startup token. Do not expose the listener to the public internet.

[Installation in Chinese](https://github.com/code-new-bie/dsh-desktop-web-bridge#readme) · [Validation](VALIDATION.md)
