# Develop PolySpecs

Open **Playground** in Unity 6.7 LTS (6000.7.1f1) to work on the packages. Start from the [installation guide](https://polyspecs.dev/install/) for the export tools. Keep private Play to Lens projects, pairing keys, device captures and third-party project files outside the repository. See [security](SECURITY.md).

## Run the checks

For the **Playground** Play Mode suite, choose **Window / TextMeshPro / Import TMP Essential Resources** once. The choice and focus tests use Unity’s TMP controls. Keep these files local. They come from Unity’s uGUI package and are excluded from the Arcade download.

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

### Test native 2D physics

The normal suite checks the script solver. With CMake, a C++20 compiler, Git and Node development headers installed, run the same mechanics on the native driver.

```sh
headers="$(node -p 'require("node:path").resolve(process.execPath,"../../include/node")')"
test -f "$headers/node_api.h"
python3 -B Playground/Packages/com.polyspecs.bridge/Native~/build-planar.py \
  .work/planar-sdk --targets host --node-include "$headers" --jobs 3
npm run test:planar
```

Use the path to your Node include directory if your headers are installed separately. The build fetches the pinned Box2D source, applies the same solver changes as the Lens build and runs CTest. The [comparison procedure](Validation/README.md#physicsexamples2d) covers independent Unity captures. Use the [frame recordings](Manual/Performance.md#compare-simulator-runs) to check the actual cost in the Simulator.

## Preview the manual

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory docs/dist
```

Open [localhost](http://127.0.0.1:8080/). The build combines the [guides](Manual), [API reference](docs/reference.mjs), [catalog](docs/catalog.mjs) and selected exported games. Edit the sources and rebuild. GitHub Pages stages the checked `docs/dist` directory for [publication](#publish-the-website).

- Run `npm exec -- playwright-core install --only-shell chromium` once, then `npm run test:docs`. To use an installed Chromium, set `POLYSPECS_CHROMIUM` to its executable path. Add `-- --screenshots` to capture phone and desktop layouts under `.work/qa`.
- Run `npm run check:binding-links` to verify the Unity and Microsoft links. This optional network check visits several thousand pages and caches results for seven days. Use `-- --offline` for a local check or `-- --refresh` to revalidate.
- Run `python3 -B tools/check-archive.py` to verify anonymous GitHub downloads against the recorded SHA-256 values. The regular docs check uses the local archives.

## Keep the reference current

For C# API changes, run [ApiCatalog.cs](Validation/Editor/ApiCatalog.cs) through the Unity script runner in Playground, update [type notes](docs/reference.mjs) and rebuild. For binding changes, run `node tools/binding-links.mjs` and inspect namespace assignments and links. For gameplay changes, rebuild the Arcade scenes and review the exports before updating the browser examples.

### Publish the benchmark

1. Pin the previous release’s Git commit in the `source` field of [versions.json](docs/releases/versions.json). The `archive` field names the commit containing its frozen download.
2. Run `python3 -B tools/parity.py --history --write --all --open` from a full clone. Review [the result](Validation/parity.json). Each new pass needs an executable check against recorded evidence. Keep the v1 inputs, case definitions and weights fixed. Publish new criteria under a separate benchmark version.
3. After rebuilding the package survey, run `npm run release:summary` to update the [release note](Manual/Releases.md). Confirm the workflow score, both scene references, open priorities and test scope. Review [the current gaps](Manual/Benchmark.md). Run the [release checks](#bound-temporary-storage).
4. After the documentation checks, run `npm run test:manual` to extract the offline manual in temporary storage and run the browser tests. Run `npm run package:manual` to write the verified ZIP under `Builds/Manual`. Include that ZIP in the release checksums alongside the SDK, Arcade and all three tarballs. Its archive page loads the current release locally and links to older SDK ZIPs on GitHub.

### Publish the website

GitHub Pages builds the public manual from a [stable release](https://github.com/sherbondy/unity-polyspecs/releases/latest). Keep **Settings → Pages → Source** set to **GitHub Actions**. The `github-pages` environment allows the `main` branch and `v*.*.*` tags.

1. Build and check the manual, then run `npm run test:pages` with the same Chrome setup as `test:docs`. This checks project URLs, search, namespace links, interactive reports and download verification in a disposable directory.
2. Tag the tested commit on `main` as `vX.Y.Z`. Attach the SDK, Arcade, three Unity packages, offline manual and checksums to the draft release. Publish it as the latest stable release using GitHub or `gh`. Pushes, pull requests and prereleases leave the public site unchanged.
3. Check **Actions → Publish documentation**. The [workflow](.github/workflows/pages.yml) builds from the release tag, compares all five install downloads against GitHub’s sizes and SHA-256 digests, and deploys only the checked manual. The **verify** job checks the published pages, search index and downloads over HTTPS against that same build. If it fails, check the listed URLs and the Pages domain settings. The deployment may already be live.

For a documentation correction, a domain change or a retry, choose **Run workflow → main** or run `gh workflow run pages.yml --ref main`. The current branch must still match the latest stable SDK and Arcade downloads. Use this manual trigger if another workflow publishes the release with its built-in GitHub token.

GitHub supplies the base path for each deployment. Set the custom domain in **Settings → Pages**, then rerun publishing before changing DNS. The [GitHub custom domain guide](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) covers DNS and HTTPS. Keep DNS records for email intact. To revert to the project URL, move DNS away from Pages before removing the custom domain and rebuilding.

### Choose a playable test

Use a real interaction with a clear outcome, such as a swap that spends one move or a handoff that changes the score. Aim for at least **30 fps in the SPECS Simulator**. Start with a short replay. Use one Simulator session, capture startup separately and measure the same interaction before and after a change. Report elapsed time, frame count, mean fps, the 95th percentile frame interval and time in the bridge. [Record and inspect frame intervals](Manual/Performance.md) with the signed build.

If a game falls well below the target, keep its original project and a reproducible performance case. Move routine checks to a smaller game that exercises the same engine behavior. Profile the expensive step before attempting a full playthrough again. Keep the original game's result open until it passes its own checks. Report functional results, Simulator timing and measurements on glasses separately.

### Check real dependencies

Use the [third-party comparison procedure](Validation/README.md#library-and-http-comparisons). Keep package namespaces and assets in the private lab or the tests that call their public APIs. Implement the missing language, Unity or platform behavior once in the bridge. Reproduce the failure without that dependency where possible. Add the focused regression and rerun the original scene. A clean compile, launch or method count alone cannot establish compatibility.

### Bound temporary storage

Finish exports and close older previews before checking a release. `npm run release:space` reports the number, file count and size of superseded validation runs. Add `-- --minutes 0` to include just-completed runs, or `-- --verbose` to inspect paths.

For individual trials, use `npm run release:trial -- <command> [args...]`. Put extracted kits, one-off builds, logs and captures under `POLYSPECS_SCRATCH` inside that command. The folder is private to the pass and is removed when the command exits, including on failure. Finish child processes before returning and save the measurements you need outside the folder. For example, test the package builder without keeping its tarballs on disk.

```sh
npm run release:trial -- sh -c 'python3 -B tools/pack.py --output "$POLYSPECS_SCRATCH/kit"'
```

For a clean import test, run `npm run build:docs`, then `npm run release:kit -- <command> [args...]`. It verifies both current downloads, checks all three package versions and extracts one private copy of each. The command receives the project in `POLYSPECS_ARCADE` and the three installer tarballs in `POLYSPECS_SDK`. Keep any Unity processes synchronous and close them before the command exits. Use these paths only with disposable projects. The entire trial directory, including any Unity Library inside it, is removed on exit, including after a failed check.

```sh
npm run release:kit -- sh -ec 'test -f "$POLYSPECS_ARCADE/ProjectSettings/ProjectVersion.txt" && cd "$POLYSPECS_SDK" && shasum -a 256 -c SHA256SUMS'
```

Run `npm run release:check` between candidates. It checks historical scores, runs the tests, builds the packages and validates the manual. It uses a disposable temporary directory and removes superseded test exports on entry and exit, including on a failed check. The manual builds beside `docs/dist` and replaces it only after generation succeeds.

- **Keep a run.** The cleaner preserves the runs targeted by `Builds/latest-*.txt`, including a pointer to a nested scene. To protect another preview, create a `.keep` file inside the export or pass `npm run release:check -- --keep <project-path>`. Close other previews first.
- **Clean between lab runs.** Use `npm run release:space -- --apply` after reviewing the list. This standalone command skips changes from the last 15 minutes. The release command includes completed runs of any age. The cleaner targets GUID-named validation exports in the listed private labs and Playground. It leaves authoring projects and the normal Build and Preview output alone.
- **Between scene batches.** Use `python3 -B tools/clean-validation.py --compact-scenes` for the original scene exports. Pass `--keep <active export directory>` for the current Simulator project. Add `--apply` after reviewing. This checks the signed package, scene evidence and archived Unity report before retiring a completed export. Keep the measurement records for the inventory.
- **Finish the release.** Verify downloads and the published manual, then close temporary Unity and Simulator projects. Run `npm run release:finish -- --verbose` to preview the final cleanup. In addition to superseded exports it can retire the latest test runs in the private labs and `Playground/Builds/Tests` when every signed package and bridge script matches a successful Simulator report. That includes deleting their `latest-*.txt` pointers. Mark anything you still need with `.keep` or `--keep`. Run `npm run release:finish -- --apply` with those same exclusions after review.
- **Review remaining scratch files.** Remove disposable extraction directories, closed lab caches and upload archives. Keep reports, pinned release archives and sources for any later measurements. Check Unity package references before retiring local tarballs.

### Archive the downloads

A published release keeps its signed-off SDK and Arcade ZIP contents. Update all package versions together for a new build. Record ZIP hashes in [the archive index](docs/releases/archives.json) and [the starter index](docs/releases/starters.json), add the title to [the version list](docs/releases/versions.json) and pin the Git commit containing the files before moving a download off the site. The current manual can change independently of the README inside a published ZIP.
