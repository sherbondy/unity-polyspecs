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
    if filename == name + 'Capture.cs':
        base = (PLAYERS / 'Capture.cs.in').read_text()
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
    else:
        raise ValueError('Expected a player recorder or a trace')
    return (base.replace('@Name@', name).replace('@SYMBOL@', name.upper())
            .replace('@label@', name.lower()).replace('@Hz@', str(rate))
            .replace('@Timed@', 'true' if profile.get('timing') else 'false')
            .replace('@Sections@', str(count))).encode()


def input_bytes(name, folder, file):
    if file == 'ScoreCases.cs':
        return runpy.run_path(str(ROOT / 'tools/score-cases.py'))['source']()
    if name in PROBES and file in (name + 'Capture.cs', name + 'Trace.js'):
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
    return {'dependencies': deps}


def inputs(name):
    readers = ('Cadence', 'Chorus') if name == 'Cadence' else (name,)
    clients = ('Ledger', 'Archive', 'Quill', 'Census') if name == 'Scribe' else readers
    # Avoid moving the upstream scene scripts out of Assembly-CSharp.
    root = 'Assets/' + name if name in ('Coronet', 'Roadster') else 'Assets'
    yield 'Fixtures', name + '.asmdef', root
    for trial in clients:
        yield 'Runtime', trial + 'Trial.cs', root
    for reader in readers:
        yield 'Runtime', reader + 'Capture.cs', root
        yield 'Editor', reader + 'Export.cs', 'AgentScripts'
        yield 'Interop', reader + 'Trace.js', 'Inputs'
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


def build(name, parent, source=None, sdk=None):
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
    cli.add_argument('lab', choices=sorted([*UPSTREAM, *LOCAL]))
    cli.add_argument('--source', type=Path, help='Local upstream checkout or installed UPM directory')
    cli.add_argument('--sdk', type=Path, help='Extracted SDK directory containing packages.json and tarballs')
    args = cli.parse_args()
    print('Ready', build(args.lab, ROOT / '.work/Unity67', args.source, args.sdk))
