"""Clean completed PolySpecs validation exports, never ordinary Build and Preview outputs.

Defaults to a report. Run between validation passes with no exporter writing
to these projects. Add --keep for a simulator left on an older export.
"""

from argparse import ArgumentParser
from base64 import b64decode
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


def comparison_saved(row, label):
    """Keep both recordings even when the comparison is outside tolerance."""
    data = row.get(label)
    if row.get('status') != 'different' or not isinstance(data, dict):
        return False
    sections = data.get('summary')
    if not isinstance(sections, list) or not sections:
        return False
    ends, total, misses = [], 0, 0
    for section in sections:
        if not isinstance(section, dict):
            return False
        count, missed = section.get('count'), section.get('missed')
        if type(count) is not int or type(missed) is not int or not 0 <= missed <= count:
            return False
        total += count
        misses += missed
        ends.append(total)
    if not misses or total > 4_000_000:
        return False
    for key in ('desktop', 'lens'):
        encoded = data.get(key)
        if not isinstance(encoded, str):
            return False
        try:
            raw = b64decode(encoded, validate=True)
        except ValueError:
            return False
        if (len(raw) != (2 + len(ends) + total) * 4
                or sha256(raw).hexdigest() != data.get(key + 'Sha256')
                or int.from_bytes(raw[:4], 'little') != len(ends)
                or any(int.from_bytes(raw[i:i + 4], 'little') != end
                       for i, end in zip(range(8, len(raw), 4), ends))):
            return False
    return data['desktopSha256'] != data['lensSha256']


def receipts(root, *, cache_only=False):
    # Only a successfully signed standalone export with an independent
    # simulator record can be retired while it is still the latest run.
    result = set()
    paths = list((root / 'Validation/simulator').glob('*.json'))
    # A preserved difference can release its regenerable Lens Studio cache.
    # It never authorizes retiring the export, player, or either recording.
    if cache_only:
        paths.extend((root / 'Validation/observations').glob('*.json'))
    for path in paths:
        row = metadata(path)
        if path.parent.name == 'observations' and not comparison_saved(row, path.stem):
            continue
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
    'Dockyard': None, 'Pines': None,
    'Excursion': None, 'Quarry': None, 'Tumbler': None, 'Deflector': None, 'Sounding': None,
    'Winch': None, 'Harbour': None, 'Sonar': None, 'Dredge': None, 'Scree': None,
    'Paver': None, 'Flywheel': None, 'Portage': None, 'Spinner': None, 'Mooring': None,
    'Towline': None, 'Gauntlet': None, 'Signet': None, 'Beacons': None, 'Junction': None,
    'Berth': None, 'Inkwell': None, 'Searchlight': None, 'Switchboard': None, 'Gimbal': None,
    'Belfry': None, 'Kestrel': None, 'Thimble': None, 'Wicket': None, 'Rivet': None,
    'Sconce': None, 'Keycap': None, 'Prism': None, 'Iris': None, 'Bascule': None,
    'Keystone': None, 'Sightline': None,
    'GlazeTrials': None, 'HandsetTrials': None, 'Surveyor': None,
    'WorkshopTrials': None, 'GestureTrials': None, 'ControlTrials': None,
    'MineralTrials': None, 'AtomTrials': None,
    'PanelTrials': None, 'ManagedTrials': None, 'LibraryTrials': None, 'Wisp': None,
    'Andante': None, 'Atrium': None, 'Bearing': None, 'Bubbles': None, 'Caliper': None,
    'Cartridge': None, 'Chalk': None, 'Coronet': None, 'Cutout': None, 'Daybreak': None,
    'Footing': None, 'Gauges': None, 'Glaze': None, 'Hearth': None, 'Imprint': None,
    'Keylight': None, 'Kiosk': None, 'Laces': None, 'Longbow': None, 'Marquee': None,
    'Metronome': None, 'Montage': None, 'Needle': None, 'Octave': None, 'Octets': None,
    'Overture': None, 'Panorama': None, 'Pigment': None, 'Portico': None, 'Quilt': None,
    'Quiver': None, 'Rewind': None, 'Roadster': None, 'Sextant': None, 'Stipple': None,
    'Stylus': None, 'Tandem': None, 'Touchpad': None, 'Trellis': None, 'Trident': None,
    'Turnstile': None, 'Vestige': None, 'Waybill': None,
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


def expected_player_entry(item, allowed, symbol):
    if item.is_symlink():
        return False
    if item.name == 'Project':
        return item.is_dir()
    if item.name == symbol and item.is_dir():
        # Burst sometimes leaves a symbol report beside a completed build.
        # Other contents, including additional symbol sets, need review.
        symbols = item / 'lib_burst_generated'
        text = symbols / 'lib_burst_generated.txt'
        return (direct(symbols) and direct(text) and text.is_file()
                and list(item.iterdir()) == [symbols] and list(symbols.iterdir()) == [text])
    return item.name in allowed and item.is_file()


def player_entries(path, allowed, lab, client):
    # Unity uses either the project name or the output player name for
    # the Burst report. A build with two reports still needs review.
    entries = list(path.iterdir())
    names = {name + '_BackUpThisFolder_ButDontShipItWithYourGame' for name in (lab, client)}
    reports = [item.name for item in entries if item.name in names]
    symbol = reports[0] if len(reports) == 1 else None
    return all(expected_player_entry(item, allowed, symbol) for item in entries)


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
        name = group.get('project', group['lab'])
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
                        or not player_entries(path, allowed, name, folder)):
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
                            or not player_entries(path, allowed, name, folder)):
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


# These scratch clients keep a small report and reference data for each
# attempt. A newer signed replay makes the older, generated program files
# redundant. Keep player builds, test logs, signing material and projects.
PAYLOAD_RUNS = {
    'Stations': ('Stations', 'SelectionCase'), 'Match': ('Matches',),
    'Hall': ('Hall',), 'Paddle': ('Pilot',), 'Playroom': ('Pilot', 'Campaign'),
    'Warriors': ('Pilot', 'SkinCase'), 'Carousel': ('Carousel',),
    'Room': ('Rigs',), 'Streams': ('StreamCase', 'SeekCase'),
    'Rigs': ('crew', 'drive', 'magnets', *(f'cameras{i:02d}' for i in range(20))),
}
PAYLOAD_FILES = ('PolySpecs.spk', 'methods.js', 'scene.json')


def signed_payload(path):
    report = metadata(path / 'report.json')
    archive = path / 'PolySpecs.spk'
    if (not direct(path) or not path.is_dir() or path.is_mount() or report.get('accepted') is not True
            or report.get('signatureVerified') is not True or report.get('mode') != 'Standalone'
            or not str(report.get('unity', '')).startswith('6000.7.')
            or not isinstance(report.get('scene'), str) or not report['scene']
            or not isinstance(report.get('packageId'), str) or not report['packageId'].startswith('dev.polyspecs.')
            or not direct(archive) or not archive.is_file()
            or not 0 < archive.stat().st_size <= 25_000_000 or report.get('packageBytes') != archive.stat().st_size
            or sha256(archive.read_bytes()).hexdigest() != report.get('sha256')):
        return None
    return (report['packageId'], report['scene'], report['sha256'])


def payload_pins(root, base):
    pins = set(current(base))
    # Other tools pin a secondary reference or an export in progress.
    for file in (*base.glob('*.txt'), *(root / '.work').glob('*.path')):
        if not direct(file) or not file.is_file() or file.stat().st_size > 16384:
            return {base}
        for line in file.read_text().splitlines():
            if line.strip():
                if len(line) > 1024 or '\x00' in line:
                    return {base}
                for parent in (base, base.parent, root):
                    target = (parent / line.strip()).resolve()
                    if base == target or base in target.parents:
                        pins.add(target)
    return pins


def payload_version(path):
    # Reject edited, linked or unexpected content even inside an old test.
    report = metadata(path / 'report.json')
    marker = (path / 'report.json').stat().st_mtime_ns
    stamps = []
    for name in PAYLOAD_FILES:
        file = path / name
        if not direct(file) or not file.is_file():
            return None
        info = file.stat()
        if info.st_nlink != 1 or info.st_mtime_ns > marker or not 0 < info.st_size <= 25_000_000:
            return None
        stamps.append((info.st_dev, info.st_ino, info.st_mtime_ns, info.st_size))
    scene = metadata(path / 'scene.json')
    if (scene.get('v') != 1 or scene.get('name') != report.get('scene')
            or not isinstance(scene.get('nodes'), list) or len(scene['nodes']) != report.get('objects')):
        return None
    with (path / 'methods.js').open('rb') as stream:
        if not stream.read(80).startswith(b'(function(Math,Number,Object,Array,f32){'):
            return None
    return tuple(stamps)


def compact_payloads(root, apply=False, keep=(), minutes=15, verbose=False):
    """Retire only superseded signed program files with a current Simulator receipt."""
    counts = Counter()
    verified = {(package, digest) for package, digest, _ in receipts(root)}
    cutoff = time.time() - minutes * 60
    for lab, kinds in PAYLOAD_RUNS.items():
        base = root / '.work/Unity67' / lab / 'Builds'
        if (not direct(base) or not base.is_dir() or not idle_project(base)
                or not (base.parent / 'ProjectSettings/ProjectVersion.txt').is_file()
                or any(os.path.lexists(folder / '.keep') for folder in (base, base.parent))):
            continue
        pins = payload_pins(root, base)
        current_builds = {}
        for folder in set(current(base)):
            if base not in folder.parents or len(folder.relative_to(base).parts) not in (1, 2):
                continue
            group = RUN.fullmatch(folder.relative_to(base).parts[0])
            if not group or group[1] not in kinds:
                continue
            key = signed_payload(folder)
            if key and (key[0], key[2]) in verified:
                current_builds[key[:2]] = (folder, key)
        if not current_builds:
            continue
        for run in sorted(base.iterdir()):
            match = RUN.fullmatch(run.name)
            if (not match or match[1] not in kinds or protected(run, keep) or protected(run, pins)
                    or not direct(run) or not run.is_dir() or run.is_mount() or not inventory(run, cutoff)):
                continue
            paths = [run] if (run / 'report.json').is_file() else [p for p in run.iterdir() if p.is_dir()]
            plan = []
            for path in paths:
                key = signed_payload(path)
                if not key or key[:2] not in current_builds or (key[0], key[2]) in verified:
                    continue
                replacement, fresh = current_builds[key[:2]]
                if (path / 'report.json').stat().st_mtime_ns >= (replacement / 'report.json').stat().st_mtime_ns:
                    continue
                stamps = payload_version(path)
                if not stamps:
                    continue
                size = sum(item[-1] for item in stamps)
                if verbose:
                    print(path.relative_to(root), *PAYLOAD_FILES, size)
                plan.append((path, key, stamps, replacement, fresh, size))
            if not plan:
                continue
            if apply:
                now = set(current(base))
                if (not idle_project(base) or protected(run, payload_pins(root, base))
                        or not inventory(run, cutoff) or any(
                            replacement not in now or signed_payload(replacement) != fresh or
                            signed_payload(path) != key or payload_version(path) != stamps
                            for path, key, stamps, replacement, fresh, _ in plan)):
                    continue
                for path, *_ in plan:
                    for name in PAYLOAD_FILES:
                        (path / name).unlink()
            counts.update(runs=1, files=len(PAYLOAD_FILES) * len(plan), bytes=sum(row[-1] for row in plan))
    return counts


# A closed, staged comparison sometimes keeps Unity's import indices
# after the corresponding Artifacts have been retired. Reusing an index
# without the imported files saves no work. Keep settings, assemblies,
# captures, failed build reports and the newest successful build report.
def retired_library(root, project, cutoff, keep):
    lib = project / 'Library'
    if (not direct(project / 'Temp') or not idle_project(project / 'Builds') or protected(lib, keep)
            or any(not direct(d) or not d.is_dir() or d.is_mount()
                   for d in (project, project / 'Assets', project / 'Builds', lib))
            or any(os.path.lexists(lib / d) for d in ('.keep', 'Artifacts', 'Bee', 'PackageCache'))
            or os.path.lexists(project / '.keep') or lib.stat().st_mtime > cutoff):
        return None
    return lib if pinned_player(root, project) else None


def pinned_player(root, project):
    version = project / 'ProjectSettings/ProjectVersion.txt'
    manifest = metadata(project / 'Packages/manifest.json')
    if (not isinstance(manifest, dict) or not isinstance(manifest.get('dependencies'), dict)
            or not version.is_file() or not direct(version) or version.stat().st_size > 4096
            or not version.read_bytes().startswith(b'm_EditorVersion: 6000.7.')):
        return False
    bridge_path = manifest['dependencies'].get('com.polyspecs.bridge')
    if (not isinstance(bridge_path, str) or not re.fullmatch(
            re.escape('file:' + str(root)) + r'/(?:Builds/Unity|\.work/candidate-\d{3,5})/com\.polyspecs\.bridge-\d+\.\d+\.\d+\.tgz',
            bridge_path)):
        return False

    return True


def open_previews(space):
    # Lens Studio can hold an asset in a background window without a Unity
    # project lock. Never infer that a failed handle check means "closed".
    import subprocess
    try:
        data = subprocess.check_output(['lsof', '-nP', '-Fn'], stderr=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError) as error:
        raise RuntimeError('Cannot verify closed validation projects with lsof') from error
    if not data.strip():
        raise RuntimeError('Empty handle inventory')
    prefix = b'n' + os.fsencode(space) + b'/'
    return {Path(os.fsdecode(f[1:])) for f in data.splitlines() if f.startswith(prefix)}


def preview_run(root, folder, keep, proofs, cutoff):
    project, cache = folder / 'Project', folder / 'Project/Cache'
    if (not direct(cache) or not cache.is_dir() or cache.is_mount()
            or not direct(project) or not direct(folder) or protected(folder, keep)):
        return None
    run = folder if RUN.fullmatch(folder.name) else folder.parent
    build = run.parent
    lab = build.parent
    if (not RUN.fullmatch(run.name) or build.name != 'Builds' or lab.parent != root / '.work/Unity67'
            or not idle_project(build) or not pinned_player(root, lab)
            or any(os.path.lexists(p / '.keep') for p in (lab, build, run, folder, project))
            or os.path.lexists(project / '.git') or os.path.lexists(lab / '.git')):
        return None
    scene = project / 'PolySpecs.esproj'
    editor = metadata(project / 'ls-live-instance.json')
    if (not direct(scene) or not scene.is_file() or editor.get('projectPath') != str(scene)
            or (project / 'ls-live-instance.json').stat().st_mtime > cutoff
            or scene.stat().st_mtime > cutoff or not (cache / 'PreviewSimulator').is_dir()):
        return None
    for path in cache.iterdir():
        if path.name == '.gitignore' and path.is_file() and direct(path):
            continue
        if not (path.is_dir() and direct(path) and (
                path.name in {'Textures', 'PreviewSimulator', 'TypeScript', 'Shaders', 'StudioLib'}
                or re.fullmatch('[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}', path.name))):
            return None
    report = metadata(folder / 'report.json')
    if (not str(report.get('packageId', '')).startswith('dev.polyspecs.')
            or not str(report.get('unity', '')).startswith('6000.7.')
            or not (folder / 'report.json').is_file()
            or not recorded(folder, proofs)):
        return None
    stats = inventory(cache, cutoff)
    if stats and stats[0]:
        status = cache.stat()
        return status.st_ino, status.st_mtime_ns, *stats
    return None


def compact_previews(root, apply=False, keep=(), minutes=15, verbose=False):
    """Retire only generated caches for closed, signed and replayed 6.7 clients."""
    result = Counter()
    space = root / '.work/Unity67'
    lock = root / '.work/switching-lens-editor'
    if not direct(space) or not space.is_dir() or os.path.lexists(lock):
        return result
    proofs = receipts(root, cache_only=True)
    cutoff = time.time() - minutes * 60
    plan = {}
    for pattern in ('*/Builds/*/Project/Cache', '*/Builds/*/*/Project/Cache'):
        for cache in space.glob(pattern):
            entry = preview_run(root, cache.parent.parent, keep, proofs, cutoff)
            if entry:
                plan[cache] = entry
    if apply and plan:
        if not shutil.rmtree.avoids_symlink_attacks:
            raise RuntimeError('Safe directory removal is not available on this platform')
        keep = (*keep, *open_previews(space))
        proofs = receipts(root, cache_only=True)
    for cache, entry in sorted(plan.items()):
        if apply:
            if (os.path.lexists(lock)
                    or preview_run(root, cache.parent.parent, keep, proofs, cutoff) != entry):
                continue
            shutil.rmtree(cache)
        if verbose:
            print(cache.relative_to(root), *entry[-2:])
        result.update(runs=1, files=entry[-2], bytes=entry[-1])
    return result


def retired_imports(root, project, cutoff, keep):
    lib = retired_library(root, project, cutoff, keep)
    if not lib:
        return None
    result = []
    for name in ('ArtifactDB', 'ArtifactDB-lock', 'SourceAssetDB', 'SourceAssetDB-lock'):
        path = lib / name
        if not path.is_file() or not direct(path):
            return None
        item = path.stat()
        if (item.st_mtime > cutoff or item.st_nlink != 1 or item.st_dev != lib.stat().st_dev
                or item.st_size < 4096):
            return None
        # The two Unity LMDB files have a metadata page. Locks have a
        # different header. Never match an arbitrary file by name alone.
        with path.open('rb') as stream:
            prefix = stream.read(24)
        if name.endswith('-lock'):
            if prefix[:4] != bytes.fromhex('dec0efbe') or prefix[8:12] != b'/MDB':
                return None
        elif prefix[16:] != bytes.fromhex('dec0efbe01000000'):
            return None
        result.append((path, item.st_ino, item.st_mtime_ns, item.st_size))
    return result


def build_reports(project, cutoff):
    history = project / 'Library/BuildHistory'
    if (not direct(history) or not history.is_dir() or history.is_mount()
            or os.path.lexists(history / '.keep')):
        return []
    found = []
    for path in sorted(history.iterdir(), reverse=True):
        m = re.fullmatch(r'\d{8}-\d{6}Z-([0-9a-f]{8})', path.name)
        if not m or not direct(path) or not path.is_dir() or path.is_mount():
            continue
        summary = metadata(path / 'BuildReportSummary.json')
        if not isinstance(summary, dict) or summary.get('BuildResultName') != 'Succeeded':
            continue
        guid = summary.get('BuildSessionGUID')
        if not isinstance(guid, str) or not re.fullmatch(m[1] + '[0-9a-f]{24}', guid):
            continue
        output = summary.get('OutputPath')
        if not isinstance(output, str):
            continue
        app = Path(output)
        if (app.parent.parent != project / 'Builds' or not RUN.fullmatch(app.parent.name)
                or app.suffix != '.app' or not direct(app)):
            continue
        if not found:
            found.append(None)
            continue
        required = {guid + '.buildreport', 'BuildLog.jsonl', 'BuildPlayerTEP.json', 'BuildReportSummary.json'}
        files = set(d.name for d in path.iterdir())
        if (files not in (required, required | {'ContentSizeSummary.txt'}) or os.path.lexists(app)
                or any(not d.is_file() or not direct(d) or d.stat().st_nlink != 1 for d in path.iterdir())):
            continue
        stats = inventory(path, cutoff)
        if stats:
            found.append((path, path.stat().st_ino, path.stat().st_mtime_ns, tuple(sorted(files)), *stats))
    return found[1:]


def player_cache(root, project, cutoff, keep):
    """Recognize Unity's generated scripts-only player cache. Keep every actual player."""
    lib = project / 'Library'
    folder = lib / 'PlayerDataCache'
    platform = folder / 'OSXUniversal2'
    data = platform / 'Data'
    if (not retired_library(root, project, cutoff, keep)
            or not all(direct(p) and p.is_dir() for p in (folder, platform, data))):
        return None

    # Treat any unfamiliar content, link or recent write as a reason to
    # keep the entire cache. Enumerate files explicitly before unlinking.
    allowed = {
        folder: re.compile('OSXUniversal2'),
        platform: re.compile(r'ScriptsOnlyCache\.yaml|DataBuildDirtyInfo\.json|Data'),
        data: re.compile(r'RuntimeInitializeOnLoads\.json|ScriptingAssemblies\.json|boot\.config|Resources|'
                         r'globalgamemanagers|level\d+|sharedassets\d+\.resource|'
                         r'(?:globalgamemanagers|resources|sharedassets\d+)\.assets(?:\.resS)?'),
        data / 'Resources': re.compile('unity_builtin_extra'),
    }
    device = lib.stat().st_dev
    def inspect(path):
        info = path.lstat()
        if info.st_dev != device or info.st_mtime > cutoff or not direct(path):
            return None
        if path in allowed:
            if not path.is_dir() or path.is_mount():
                return None
        elif not path.is_file() or info.st_nlink != 1:
            return None
        return path, info.st_ino, info.st_mtime_ns, info.st_size
    files, directories = [], []
    for path in allowed:
        if path.name == 'Resources' and not os.path.lexists(path):
            continue
        row = inspect(path)
        if not row:
            return None
        directories.append(row)
        for file in sorted(path.iterdir()):
            if not allowed[path].fullmatch(file.name):
                return None
            if file not in allowed:
                row = inspect(file)
                if not row:
                    return None
                files.append(row)
    summary = metadata(platform / 'DataBuildDirtyInfo.json')
    scenes = summary.get('scenes')
    names = metadata(data / 'ScriptingAssemblies.json').get('names')
    if (not isinstance(scenes, list) or not scenes
            or not all(isinstance(s, dict) and isinstance(s.get('path'), str)
                       and re.fullmatch(r'Assets/.+\.unity', s['path'])
                       and re.fullmatch('[a-f0-9]{32}', str(s.get('contentHash'))) for s in scenes)
            or not isinstance(names, list) or 'PolySpecs.dll' not in names
            or not isinstance(metadata(data / 'RuntimeInitializeOnLoads.json').get('root'), list)
            or not all(path.is_file() for path in (data / 'globalgamemanagers', data / 'level0',
                                                   platform / 'ScriptsOnlyCache.yaml'))):
        return None
    with (platform / 'ScriptsOnlyCache.yaml').open('rb') as stream:
        if stream.read(17) != b'ScriptsOnlyBuild:':
            return None
    return files, directories


def compact_player_cache(root, apply=False, keep=(), minutes=360, verbose=False):
    """Clear generated player intermediates from idle Unity 6.7 validation projects."""
    result = Counter()
    cutoff = time.time() - max(60, minutes) * 60
    for lab in sorted(set(PLAYERS) | set(PAYLOAD_RUNS) | {'Patterns', 'Tiles', 'Accessors'}):
        project = root / '.work/Unity67' / lab
        plan = player_cache(root, project, cutoff, keep)
        if not plan:
            continue
        files, directories = plan
        size = sum(item[-1] for item in files)
        if verbose:
            print(directories[0][0].relative_to(root), len(files), size)
        if apply:
            if player_cache(root, project, cutoff, keep) != plan:
                raise RuntimeError('Player cache changed during cleanup: ' + lab)
            # Never recursively remove a tree. A new file must stay in place.
            for path, inode, stamp, length in files:
                info = path.lstat()
                if (not idle_project(project / 'Builds') or not direct(path) or info.st_nlink != 1
                        or (info.st_ino, info.st_mtime_ns, info.st_size) != (inode, stamp, length)):
                    raise RuntimeError('Cache file changed during cleanup: ' + lab)
                path.unlink()
            for path, inode, *_ in reversed(directories):
                if not idle_project(project / 'Builds') or not direct(path) or path.stat().st_ino != inode:
                    raise RuntimeError('Cache directory changed during cleanup: ' + lab)
                path.rmdir()
        result.update(runs=1, files=len(files), bytes=size)
    return result


def compact_imports(root, apply=False, keep=(), minutes=15, verbose=False):
    """Clear orphaned import indices only in closed Unity 6.7 scratch clients."""
    result = Counter()
    cutoff = time.time() - max(60, minutes) * 60
    labs = set(PLAYERS) | set(PAYLOAD_RUNS)
    labs.update(Path(n).name for n in LABS if n.startswith('.work/Unity67/') and not n.endswith('Playground'))
    for lab in sorted(labs):
        project = root / '.work/Unity67' / lab
        files = retired_imports(root, project, cutoff, keep)
        if not files:
            continue
        reports = build_reports(project, cutoff)
        if verbose:
            print((project / 'Library').relative_to(root), len(files), 'indices,', len(reports), 'older build reports')
        if apply:
            if (build_reports(project, cutoff) != reports or not shutil.rmtree.avoids_symlink_attacks
                    or retired_imports(root, project, cutoff, keep) != files):
                raise RuntimeError('Scratch project changed during cleanup: ' + lab)
            for path, *_ in files:
                path.unlink()
            for path, inode, _, names, _, _ in reports:
                if not direct(path) or path.stat().st_ino != inode or not idle_project(project / 'Builds'):
                    raise RuntimeError('Scratch build report changed: ' + lab)
                for name in names:
                    (path / name).unlink()
                path.rmdir()
        result.update(runs=1, files=len(files) + sum(r[-2] for r in reports),
                      bytes=sum(f[-1] for f in files) + sum(r[-1] for r in reports))
    return result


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
    parser.add_argument('--compact-imports', action='store_true',
                        help='Clear unused import indices and older reports in closed, staged 6.7 clients.')
    parser.add_argument('--compact-payloads', action='store_true',
                        help='Only retire superseded generated payloads for labs with newer signed Simulator replays.')
    parser.add_argument('--compact-player-cache', action='store_true',
                        help='Only clear generated macOS player caches from closed Unity 6.7 validation projects.')
    parser.add_argument('--compact-preview-cache', action='store_true',
                        help='Only clear Lens Studio caches backed by a signed Unity 6.7 Simulator replay.')
    opts = parser.parse_args()
    if opts.minutes < 0 or any(not path.exists() for path in opts.keep):
        parser.error('Check the retention period and every --keep path.')
    keep = [p.resolve() for p in opts.keep]
    if opts.compact_preview_cache:
        if (opts.finish or opts.playground or opts.compact_players or opts.compact_pacing or opts.compact_scenes
                or opts.compact_payloads or opts.compact_imports or opts.compact_player_cache):
            parser.error('Use --compact-preview-cache by itself.')
        result = compact_previews(ROOT, opts.apply, keep, opts.minutes, opts.verbose)
    elif opts.compact_player_cache:
        if (opts.finish or opts.playground or opts.compact_players or opts.compact_pacing or opts.compact_scenes
                or opts.compact_payloads or opts.compact_imports):
            parser.error('Use --compact-player-cache by itself.')
        result = compact_player_cache(ROOT, opts.apply, keep, opts.minutes, opts.verbose)
    elif opts.compact_imports:
        if opts.finish or opts.playground or opts.compact_players or opts.compact_pacing or opts.compact_scenes or opts.compact_payloads:
            parser.error('Use --compact-imports by itself.')
        result = compact_imports(ROOT, opts.apply, keep, opts.minutes, opts.verbose)
    elif opts.compact_payloads:
        if opts.finish or opts.playground or opts.compact_players or opts.compact_pacing or opts.compact_scenes:
            parser.error('Use --compact-payloads by itself.')
        result = compact_payloads(ROOT, opts.apply, keep, opts.minutes, opts.verbose)
    elif opts.compact_players:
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
