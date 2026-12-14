# Develop PolySpecs

Open **Playground** in Unity 6000.2.6f2 to work on the packages. Start from the [installation guide](https://polyspecs.dev/install/) for the export tools. Keep private Play to Lens projects, pairing keys, device captures and third-party project files outside the repository. See [security](SECURITY.md).

## Run the checks

From the repository root with Node.js 22.12+ and Python 3.10+ installed, run the following.

```sh
npm ci
node tools/bundle-physics.mjs
node tools/math-bindings.mjs --check
npm test
node tools/bundle-relay.mjs
npm run build:docs
npm run check:docs
```

The [CI workflow](.github/workflows/checks.yml) includes the native builds. The [validation guide](Validation/README.md) covers the Unity test suites, recorded comparisons and upstream source revisions. Match each test to the behavior you’re changing. For example, a rendering change needs a Lens Studio comparison in addition to runtime tests.

## Preview the manual

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory docs/dist
```

Open [localhost](http://127.0.0.1:8080/). The build combines the [guides](Manual), [API reference](docs/reference.mjs), [catalog](docs/catalog.mjs) and selected exported games. Edit the sources and rebuild. Publish only the checked `docs/dist` directory.

- Run `npm exec -- playwright-core install --only-shell chromium` once, then `npm run test:docs`. To use an installed Chromium, set `POLYSPECS_CHROMIUM` to its executable path. Add `-- --screenshots` to capture phone and desktop layouts under `.work/qa`.
- Run `npm run check:binding-links` to verify the Unity and Microsoft links. This optional network check visits several thousand pages and caches results for seven days. Use `-- --offline` for a local check or `-- --refresh` to revalidate.
- Run `python3 -B tools/check-archive.py` to verify anonymous GitHub downloads against the recorded SHA-256 values. The regular docs check uses the local archives.

## Keep the reference current

For C# API changes, run [ApiCatalog.cs](Validation/Editor/ApiCatalog.cs) through the Unity script runner in Playground, update [type notes](docs/reference.mjs) and rebuild. For binding changes, run `node tools/binding-links.mjs` and inspect namespace assignments and links. For gameplay changes, rebuild the Arcade scenes and review the exports before updating the browser examples.

### Publish the benchmark

1. Pin the previous release’s Git commit in the `source` field of [versions.json](docs/releases/versions.json). The `archive` field names the commit containing its frozen download.
2. Run `python3 -B tools/parity.py --history --write --all --open` from a full clone. Review [the result](Validation/parity.json). Each new pass needs an executable check against recorded evidence. Keep the v1 inputs, case definitions and weights fixed. Publish new criteria under a separate benchmark version.
3. Update the one-line [release note](Manual/Releases.md) with the score, change and next priority. Review [the current gaps](Manual/Benchmark.md). Run `python3 -B tools/parity.py --history` and the site checks.

### Archive the downloads

A published release keeps its signed-off SDK and Arcade ZIP contents. Update all package versions together for a new build. Record ZIP hashes in [the archive index](docs/releases/archives.json) and [the starter index](docs/releases/starters.json), add the title to [the version list](docs/releases/versions.json) and pin the Git commit containing the files before moving a download off the site. The current manual can change independently of the README inside a published ZIP.
