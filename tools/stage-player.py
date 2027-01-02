"""Create a clean Unity 6.7 player lab with the same inputs as the public comparisons."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import runpy
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SDK = 'com.polyspecs.bridge'
UPSTREAM = {'Pines': 'pines', 'Ridgeline': 'ridgeline', 'Ravine': 'ravine', 'Crosswire': 'crosswire', 'Starlane': 'starlane', 'Canopy': 'canopy', 'Tincture': 'tincture', 'Switchback': 'switchback', 'Waterline': 'waterline', 'Cutscene': 'cutscene', 'Routes': 'routes', 'Sentry': 'sentry', 'Strands': 'animation-jobs'}
EXTRA = {
    'Cutscene': {'timeline': '6.7.0', 'shadergraph': '17.7.0', 'render-pipelines.universal': '17.7.0'},
    'Routes': {'ai.navigation': '2.0.17', 'shadergraph': '17.7.0'},
    'Sentry': {'xr.legacyinputhelpers': '2.1.11'},
    'Strands': {},
    'Switchback': {},
    'Ridgeline': {'cinemachine': '6.7.0', 'render-pipelines.universal': '17.7.0'},
    'Alloy': {},
    'Ravine': {},
    'Crosswire': {},
    'Starlane': {'addressables': '4.2.0'},
    'Canopy': {'addressables': '4.2.0'},
    'Tincture': {},
    'Flare': {},
    'Typeset': {},
    'Printshop': {},
    'Scoreboard': {},
    'Dockyard': {},
    'Keel': {},
    'Windbreak': {},
    'Waterline': {'render-pipelines.universal': '17.7.0'},
}
UPSTREAM.update(dict.fromkeys(('Tandem', 'Touchpad', 'Turnstile', 'Gauges', 'Needle',
                              'Stylus', 'Keylight', 'Quiver'), 'input-system'))
UPSTREAM.update({'Andante': 'timeline-samples', 'Roadster': 'cinemachine-rig', 'Coronet': 'royale-ui',
                 'Marquee': 'image-tracking', 'Bubbles': 'effect-pool', 'Footing': 'motion-rig', 'Pigment': 'ui-shaders',
                 'Trident': 'interaction-simulator'})
UPSTREAM.update(dict.fromkeys(('Orders', 'Letterpress', 'Linotype', 'Slab', 'Typesetter', 'Wisp'), 'bagel-express'))
UPSTREAM.update(dict.fromkeys(('Revive', 'Ribbon', 'Podium', 'Keynote', 'Zenith', 'Sundial', 'Ballast', 'Fanfare',
                               'Watermark', 'Magazine', 'Scenery', 'Lexicon', 'Typecase', 'Footbridge', 'Orchard',
                               'Gyrostat'), 'package-control'))
UPSTREAM.update(dict.fromkeys(('Amber', 'Beryl', 'Citrine', 'Cobalt', 'Flint', 'Graphite', 'Heliodor', 'Jade', 'Lazuli', 'Obsidian', 'Palmtop', 'Peridot', 'Spinel', 'Topaz',), 'package-control'))
UPSTREAM.update(dict.fromkeys(('Calico', 'Diptych', 'Furnace', 'Groundglass', 'Matte',
                               'Silkscreen', 'Specimen', 'Spinet', 'Tessera', 'Treadle',
                               'Trichrome'), 'engine-samples'))
LEGACY = ('Scribe', 'Gauge', 'Menus', 'WindTunnel', 'Cadence', 'Hoist', 'Alloy')


# New player labs share the same recorder and signed trace. Keep the
# two transports independent from the comparator and its expected results.
PLAYERS = ROOT / 'Validation/Players'
PROBES = json.loads((PLAYERS / 'probes.json').read_bytes())


# A self-contained probe brings its own recorder profile. Sources from
# other packages must still be staged explicitly, with an upstream check.
LOCAL = LEGACY + tuple(name for name in PROBES if name not in UPSTREAM)


def probe_source(name, filename):
    profile = PROBES[name]
    count, rate = profile['sections'], profile['hz']
    if (not name.isascii() or not name.isalnum() or not name[0].isupper() or
            type(count) is not int or type(rate) is not int or
            not 0 < count <= 4096 or not 0 < rate <= 240):
        raise ValueError('Invalid probe configuration')
    clock = profile.get('recordClock', False)
    display = profile.get('recordDisplay', False)
    if type(display) is not bool or display and not clock:
        raise ValueError('Recorded displays require a reference clock')
    if type(clock) is not bool or clock and any(profile.get(key) for key in
                                              ('realtime', 'offscreen', 'foreground', 'renderCamera')):
        raise ValueError('Recorded clocks use a local batch reference player')
    if filename == name + 'Capture.cs':
        base = (PLAYERS / 'Capture.cs.in').read_text()
        # A headless Player can otherwise finish all 900 frames before
        # a real-time cancellation timer expires. Pace only the observer.
        group = profile.get('project')
        match = '&&!dest.Contains("/' + group + '/Builds/' + name + '-")' if group else ''
        pace = '\n        System.Threading.Thread.Sleep(2);' if profile.get('realtime') else ''
        if 'renderCamera' in profile:
            if (profile['renderCamera'] is not True or profile.get('offscreen') or profile.get('foreground') or
                    not profile.get('packages', {}).get('render-pipelines.universal')):
                raise ValueError('Camera rendering requires a batch URP player with its own target')
            pace += '\n' + (PLAYERS / 'CameraStep.cs.in').read_text().rstrip()
        surface = ''
        if profile.get('offscreen'):
            if profile.get('foreground') or not profile.get('packages', {}).get('render-pipelines.universal'):
                raise ValueError('Offscreen rendering requires a batch URP player')
            w, h = profile['window']
            if not all(type(v) is int and 0 < v <= 4096 for v in (w, h)):
                raise ValueError('Invalid URP reference extent')
            surface = (PLAYERS / 'Offscreen.cs.in').read_text().replace('@Width@', str(w)).replace('@Height@', str(h)) + '\n'
        if clock:
            surface = '    readonly System.Collections.Generic.List<double> frames = new System.Collections.Generic.List<double>();\n'
            pace = '\n        frames.Add(Time.unscaledTimeAsDouble);'
            writer = '        using(var file=new BinaryWriter(File.Open(Path.Combine(dest,"@label@.values")'
            if base.count(writer) != 1:
                raise ValueError('Missing reference writer')
            base = base.replace(writer, '        using(var output=new BinaryWriter(File.Open(Path.Combine(dest,"frames.bin"),FileMode.CreateNew)))\n'
                                        '            foreach(var stamp in frames)output.Write(stamp);\n' + writer)
            if display:
                base = base.replace(writer, "        using(var displayFile=new BinaryWriter(File.Open(Path.Combine(dest,\"display.bin\"),FileMode.CreateNew))) {\n            displayFile.Write(Screen.width);displayFile.Write(Screen.height);displayFile.Write(Screen.dpi);\n        }\n" + writer)
        base = base.replace('@Surface@', surface).replace('@OtherProject@', match).replace('@Pacing@', pace)
    elif filename == name + 'Trace.js':
        keys, before = 'const keys=null;', ''
        if 'replay' in profile:
            tag = profile['replay']
            if (not isinstance(tag, str) or not tag.isascii() or not tag.isalnum() or
                    not tag[0].isupper() or profile.get('controls')):
                raise ValueError('Invalid input replay')
            keys = (PLAYERS / name / 'Interop' / (tag + '.js')).read_text().strip()
            before = '        replay' + tag + '(s,t);\n'
        elif profile.get('controls'):
            keys = (PLAYERS / name / 'Interop/Controls.js').read_text().strip()
        base = (PLAYERS / 'Trace.js.in').read_text()
        base = base.replace('@BeforeFrame@', before).replace('@Controls@', keys)
        if clock:
            # Expected values never enter this extension. The fresh editor
            # export fills its timestamp slot from the local binary stream.
            interval = 'return {frameDelta:1/@Hz@};'
            if base.count(interval) != 1 or base.count('        frame++;') != 1:
                raise ValueError('Missing replay step')
            base = base.replace('    let frame=0,', '    const timestamps=null;\n    let frame=0,')
            base = base.replace('        frame++;', """        if(!frame)s.call('Time','set_captureFramerate',null,[@Hz@]);
        if(!timestamps||frame>=timestamps.length&&!t?.complete)
            throw Error('Reference intervals exhausted for @Name@');
        const step=frame<timestamps.length?timestamps[frame]-(frame?timestamps[frame-1]:0):1/@Hz@;
        frame++;""").replace(interval, 'return {frameDelta:step};')
    elif filename == name + 'Export.cs' and clock:
        width, height = profile['window']
        if not all(type(v) is int and 100 <= v <= 2048 for v in (width, height)):
            raise ValueError('Invalid reference dimensions')
        base = (PLAYERS / name / 'Editor' / filename).read_text()
        marker = '    // @RecordClock@\n'
        if base.count(marker) != 1:
            raise ValueError('Expected a single reference build')
        step = (PLAYERS / 'RecordedClock.cs.in').read_text()
        config = 'gameView = false'
        if display:
            config = ('gameView = true, displayAspect = (float)pixelWidth / pixelHeight,\n'
                      '        viewportWidth = pixelWidth, viewportDpi = density')
        if profile.get('scriptTarget') == 'Android':
            config += ',\n        scriptTarget = PolySpecs.Editor.ScriptTarget.Android, playerProfile = PolySpecs.Editor.PlayerProfile.Mobile'
        display_reader = "    // Headless Unity can choose a drawable size and DPI different from\n    // its command line request. Reproduce the actual logical display.\n    int pixelWidth, pixelHeight;\n    float density;\n    using (var display = new BinaryReader(File.OpenRead(Path.Combine(dir,\"display.bin\")))) {\n        if (display.BaseStream.Length != 12) throw new InvalidDataException(\"Invalid display record.\");\n        pixelWidth = display.ReadInt32();\n        pixelHeight = display.ReadInt32();\n        density = display.ReadSingle();\n        if (pixelWidth < 1 || pixelWidth > 32768 || pixelHeight < 1 || pixelHeight > 32768 ||\n            density < 0 || !float.IsFinite(density)) throw new InvalidDataException(\"Invalid display dimensions.\");\n    }\n" if display else ''
        step = step.replace('@Display@', display_reader).replace('@Configuration@', config)
        base = base.replace(marker, step.replace('@Width@',str(width)).replace('@Height@',str(height)))
    else:
        raise ValueError('Expected a player recorder or a trace')
    return (base.replace('@Name@', name).replace('@SYMBOL@', name.upper())
            .replace('@label@', name.lower()).replace('@Hz@', str(rate))
            .replace('@Timed@', 'true' if profile.get('timing') else 'false')
            .replace('@Sections@', str(count))).encode()


def input_bytes(name, folder, file):
    if file == 'ScoreCases.cs':
        return runpy.run_path(str(ROOT / 'tools/score-cases.py'))['source']()
    if name in PROBES and (file in (name + 'Capture.cs', name + 'Trace.js') or
                           file == name + 'Export.cs' and PROBES[name].get('recordClock')):
        return probe_source(name, file)
    shared = ('OpticsProbe.cs', 'LinqTrial.cs', 'NumericTrial.cs')
    return ((ROOT / 'Validation' if file in shared else input_root(name)) / folder / file).read_bytes()


def input_root(name):
    if name in PROBES or name in ('Alloy', 'Routes', 'Cadence'):
        return PLAYERS / name
    return ROOT / 'Validation'


def package(sdk, identifier=SDK):
    bridge = ROOT / 'Playground/Packages' / identifier
    if not sdk:
        return bridge
    # Resolve the exact archive listed by the SDK, even when previous releases
    # share the same output directory. Never pick a version by lexical order.
    version = json.loads((bridge / 'package.json').read_bytes())['version']
    records = json.loads((sdk / 'packages.json').read_bytes())
    if isinstance(records, dict):
        records = records['packages']
    item, = [row for row in records if row['name'] == identifier]
    filename = identifier + '-' + version + '.tgz'
    archive = sdk.resolve() / filename
    if (item['version'] != version or item['file'] != filename or archive.is_symlink()
            or not archive.is_file() or archive.stat().st_size != item['bytes']
            or sha256(archive.read_bytes()).hexdigest() != item['sha256']):
        raise ValueError('Check the SDK version, file size and digest against this checkout.')
    return archive


def manifest(name, sdk):
    base = json.loads((ROOT / 'Playground/Packages/manifest.json').read_bytes())['dependencies']
    deps = {k: v for k, v in base.items() if k.startswith('com.unity.modules.') or
            k in ('com.unity.inputsystem', 'com.unity.pipeline', 'com.unity.ugui')}
    deps[SDK] = 'file:' + str(package(sdk))
    additional = PROBES.get(name, {}).get('packages')
    if additional is None:
        additional = EXTRA.get(name, {'nuget.newtonsoft-json': '3.2.2'})
    if 'xr.interaction.toolkit' in additional:
        deps['com.polyspecs.xr'] = 'file:' + str(package(sdk, 'com.polyspecs.xr'))
    deps.update({'com.unity.' + k: v for k, v in additional.items()})
    if PROBES.get(name, {}).get('unitask'):
        revision = runpy.run_path(str(ROOT / 'tools/library-imports.py'))['REV']
        deps['com.cysharp.unitask'] = ('https://github.com/Cysharp/UniTask.git?path=src/UniTask/Assets/'
                                      'Plugins/UniTask#' + revision)
    return {'dependencies': deps}


def settings(name, flags=None):
    # Use a distinct test identity. No purchases, signing keys or account
    # identifiers from the original Unity project enter the new project.
    if flags is None:
        flags = PROBES.get(name, {})
    guid = sha256(('PolySpecs trial/' + name).encode()).hexdigest()[:32]
    text = ('%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n--- !u!129 &1\nPlayerSettings:\n'
            '  serializedVersion: 32\n  productGUID: ' + guid + '\n'
            '  companyName: PolySpecsValidation\n  productName: ' + name + '\n'
            '  scriptingRuntimeVersion: 1\n  apiCompatibilityLevel: 6\n')
    # Player validation scans package assemblies even when a test runs
    # exclusively from recorded input. This adds the macOS Info.plist
    # descriptions. No permission request or tracking session is started.
    ar = flags.get('usesARFoundation') or 'xr.arfoundation' in flags.get('packages', {})
    if ar:
        text += '  cameraUsageDescription: This Unity AR Foundation test uses the camera only when an AR tracking session is running.\n'
        text += '  microphoneUsageDescription: This AR Foundation player includes optional microphone support. Recorded tests do not activate the microphone.\n'
    if flags.get('framework'):
        text += '  apiCompatibilityLevelPerPlatform:\n    Standalone: 3\n'
    if flags.get('linear'):
        text += '  m_ActiveColorSpace: 1\n'
    # Unity 6.7 reads a missing entry in a partial PlayerSettings asset
    # as -1. Input System rejects it during Editor initialization.
    backend = flags.get('inputBackend', 'Legacy')
    modes = ('Legacy', 'InputSystem', 'Both')
    if backend not in modes:
        raise ValueError('Unknown active input backend')
    text += '  activeInputHandler: ' + str(modes.index(backend)) + '\n'
    if flags.get('tweens'):
        defines = 'DOTWEEN;DOTWEEN_UITOOLKIT;UNITASK_DOTWEEN_SUPPORT'
        text += f'  scriptingDefineSymbols:\n    Standalone: {defines}\n'
        if flags.get('scriptTarget') == 'Android':
            text += f'    Android: {defines}\n'
    return text if ar or any(flags.get(k) for k in ('framework', 'linear', 'tweens', 'inputBackend')) else None


def inputs(name):
    readers = ('Cadence', 'Chorus') if name == 'Cadence' else (name,)
    clients = ('Ledger', 'Archive', 'Quill', 'Census') if name == 'Scribe' else readers
    # Avoid moving the upstream scene scripts out of Assembly-CSharp.
    root = 'Assets/' + name if name in ('Coronet', 'Roadster', 'Orders') else 'Assets'
    if not PROBES.get(name, {}).get('defaultAssembly'):
        yield 'Fixtures', name + '.asmdef', root
    if name == 'Broadcast':
        for script in ('OrderFirst', 'OrderNormal', 'OrderLast', 'OrderedParent', 'OrderInherited'):
            yield 'Runtime', script + '.cs', root
            yield 'Runtime', script + '.cs.meta', root
    for trial in clients:
        yield 'Runtime', trial + 'Trial.cs', root
    for reader in readers:
        yield 'Runtime', reader + 'Capture.cs', root
        yield 'Editor', reader + 'Export.cs', 'AgentScripts'
        yield 'Interop', reader + 'Trace.js', 'Inputs'
    if name == 'Impasto':
        yield 'Runtime', 'ImpastoFeature.cs', root
    if name == 'Indigo':
        yield 'Fixtures', 'Indigo.shader', root
    if name == 'Verdigris':
        yield 'Fixtures', 'ColorStudy.shader', root
    if name == 'Marquee':
        yield 'Runtime', 'MarqueeSource.cs', root
    if name == 'Atrium':
        yield 'Runtime', 'AtriumDaylight.cs', root
    if name == 'Cadence':
        yield 'Runtime', 'ChorusCue.cs', 'Assets'
    if name == 'Scribe':
        yield 'Fixtures', 'Scribe.rsp', 'Assets'
    if name == 'Scoreboard':
        yield 'Runtime', 'ScoreCases.cs', 'Assets'
    if name == 'Alloy':
        yield 'Runtime', 'AlloyCalls.cs', 'Assets'
        yield 'Runtime', 'LinqTrial.cs', 'Assets'
        yield 'Runtime', 'NumericTrial.cs', 'Assets'
    if name == 'Crosswire':
        yield 'Runtime', 'CrosswireControl.cs', 'Assets'
    if name == 'Starlane':
        yield 'Runtime', 'StarlaneControl.cs', 'Assets'
    if name == 'Ridgeline':
        yield 'Runtime', 'RidgelineInput.cs', 'Assets'
    if name == 'Waterline':
        yield 'Editor', 'WaterProfile.cs', 'AgentScripts'
    if name == 'Overlook':
        yield 'Runtime', 'OpticsProbe.cs', 'Assets'
    if name == 'Menus':
        for suffix in ('tss', 'uxml'):
            yield 'Runtime', name + '.' + suffix, 'Assets'


def cohort_names():
    result = {}
    for lab, profile in PROBES.items():
        group = profile.get('project')
        if group is None:
            continue
        if (not isinstance(group, str) or not group.isascii() or not group.isalnum() or not group[0].isupper()
                or group in PROBES or group in LEGACY or group in UPSTREAM):
            raise ValueError('Invalid shared project')
        result.setdefault(group, []).append(lab)
    return result


COHORTS = cohort_names()


def stage_cohort(name, parent, source=None, sdk=None):
    """Share imports, never a Player, output directory or capture."""
    if name not in COHORTS:
        raise ValueError('Unknown shared project')
    clients = COHORTS[name]
    if any(lab not in PROBES for lab in clients):
        raise ValueError('Expected paired comparisons')
    dependencies, flags = {}, {}
    upstream = {UPSTREAM[lab] for lab in clients if lab in UPSTREAM}
    if not upstream <= {'package-control', 'bagel-express', 'engine-samples'} or len(upstream) > 1:
        raise ValueError('One source root per shared project')
    if bool(upstream) != (source is not None):
        raise ValueError('Check --source for ' + name)
    for lab in clients:
        for key in ('framework', 'linear'):
            active = PROBES[lab].get(key, False)
            if flags.setdefault(key, active) != active:
                raise ValueError('Incompatible Player settings')
        if 'inputBackend' in PROBES[lab]:
            backend = PROBES[lab]['inputBackend']
            if flags.setdefault('inputBackend', backend) != backend:
                raise ValueError('Incompatible input backends')
        # A player build compiles every source assembly in the project.
        # Keep package symbols consistent for all targets used by the group.
        if PROBES[lab].get('scriptTarget') == 'Android':
            flags['scriptTarget'] = 'Android'
        flags['tweens'] = flags.get('tweens', False) or PROBES[lab].get('tweens', False)
        for key, value in manifest(lab, sdk)['dependencies'].items():
            if dependencies.setdefault(key, value) != value:
                raise ValueError('Conflicting dependency ' + key)
    parent = parent.absolute()
    out = parent / name
    if out.exists() or out.is_symlink() or parent != parent.resolve():
        raise FileExistsError(out)
    parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=parent, prefix='.staging-') as scratch:
        root = Path(scratch)
        project = root / 'project'
        for lab in clients:
            temp = build(lab, root, source if lab in UPSTREAM else None, sdk)
            # Each runtime assembly has its own folder. Upstream files
            # retain their original paths and must match across imports.
            move = {Path(where) / file: Path('Assets', lab, file)
                    for _, file, where in inputs(lab) if where == 'Assets'}
            for entry in temp.rglob('*'):
                if not entry.is_file():
                    continue
                rel = entry.relative_to(temp)
                if rel.parts[0] == 'Packages':
                    continue
                if rel.parts[0] == 'ProjectSettings':
                    # Use shared Player settings, but keep the pinned graphics
                    # settings of any controls that supply a render pipeline.
                    if (UPSTREAM.get(lab) != 'engine-samples' or rel.name not in
                            ('GraphicsSettings.asset', 'QualitySettings.asset', 'TagManager.asset')):
                        continue
                if entry.resolve() != entry:
                    raise ValueError('Unexpected linked input')
                dest = project / move.get(rel, rel)
                if dest.exists():
                    if dest.read_bytes() != entry.read_bytes():
                        raise ValueError('Inconsistent shared input ' + str(rel))
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                entry.rename(dest)
        conf = project / 'ProjectSettings'
        conf.mkdir(exist_ok=True)
        (conf / 'ProjectVersion.txt').write_text('m_EditorVersion: 6000.7.1f1\n')
        flags['usesARFoundation'] = 'com.unity.xr.arfoundation' in dependencies
        options = settings(name, flags)
        if options:
            (conf / 'ProjectSettings.asset').write_text(options)
        (project / 'Packages').mkdir()
        (project / 'Packages/manifest.json').write_text(json.dumps({'dependencies': dependencies}, indent=2) + '\n')
        if out.exists() or out.is_symlink():
            raise FileExistsError(out)
        project.rename(out)
    return out


def build(name, parent, source=None, sdk=None):
    if name in COHORTS:
        return stage_cohort(name, parent, source, sdk)
    if name not in UPSTREAM and name not in LOCAL:
        raise ValueError('Unknown test project.')
    if name in UPSTREAM and source is None:
        raise ValueError('Supply --source for ' + name + ' (see Validation/README.md).')
    if name not in UPSTREAM and source is not None:
        raise ValueError(name + ' is self-contained. Omit --source.')
    config = manifest(name, sdk)
    validation = input_root(name)
    stage = None
    if source is not None:
        stage = runpy.run_path(str(ROOT / 'tools' / ('stage-' + UPSTREAM[name] + '.py')))['stage']
        source = source.resolve(strict=True)
    parent = parent.absolute()
    result = parent / name
    if result.exists() or result.is_symlink() or parent.resolve() != parent:
        raise FileExistsError('Use a new private lab. Choose another checkout to preserve an existing project.')
    parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.staging-', dir=parent) as scratch:
        lab = Path(scratch) / '.work/Unity67' / name
        if name in ('Routes', 'Cutscene', 'Sentry'):
            stage(source, Path(scratch), validation, config)
        else:
            for folder in ('Assets', 'AgentScripts', 'Inputs', 'Packages', 'ProjectSettings'):
                (lab / folder).mkdir(parents=True)
            (lab / 'ProjectSettings/ProjectVersion.txt').write_text('m_EditorVersion: 6000.7.1f1\n')
            (lab / 'Packages/manifest.json').write_text(json.dumps(config, indent=2) + '\n')
            options = settings(name)
            if options:
                (lab / 'ProjectSettings/ProjectSettings.asset').write_text(options)
            if stage:
                stage(source, lab)
            for folder, file, where in inputs(name):
                dst = lab / where / ('csc.rsp' if file == 'Scribe.rsp' else file)
                dst.parent.mkdir(exist_ok=True)
                with dst.open('xb') as output:
                    output.write(input_bytes(name, folder, file))
        # Publish a complete directory only after source checks and copies succeed.
        if result.exists() or result.is_symlink():
            raise FileExistsError(result)
        lab.rename(result)
    return result


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('lab', choices=sorted([*UPSTREAM, *LOCAL, *COHORTS]))
    cli.add_argument('--source', type=Path, help='Local upstream checkout or installed UPM directory')
    cli.add_argument('--sdk', type=Path, help='Extracted SDK directory containing packages.json and tarballs')
    args = cli.parse_args()
    print('Ready', build(args.lab, ROOT / '.work/Unity67', args.source, args.sdk))
