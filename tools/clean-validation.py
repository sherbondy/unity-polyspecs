"""Clean completed PolySpecs validation exports, never ordinary Build and Preview outputs.

Defaults to a report. Run between validation passes with no exporter writing
to these projects. Add --keep for a simulator left on an older export.
"""

from argparse import ArgumentParser
from collections import Counter
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import time

ROOT = Path(__file__).resolve().parents[1]
HDRP_LAB = '.work/HighDefinition/.work/CompatLab'
LABS = ('.work/SampleLab', '.work/CompatLab', HDRP_LAB, '.work/kit20/PolySpecsArcade', '.work/TwoD/Gem',
        '.work/TwoD/Harvest', '.work/Dynamics', '.work/Mechanisms',
        '.work/Unity67/World', '.work/Unity67/Playground', '.work/Unity67/SampleLab', '.work/Unity67/Mechanisms', '.work/Unity67/Dynamics',
        '.work/Unity67/Gem', '.work/Unity67/Harvest', '.work/Unity67/Bakery', '.work/Unity67/Catalog', '.work/Unity67/Levels',
        '.work/Unity67/Events', '.work/Unity67/Films', '.work/Unity67/ContactGame', '.work/Unity67/Rigs')
RUN = re.compile(r'([a-zA-Z0-9][a-zA-Z0-9_.+-]*)-[0-9a-f]{32}')
GROUPS = {'Consumer', 'Behaviour', 'Behaviours', 'Raw', 'Cue', 'Arcade', 'Glasswing', 'WindChimes', 'EchoKeys',
          'Trials', 'Diagnostics', 'Direct', 'Simulated', 'Dynamics', 'IK', 'SpriteTrials', 'Tiles', 'rally-pace'}
EXTRA = {'report.json', 'methods.js', 'scene.json', 'PolySpecs.spk', 'Licenses.txt', 'build.log',
         'reference.json', 'unity.json', 'rays.json', 'panel.json', 'wing.log.json', 'unity.bin',
         'unity.png', 'wing.png', 'chimes.png', 'echo.png', 'trials.json', 'supplemental.json', 'batches.json', 'checks.json'}
FIXTURES = re.compile(r'reference-[0-9]+\.json|frame-[0-9]+\.rgba|[\w-]+-unity\.png')


def direct(path):
    return not path.is_symlink() and path.resolve() == path


def metadata(file):
    if file.is_file() and direct(file) and file.stat().st_size <= 16_000_000:
        try:
            data = json.loads(file.read_bytes())
            if isinstance(data, dict):
                return data
        except (UnicodeError, ValueError):
            pass
    return {}


def bridge(folder, kind=None):
    data = metadata(folder / 'report.json')
    if not (str(data.get('packageId', '')).startswith('dev.polyspecs.')
            and data.get('mode') in ('Standalone', 'GeometryOnly', 'Live')
            and all(k in data for k in ('unity', 'objects', 'issues', 'sourceBytes'))):
        return False
    for item in folder.iterdir():
        if item.is_symlink():
            return False
        if item.name == 'Project' and item.is_dir():
            if not (item / 'PolySpecs.esproj').is_file() or not (item / 'Assets/Bridge.js').is_file():
                return False
        elif kind == 'Pacing' and item.name == 'timing.json' and item.is_file():
            continue
        elif kind == 'Trials' and item.name == 'reparented.json' and item.is_file():
            # Secondary reference produced by MechanismTrials.Record.
            continue
        elif not item.is_file() or (item.name not in EXTRA and not FIXTURES.fullmatch(item.name)):
            return False
    return True


def generated(path, kind):
    if not direct(path) or not path.is_dir():
        return False
    if (path / 'report.json').is_file():
        return bridge(path)
    if kind == 'TextLayout':
        # Only complete TypeTrials.cs captures. Never infer ownership
        # from a UUID or a version file on its own.
        files = {'version.json', 'text-lines.json', 'text-moves.json', 'native-quads.json',
                 'categories.json', 'styles.json', 'interaction.json', 'pointer.json'}
        return (set(p.name for p in path.iterdir()) == files and
                all(direct(path / key) and (path / key).is_file() for key in files) and
                bool(metadata(path / 'version.json').get('unity')))
    if kind in ('XR-Survey', '2D-Survey'):
        return (bool(metadata(path / 'results.json').get('unity')) and
                all(p.is_file() and not p.is_symlink() and p.suffix == '.json' for p in path.iterdir()))
    if kind == 'Harbor':
        items = list(path.iterdir())
        return bool(items) and all(
            p.name in ('practice', 'tracked') and direct(p) and p.is_dir() and bridge(p) and
            metadata(p / 'report.json').get('packageId') == 'dev.polyspecs.samples.tidebell.' + p.name
            for p in items)
    if kind == 'Surfaces':
        # AR trials use a temporary scene only. Keep the named input
        # sources in Assets and reject a run with any extra child.
        ids = {'single': 'test.placement', 'multiple': 'test.placement',
               'events': 'test.placement', 'anchors': 'test.placement',
               'cycle': 'validation.anchorcycle'}
        items = list(path.iterdir())
        return bool(items) and all(
            p.name in ids and direct(p) and p.is_dir() and bridge(p) and
            metadata(p / 'report.json').get('packageId') == 'dev.polyspecs.' + ids[p.name]
            for p in items)
    if kind == 'SpritePress':
        return ({p.name for p in path.iterdir()} == {'sprite-default', 'sprite-layers'} and
                all(direct(p) and p.is_dir() and bridge(p) and
                    metadata(p/'report.json').get('packageId') == 'dev.polyspecs.tests.spritepress'
                    for p in path.iterdir()))
    if kind not in GROUPS:
        return False
    count = 0
    for item in path.iterdir():
        if item.is_symlink():
            return False
        if item.is_dir():
            if not bridge(item, kind):
                return False
            count += 1
        elif not item.is_file() or item.name not in EXTRA:
            return False
    return count > 0


def pointers(base):
    # A pointer may name a child of a multi-scene run, or a file inside Tests.
    for directory in (base, base / 'Tests'):
        if not direct(directory):
            continue
        for link in directory.glob('latest*.txt'):
            if link.is_symlink() or not link.is_file() or link.stat().st_size > 16384:
                raise ValueError('Check the validation pointer ' + str(link))
            value = link.read_text().strip()
            if not value:
                raise ValueError('Empty validation pointer ' + str(link))
            target = Path(value)
            if target.is_absolute():
                yield link, Path(os.path.abspath(target))
                yield link, target.resolve()
            else:
                yield link, (directory / target).resolve()
                yield link, (base.parent / target).resolve()
                yield link, (base / target).resolve()


def current(base):
    return (target for _, target in pointers(base))


def receipts(root):
    # Only a successfully signed standalone export with an independent
    # simulator record can be retired while it is still the latest run.
    result = set()
    for path in (root / 'Validation/simulator').glob('*.json'):
        row = metadata(path)
        if (row.get('runner') == 'Lens Studio Simulator' and row.get('mode') == 'Standalone'
                and row.get('signatureVerified') is True and row.get('errors') == 0
                and row.get('label') == path.stem and row.get('checkpoints')):
            fields = (row.get('packageId'), row.get('packageSha256'), row.get('scriptSha256'))
            if all(isinstance(key, str) for key in fields):
                result.add(fields)
    return result


def recorded(path, proofs):
    folders = [path] if (path / 'report.json').is_file() else [p for p in path.iterdir() if p.is_dir()]
    if not folders:
        return False
    for folder in folders:
        report = metadata(folder / 'report.json')
        archive, script = folder / 'PolySpecs.spk', folder / 'Project/Assets/Bridge.js'
        if (report.get('signatureVerified') is not True or report.get('accepted') is not True
                or report.get('mode') != 'Standalone' or not archive.is_file() or not direct(archive)
                or not script.is_file() or not direct(script) or not 0 < archive.stat().st_size <= 25_000_000):
            return False
        digest = sha256(archive.read_bytes()).hexdigest()
        if digest != report.get('sha256') or (
                report['packageId'], digest, sha256(script.read_bytes()).hexdigest()) not in proofs:
            return False
    return True


def finished_links(path, base):
    # Retire only simple, absolute test pointers with an unambiguous target.
    links = set()
    for link, target in pointers(base):
        if not protected(path, [target]):
            continue
        if (not link.name.startswith('latest-') or target != Path(link.read_text().strip())
                or target.resolve() != target or path != target and path not in target.parents):
            return set()
        links.add(link)
    return links


def inventory(path, cutoff):
    count = size = 0

    def fail(exc):
        raise exc

    for top, dirs, files in os.walk(path, onerror=fail):
        parent = Path(top)
        if parent.lstat().st_mtime > cutoff:
            return None
        subdirs = set(dirs)
        simulator = parent.parts[-4:] == ('Project', 'Cache', 'PreviewSimulator', 'lib')
        for name in dirs + files:
            item = parent / name
            if name in ('.keep', '.git', '.hg'):
                return None
            stat = item.lstat()
            if stat.st_mtime > cutoff:
                return None
            if item.is_symlink():
                # Lens Studio makes file links to its dylibs. Only unlink
                # those cache entries. Never walk, stat or change a target.
                if not (simulator and name not in subdirs and
                        re.fullmatch(r'/Applications/Lens Studio\.app/Contents/Frameworks/[\w.+-]+\.dylib',
                                     os.readlink(item))):
                    return None
            elif name in subdirs:
                if item.is_mount():
                    return None
                continue
            elif not item.is_file():
                return None
            count += 1
            size += stat.st_size
    return count, size


def idle_project(base):
    # A batch exporter can be between signing a build and advancing its
    # latest pointer. Skip the whole project while the Editor owns it.
    lock = base.parent / 'Temp/UnityLockfile'
    return not lock.exists() and not lock.is_symlink()


def protected(path, pointers):
    return any(p == path or path in p.parents or p in path.parents for p in pointers)


# The paired Player and Lens tests use dedicated scratch projects. Keep
# the current build, failed experiments and all captures without a newer
# signed run that the Simulator actually exercised.
PLAYERS = {
    'Scribe': 'scribe.values', 'Sentry': 'sentry.values', 'Cutscene': 'cutscene.values',
    'Strands': 'strands.poses', 'Routes': 'routes.values', 'WindTunnel': 'wind.values',
    'Gauge': 'gauge.values', 'Hoist': 'hoist.values', 'Menus': 'menus.values',
    'Cadence': None,
    'Overlook': None, 'Waterline': None, 'Alloy': None, 'Switchback': None,
    'Keel': None, 'Ridgeline': None, 'Ravine': None, 'Crosswire': None,
    'Windbreak': None, 'Starlane': None, 'Canopy': None, 'Tincture': None,
    'Flare': None, 'Typeset': None, 'Printshop': None, 'Scoreboard': None,
    'Dockyard': None,
}


def player_build(path, label, folder, capture):
    match = RUN.fullmatch(path.name)
    if (not match or match[1] != folder or not path.is_dir() or not direct(path)
            or path.is_mount() or not capture):
        return False
    report = metadata(path / 'report.json')
    archive, sample = path / 'PolySpecs.spk', path / capture
    if (report.get('packageId') != 'dev.polyspecs.tests.' + label
            or report.get('mode') != 'Standalone' or not str(report.get('unity', '')).startswith('6000.7.')
            or report.get('signatureVerified') is not True or report.get('accepted') is not True
            or not archive.is_file() or not direct(archive) or not sample.is_file() or not direct(sample)
            or not sample.stat().st_size or not 0 < archive.stat().st_size <= 25_000_000
            or report.get('packageBytes') != archive.stat().st_size
            or sha256(archive.read_bytes()).hexdigest() != report.get('sha256')):
        return False
    return all(direct(path / name) and (path / name).is_file() for name in (
        'Project/Assets/Bridge.js', 'Project/PolySpecs.esproj', 'scene.json', 'methods.js', 'capture.log'))


def expected_player_entry(item, allowed, lab):
    if item.is_symlink():
        return False
    if item.name == 'Project':
        return item.is_dir()
    if item.name == lab + '_BackUpThisFolder_ButDontShipItWithYourGame' and item.is_dir():
        # Burst sometimes leaves a symbol report beside a completed build.
        # Other contents, including additional symbol sets, need review.
        symbols = item / 'lib_burst_generated'
        text = symbols / 'lib_burst_generated.txt'
        return (direct(symbols) and direct(text) and text.is_file()
                and list(item.iterdir()) == [symbols] and list(symbols.iterdir()) == [text])
    return item.name in allowed and item.is_file()


def compact_players(root, apply=False, keep=(), minutes=15, verbose=False):
    if apply and not shutil.rmtree.avoids_symlink_attacks:
        raise RuntimeError('This Python cannot safely remove validation directories.')
    counts = Counter()
    cutoff = time.time() - minutes * 60
    proofs = receipts(root)
    catalog = metadata(root / 'Validation/players67.json')
    if catalog.get('schema') != 1:
        raise ValueError('Check Validation/players67.json')
    for group in catalog['groups']:
        name = group['lab']
        if name not in PLAYERS:
            continue
        base = root / '.work/Unity67' / name / 'Builds'
        settings = base.parent / 'ProjectSettings/ProjectVersion.txt'
        if (not base.is_dir() or not direct(base) or not idle_project(base) or not direct(settings)
                or not settings.is_file() or not settings.read_text().startswith('m_EditorVersion: 6000.7.')):
            continue
        for label, folder in group['clients'].items():
            if not re.fullmatch('[a-z][a-z0-9]+', label) or folder.lower() != label:
                continue
            capture = PLAYERS[name] or label + '.values'
            pointer = base / ('latest-' + label + '.txt')
            if not direct(pointer) or not pointer.is_file() or pointer.stat().st_size > 16384:
                continue
            latest = Path(pointer.read_text().strip())
            if (latest.parent != base or not player_build(latest, label, folder, capture)
                    or not recorded(latest, proofs)):
                continue
            pins = list(current(base)) + list(keep)
            allowed = {'report.json', 'build.log', 'methods.js', 'scene.json', 'PolySpecs.spk',
                       'Licenses.txt', 'capture.log', capture}
            if name == 'Strands':
                allowed.add('bones.txt')
            if name == 'Cutscene':
                allowed.add('targets.txt')
            for path in sorted(base.glob(folder + '-*')):
                if (protected(path, pins) or not player_build(path, label, folder, capture)
                        or (path / 'report.json').stat().st_mtime_ns >= (latest / 'report.json').stat().st_mtime_ns
                        or not all(expected_player_entry(x, allowed, name) for x in path.iterdir())):
                    continue
                info = inventory(path, cutoff)
                if info is None:
                    continue
                if verbose:
                    print(path.relative_to(root), *info, flush=True)
                if apply:
                    if (not idle_project(base) or not direct(pointer) or Path(pointer.read_text().strip()) != latest
                            or protected(path, current(base)) or not recorded(latest, proofs)
                            or not player_build(path, label, folder, capture) or inventory(path, cutoff) != info
                            or not all(expected_player_entry(x, allowed, name) for x in path.iterdir())):
                        continue
                    shutil.rmtree(path)
                counts.update(runs=1, files=info[0], bytes=info[1])
    return counts


def compact_pacing(root, apply=False, keep=(), minutes=15, verbose=False):
    """Retire superseded LibraryPace builds only after a matching paired recording."""
    if apply and not shutil.rmtree.avoids_symlink_attacks:
        raise RuntimeError('This Python cannot safely remove validation directories.')
    counts = Counter()
    pairs = metadata(root / 'Validation/library-pairs.json')
    work = root / '.work'
    if not pairs or not direct(work) or not work.is_dir():
        return counts
    labs = [root] + [p for p in work.iterdir() if re.fullmatch(r'compat[0-9]{2,4}', p.name) and direct(p)]
    cutoff = time.time() - minutes * 60
    for lab in labs:
        base = lab / '.work/CompatLab/Builds'
        if (not direct(base) or not base.is_dir() or not idle_project(base)
                or not (base.parent / 'ProjectSettings/ProjectVersion.txt').is_file()):
            continue
        pins = list(current(base))
        for path in sorted(base.glob('Pacing-*')):
            if (not re.fullmatch('Pacing-[a-f0-9]{32}', path.name) or not direct(path) or path.is_mount()
                    or not path.is_dir() or protected(path, keep) or protected(path, pins)):
                continue
            timing = metadata(path / 'timing.json')
            key = timing.get('id')
            if not isinstance(key, str) or not re.fullmatch('[a-z0-9]{1,32}', key):
                continue
            try:
                proof = pairs[key][0]['measure']
                ref = proof['comparison']
                trace = ref['sources']['Interop/LibraryPace.js']
            except (KeyError, TypeError, IndexError):
                continue
            stamp = 'pace' + key
            package = 'dev.polyspecs.tests.' + stamp
            pointer = base / ('latest-' + stamp + '.txt')
            spk = path / 'PolySpecs.spk'

            def complete():
                if (not idle_project(base) or not direct(path) or path.is_mount()
                        or not direct(pointer) or not pointer.is_file() or pointer.stat().st_size > 16384
                        or not bridge(path, 'Pacing') or not direct(spk) or not spk.is_file()):
                    return False
                latest = Path(pointer.read_text().strip())
                if (latest == path or latest.parent != base or not re.fullmatch('Pacing-[a-f0-9]{32}', latest.name)
                        or not direct(latest) or not latest.is_dir()):
                    return False
                current_report = metadata(latest / 'report.json')
                current_spk = latest / 'PolySpecs.spk'
                if (not direct(current_spk) or not current_spk.is_file() or not 0 < current_spk.stat().st_size <= 25_000_000
                        or current_report.get('accepted') is not True or current_report.get('signatureVerified') is not True
                        or sha256(current_spk.read_bytes()).hexdigest() != current_report.get('sha256')):
                    return False
                report = metadata(path / 'report.json')
                return (current_report.get('packageId') == package == report.get('packageId') == proof.get('packageId')
                        and proof.get('runner') == 'Lens Studio Simulator' and proof.get('signatureVerified') is True
                        and proof.get('packageSha256') == current_report.get('sha256')
                        and re.fullmatch('[a-f0-9]{64}', str(current_report.get('sha256')))
                        and report.get('accepted') is True and report.get('signatureVerified') is True
                        and report.get('mode') == 'Standalone' and report.get('unity') == proof.get('unity')
                        and metadata(path / 'timing.json') == timing
                        and timing.get('trace') == trace and timing.get('source') == ref.get('sceneSha256')
                        and timing.get('preparedSha256') == ref.get('preparedSha256')
                        and timing.get('preparedSceneCount') == ref.get('preparedSceneCount')
                        and all(re.fullmatch('[a-f0-9]{64}', str(timing.get(k))) for k in ('source', 'trace', 'preparedSha256'))
                        and timing.get('objects') == report.get('objects') and timing.get('methods') == report.get('methods')
                        and 0 < spk.stat().st_size <= 25_000_000
                        and spk.stat().st_size == report.get('packageBytes') == timing.get('packageBytes')
                        and sha256(spk.read_bytes()).hexdigest() == report.get('sha256') == timing.get('sha256'))

            info = inventory(path, cutoff)
            if not info or not complete():
                continue
            if verbose:
                print(path.relative_to(root), *info)
            if apply:
                if (not complete() or inventory(path, cutoff) != info or not idle_project(base)
                        or protected(path, current(base))):
                    continue
                shutil.rmtree(path)
            counts.update(runs=1, files=info[0], bytes=info[1])
    return counts


def compact_scenes(root, apply=False, keep=(), minutes=15, verbose=False):
    """Remove only verified scene exports with a separate byte-identical audit report.

    The original Unity trace, the private compiler inventory, the scene and
    its public Simulator receipt remain available after this operation.
    """
    total = Counter()
    for lab in ('.work/CompatLab', HDRP_LAB):
        total.update(compact_lab(root, lab, apply, keep, minutes, verbose))
    return total


def compact_lab(root, lab, apply, keep, minutes, verbose):
    if lab not in ('.work/CompatLab', HDRP_LAB):
        raise ValueError('Unknown original-scene lab')
    base = root / lab / 'Builds'
    counts = Counter()
    if not direct(base) or not idle_project(base) or not (base.parent / 'ProjectSettings/ProjectVersion.txt').is_file():
        return counts
    if apply and not shutil.rmtree.avoids_symlink_attacks:
        raise RuntimeError('This Python cannot safely remove validation directories.')
    known = metadata(root / 'Validation/Packages/scenes.json')
    catalog = {key: name for group in known.values() for key, name in group.items()}
    if lab == HDRP_LAB:
        profiles = metadata(root / 'Validation/Packages/environments.json')
        if profiles.get('package') != 'com.unity.render-pipelines.high-definition':
            return counts
        # Additional pairs are stored outside the fixed scene denominator.
        for item in metadata(root / 'Validation/package-survey.json').get('supplemental', []):
            entry = item.get('player', {})
            if isinstance(entry.get('id'), str) and isinstance(entry.get('name'), str):
                catalog[entry['id']] = entry['name']
        names = {row.get('id') for row in profiles.get('scenes', [])}
        catalog = {k: v for k, v in catalog.items() if k in names}
    proofs = receipts(root)
    cutoff = time.time() - minutes * 60
    for mode, folder in [('source', 'PackageAudit'), ('render', 'PlayerAudit')]:
        for key, name in catalog.items():
            if not re.fullmatch('[a-z0-9]{1,32}', key):
                continue
            stamp = mode + key
            pointer = base / ('latest-' + stamp + '.txt')
            if not pointer.is_file() or not direct(pointer) or pointer.stat().st_size > 16384:
                continue
            path = Path(pointer.read_text().strip())
            if path.parent != base or not re.fullmatch('Integration-[a-f0-9]{32}', path.name):
                continue
            if not generated(path, 'Integration') or path.is_mount() or protected(path, keep):
                continue
            def complete():
                audit = base / folder
                report = metadata(path/'report.json')
                archive = audit/(key+'.json')
                summary = metadata(audit/(key+'.summary'))
                trace = metadata(audit/(key+'.play'))
                proof = metadata(root/'Validation/simulator'/(mode+'-'+key+'.json'))
                return (report.get('packageId') == 'dev.polyspecs.tests.'+stamp == proof.get('packageId')
                        and report.get('sha256') == proof.get('packageSha256')
                        and direct(archive) and archive.is_file() and archive.read_bytes() == (path/'report.json').read_bytes()
                        and summary.get('id') == key and summary.get('scene') == name
                        and summary.get('accepted') is True and summary.get('signatureVerified') is True
                        and trace.get('frames') == 60 and trace.get('runner') == ('Player' if mode == 'render' else 'Play Mode')
                        and trace.get('source') == summary.get('source') == proof.get('playback', {}).get('sourceSha256')
                        and re.fullmatch('[a-f0-9]{64}', summary.get('source') or '')
                        and recorded(path, proofs) and finished_links(path, base) == {pointer})
            info = inventory(path, cutoff)
            if not info or not complete():
                continue
            if verbose:
                print(mode+'-'+key, *info)
            if apply:
                if (not direct(path) or path.is_mount() or inventory(path, cutoff) != info or not complete()):
                    continue
                shutil.rmtree(path)
                if direct(pointer) and Path(pointer.read_text().strip()) == path:
                    pointer.unlink()
            counts.update(runs=1, files=info[0], bytes=info[1])
    return counts


def clean(root, apply=False, playground=False, keep=(), minutes=15, verbose=False, finish=False):
    if apply and not shutil.rmtree.avoids_symlink_attacks:
        raise RuntimeError('This Python cannot safely remove validation directories.')
    total = Counter()
    proofs = receipts(root) if finish else set()
    cutoff = time.time() - minutes * 60
    for lab in LABS + (('Playground',) if playground else ()):
        base = root / lab / 'Builds'
        if not direct(base) or not base.is_dir() or not idle_project(base) or not (base.parent / 'ProjectSettings/ProjectVersion.txt').is_file():
            continue
        counts = Counter()
        pins = list(current(base))
        for directory in (base, base / 'Tests'):
            if not direct(directory) or not directory.is_dir():
                continue
            for path in sorted(directory.iterdir()):
                run = RUN.fullmatch(path.name)
                if not run or not direct(path) or path.is_mount():
                    continue
                pinned = protected(path, pins)
                if protected(path, keep) or (pinned and not finish):
                    counts['kept'] += 1
                    continue
                if not generated(path, run[1]):
                    continue
                info = inventory(path, cutoff)
                if info is None:
                    continue
                links = set()
                if pinned:
                    if (lab == 'Playground' and directory != base / 'Tests') or not recorded(path, proofs):
                        counts['kept'] += 1
                        continue
                    links = finished_links(path, base)
                    if not links:
                        counts['kept'] += 1
                        continue
                files, size = info
                if verbose:
                    print(path.relative_to(root), files, size, *(link.name for link in sorted(links)))
                if apply:
                    # The run may have become current during a long scan.
                    if not direct(path) or path.is_mount():
                        continue
                    if links:
                        if finished_links(path, base) != links or not recorded(path, proofs):
                            continue
                    elif protected(path, current(base)):
                        continue
                    shutil.rmtree(path)
                    for link in links:
                        target = Path(link.read_text().strip())
                        if target == path or path in target.parents:
                            link.unlink()
                if links:
                    counts['retired'] += 1
                counts.update(runs=1, files=files, bytes=size)
        print(lab, dict(counts), flush=True)
        total.update(counts)
    return total


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='Remove matching superseded test runs.')
    parser.add_argument('--playground', action='store_true', help='Include generated Playground validation runs.')
    parser.add_argument('--keep', type=Path, action='append', default=[], help='Protect an additional run, project or file.')
    parser.add_argument('--minutes', type=int, default=15, help='Skip anything changed in the last N minutes.')
    parser.add_argument('--verbose', action='store_true')
    parser.add_argument('--finish', action='store_true', help='Also retire latest lab runs with matching published package and script hashes.')
    parser.add_argument('--compact-players', action='store_true',
                        help='Only retire superseded paired exports backed by a fresh signed Simulator replay.')
    parser.add_argument('--compact-scenes', action='store_true',
                        help='Only retire signed original-scene runs with separate reports and matching Simulator evidence.')
    parser.add_argument('--compact-pacing', action='store_true',
                        help='Only retire superseded signed LibraryPace tests with a matching paired recording.')
    opts = parser.parse_args()
    if opts.minutes < 0 or any(not path.exists() for path in opts.keep):
        parser.error('Check the retention period and every --keep path.')
    keep = [p.resolve() for p in opts.keep]
    if opts.compact_players:
        if opts.finish or opts.playground or opts.compact_pacing or opts.compact_scenes:
            parser.error('Use --compact-players by itself.')
        result = compact_players(ROOT, opts.apply, keep, opts.minutes, opts.verbose)
    elif opts.compact_pacing:
        if opts.finish or opts.playground or opts.compact_scenes:
            parser.error('Use --compact-pacing by itself.')
        result = compact_pacing(ROOT, opts.apply, keep, opts.minutes, opts.verbose)
    elif opts.compact_scenes:
        if opts.finish or opts.playground:
            parser.error('Use --compact-scenes by itself.')
        result = compact_scenes(ROOT, opts.apply, keep, opts.minutes, opts.verbose)
    else:
        result = clean(ROOT, opts.apply, opts.playground, keep, opts.minutes, opts.verbose, opts.finish)
    print('Removed' if opts.apply else 'Would remove', result['runs'], 'runs,', result['files'],
          'files,', result['bytes'], 'bytes')
