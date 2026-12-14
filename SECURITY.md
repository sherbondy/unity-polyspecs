# Development security

PolySpecs is an experimental local developer tool. Treat a Unity project, Editor script, Lens extension, generated method table and native binary as executable code. Inspect new sources before opening them. Run untrusted project surveys in isolation. The upstream survey reads sparse files. A separate explicit step stages reviewed behaviours into a disposable Unity project.

## Standalone web requests

Network reads through [UnityWebRequest](https://polyspecs.dev/requests/) require an explicit list of HTTPS origins. All scripts in a build share that list. Treat URLs, paths, query strings and request headers as visible to the receiving service. Use public read-only data, keep credentials out of the package and avoid sending device or tracking data.

The list controls PolySpecs web requests. Custom Lens scripts and third-party integrations can call platform APIs independently. Review them and the final Lens permissions before sharing the project.

## Pairing data

- Keep live hosts, generated Lens projects, reports, logs, signing keys and Lens Studio automation configuration in private storage. A host embeds the connection endpoint and a credential. Builds are ignored by default. Never publish a host as a sample Lens.
- Loopback and Wi-Fi use development networking. Restrict listening addresses and firewall access to trusted devices. The Wi-Fi profile uses a random shared key, fresh challenges, HKDF-SHA256 and separate XChaCha20-Poly1305 traffic keys. This protocol has no independent audit. The relay and both endpoints can see scene and input data.
- A WSS tunnel is a temporary public route to the **device-only** listener on 127.0.0.1 port 7569. The provider sees traffic metadata. Application frames remain encrypted between the Lens and the local relay. Keep port 7568 local, stop the tunnel before releasing its port and forget the keys. Client counts are self-reported diagnostics and provide no identity proof.
- A separate WSS relay server is a trusted endpoint. Use TLS with valid certificates and independent high-entropy credentials. The Editor can forget a remote key locally. Revocation requires rotating the server credentials too.
- Live traffic can include geometry, material and UI data, hand poses, world hits and named messages. Use synthetic input for shared traces. Keep user recordings, session URLs, keys and tracking data out of issue reports.
- Live XR text input is off by default. Enable it only for non-sensitive UI tests. Keyboard requests are routed to the client whose XRI pointer pressed the field. All clients in the session can still see visible text and other scene data. A password mask does not protect information copied into a label, script, asset, message or log.
- **Stop** preserves the session for reconnecting. **Forget keys** clears local pairing credentials. Delete the host files and remove the development Lens when finished. Build a standalone Lens for distribution.

## Artifact verification

The builder verifies the final SPK bytes against their embedded signature. Verify the publisher separately. Use your own signing identity and verify the final package after any change. Check platform permissions and release criteria in Lens Studio. The default size check alone gives no distribution or performance guarantee.

## Reporting

Report sensitive issues privately to the repository owner, using GitHub private vulnerability reporting where available. Share the affected version, platform and a minimal sanitized reproduction. Do not send secret material or personal captures.
