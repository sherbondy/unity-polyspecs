"""Match public Unity 6.7 method declarations to actual signed Lens replays.

The API inventory uses one macOS player baseline. Record the Lens script
compilation target separately when a scene uses another player profile.
"""
from argparse import ArgumentParser
from base64 import b64decode
from hashlib import sha256
from pathlib import Path
import json
import re
import runpy

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'Validation/bindings67.json'
libraries = runpy.run_path(str(ROOT / 'tools/library-declarations67.py'))
audit = libraries['audit']
check, read, digest = (audit[k] for k in ('check', 'read', 'digest'))
SAMPLE = ('basin', 'conversion', 'hingeframes', 'protocol', 'scorecard',
          'replay-forms', 'replay-freight', 'replay-ownership', 'replay-surface', 'transport-http-adapter',
          'transport-http-direct', 'transport-localfiles', 'transport-requests', 'transport-transfer')
PLAYGROUND = ('badge', 'cargo', 'composition', 'entity', 'keylayout', 'ui-choices', 'ui-keycaps',
              'ui-selection', 'cockpit', 'compositebindings', 'controlpaths', 'interactionqueue', 'lettercase',
              'pointerowners', 'posechain', 'rayvalues', 'shortcut')
CATALOG = ('shelf', 'stockroom')
LEVELS = ('landfall', 'lookout', 'lifeline')
EVENTS = ('recorder', 'playback')
FILMS = ('reel', 'projector')
CONTACT = ('digitizer', 'contact')
RIGS = ('windows', 'sky', 'axle', 'drive', 'crew', 'magnets', 'hierarchy', 'duration', 'relay') + tuple(f'cameras{i:02d}' for i in range(20))
# Each project owns its compilation. A label occurs once across all
# profiles. Source assembly inventories may share declarations.
GAMES = ('stars', 'barrage', 'pitch', 'descent', 'labyrinth', 'merchant')
PADDLE = ('matchroom', 'matchclock')
STREAMS = ('stream', 'seek1', 'seek2', 'seek3', 'seek4')
STATIONS = tuple('station' + n for n in ('01', '02', '03', '04', '08', '09'))
CELLS = ('queryarrays', 'polygonpaths', 'tileedits')
TILES = ('bricktiles', 'tilepalette', 'digtiles', 'cascade')
PATTERNS = ('patterns',)
ROOM = ('acoustics', 'batchqueries', 'devices', 'filters', 'formation',
        'geometry', 'savegraph', 'sheetgui', 'trackednodes', 'valley')
MATCH = ('matchmoves', 'matchglass', 'matchtouch')
HALL = ('daylight', 'folio', 'inversion', 'luma', 'occlusion', 'piers',
        'plates', 'reframe', 'signal', 'soundstage', 'stash', 'swatch', 'theatre',
        'afterglow', 'badges', 'beacon', 'billboard', 'caption', 'carddrag',
        'cargolist', 'counterplay', 'cursor', 'dashboard', 'directpad', 'dyes',
        'emotes', 'faders', 'flux', 'insignia', 'interlock', 'loadout',
        'mappedpad', 'menupointer', 'meters', 'packets', 'placard', 'playerpad',
        'properties', 'reach', 'readpad', 'reassign', 'resets', 'shutters',
        'skyburst', 'tactile', 'teamlist', 'tempo', 'theme', 'wayfinding')
CLIENTS = {'SampleLab': PLAYGROUND + SAMPLE, 'Catalog': CATALOG, 'Levels': LEVELS,
           'Events': EVENTS, 'Films': FILMS, 'ContactGame': CONTACT, 'Rigs': RIGS,
           'Playroom': GAMES + ('sequence',), 'Paddle': PADDLE, 'Warriors': ('warriors', 'deformation'),
           'Stations': ('xr-selection',) + STATIONS, 'Streams': STREAMS, 'Accessors': ('accessor',),
           'Tiles': TILES + CELLS, 'Patterns': PATTERNS, 'Room': ROOM, 'Match': MATCH, 'Hall': HALL,
           'Carousel': ('carousel',)}
PHYSICS_GAMES = {
    'core2d': ('Collider', 'CoreCase', 'core'),
    'pinball': ('Cutouts', 'Cutouts', 'cutouts'),
    'workshop2d': ('Cutouts', 'Cutouts', 'workshop2d'),
    'sandbox2d': ('SandPit', 'SandPit', 'sandbox2d'),
    'shooter': ('Impulse', 'Impulse', 'impulse'),
}
for profile, _, _ in PHYSICS_GAMES.values():
    CLIENTS[profile] = tuple(k for k, (lab, _, _) in PHYSICS_GAMES.items() if profile == lab)


def additional_players():
    catalog = read(ROOT / 'Validation/players67.json')
    check(catalog['schema'] == 1, 'Unknown player list')
    # A completed run with unexpected output is useful for debugging. It
    # cannot contribute API coverage, even if some of its stages matched.
    table = read(ROOT / 'Validation/Players/comparisons.json')
    differences = {name.lower() for t in table['topics']
                   for name, row in t['labs'].items() if 'difference' in row}
    exports = {}
    seen = set()
    profiles = read(ROOT / 'Validation/Players/probes.json')
    for group in catalog['groups']:
        lab = group['lab']
        project = group.get('project', lab)
        check(project == profiles.get(lab, {}).get('project', lab) and
              re.fullmatch(r'[A-Z][a-zA-Z0-9]+', project), 'Unrecognized source project')
        check(re.fullmatch(r'[A-Z][a-zA-Z0-9]+', lab), 'Invalid lab')
        for name, folder in group['clients'].items():
            check(name not in seen and re.fullmatch(r'[a-z][a-z0-9]+', name) and
                  re.fullmatch(r'[A-Za-z][a-zA-Z0-9]+', folder), 'Invalid player folder')
            seen.add(name)
            if name in differences:
                check(group['module'] == 'paired-probes' and lab.lower() == name,
                      'Unexpected difference entry')
            else:
                exports[name] = (project, folder)
    check(differences <= seen, 'Unknown comparison')
    return exports


PLAYERS = additional_players()
for profile, _ in PLAYERS.values():
    if profile in CLIENTS:
        continue
    CLIENTS[profile] = tuple(k for k, (lab, _) in PLAYERS.items() if lab == profile)
PROBES = tuple(name for labels in CLIENTS.values() for name in labels)
check(len(PROBES) == len(set(PROBES)), 'Duplicate simulator client')
PROFILES = {name: profile for profile, labels in CLIENTS.items() for name in labels}
# Package probes also run in the original .work/CompatLab. It has its
# own reader, one directory above the isolated .work/Unity67 projects.
ISOLATED = frozenset(CLIENTS) - {'CompatLab'}


def source_project(name):
    return PROFILES.get(name, 'CompatLab')


def identifier(name):
    return name.removeprefix('ui-').removeprefix('transport-').removeprefix('replay-').removeprefix('xr-')


def inventory_script(lab):
    """Emit a batch-only reader for one isolated Unity 6.7 project."""
    check(lab in ISOLATED and re.fullmatch(r'[A-Za-z0-9]+', lab), 'Unknown player profile')
    source = (ROOT / 'Validation/Editor/ApiInventory.cs').read_text()
    guard = 'if (!Application.isBatchMode || Application.isPlaying || '
    reader = '"../../Validation/Metadata/ApiReader.cs"'
    lines = source.splitlines(keepends=True)
    line, = (s for s in lines if s.startswith(guard))
    check(source.count(reader) == 1 and line.rstrip().endswith('))'), 'Check inventory template')
    # Narrow the old lab allowlist to this exact project. Unity67 lives one
    # directory below the original validation projects in .work.
    return source.replace(line, guard + f'lab != "{lab}")\n').replace(
        reader, '"../../../Validation/Metadata/ApiReader.cs"')


def script_targets():
    # Keep one stable desktop API denominator. A separate target for Lens
    # scripts must be declared by the scene and verified in both receipts.
    profiles = read(ROOT / 'Validation/Players/probes.json')
    result = {}
    for lab, options in profiles.items():
        if 'scriptTarget' not in options:
            continue
        name, target = lab.lower(), options['scriptTarget']
        check(target in ('StandaloneOSX', 'Android') and name not in result, 'Unknown script target ' + lab)
        if name in PLAYERS:
            check(PLAYERS[name] == (options['project'], lab), 'Invalid target owner ' + lab)
            result[name] = dict(reference='StandaloneOSX', scriptTarget=target)
    return result


def checked_target(name, proof, player, targets):
    reference = player['target']
    block = proof.get(name, {})
    check(isinstance(block, dict), 'Unexpected player receipt ' + name)
    if name not in targets:
        check('targets' not in block, 'Undeclared player target ' + name)
        return reference
    expected = targets[name]
    check(expected['reference'] == reference and block.get('targets') == expected,
          'Mismatched script and reference targets ' + name)
    return expected['scriptTarget']


def provenance():
    return digest([sha256(Path(__file__).read_bytes()).hexdigest(),
                   audit['source_digest'](), libraries['provenance'](),
                   libraries['hash_file'](ROOT / 'Validation/players67.json'),
                   libraries['hash_file'](ROOT / 'Validation/Players/probes.json'),
                   libraries['hash_file'](ROOT / 'Validation/Players/comparisons.json'),
                   libraries['hash_file'](ROOT / 'Validation/unity67-library/declarations.json')])


def package_id(name):
    if name in PHYSICS_GAMES:
        return 'dev.polyspecs.tests.' + PHYSICS_GAMES[name][2]
    if name in STATIONS:
        return 'dev.polyspecs.stations.s' + name[-2:]
    return 'dev.polyspecs.tests.' + identifier(name).replace('-', '')


def records():
    for name in PROBES:
        proof = read(ROOT / 'Validation/simulator' / (name + '.json'))
        check(proof['unity'] == '6000.7.1f1' and proof['packageId'] == package_id(name)
              and proof['packageSha256'] == audit['proof_id'](name) and proof['warningCount'] == 0,
              'Check input receipt ' + name)
        yield name, proof
    yield from libraries['receipts']()


def report_for_input(testing, name):
    check(name in PROBES, 'Invalid scene')
    folder = testing / ('Playground' if name in PLAYGROUND else source_project(name)) / 'Builds'
    link = 'request' if name == 'transport-requests' else identifier(name)
    directory = folder / ('latest-' + link + '.txt')
    check(directory.resolve() == directory, 'Unexpected test pointer')
    build = Path(directory.read_text().strip())
    report = build / 'report.json'
    expected = folder / "Tests" if name.startswith("ui-") else folder
    if name in CELLS + TILES + PATTERNS + ROOM + MATCH + HALL:
        suite = ('Cells' if name in CELLS else 'Rigs' if name in ROOM else
                 'Matches' if name in MATCH else 'Hall' if name in HALL else 'Examples')
        check(build.parent.parent == folder and re.fullmatch(suite + r'-[a-f0-9]{32}', build.parent.name)
              and build.name == name, 'Unexpected game comparison ' + name)
        expected = build.parent
    if name in PLAYERS:
        prefix = PLAYERS[name][1]
        check(re.fullmatch(prefix + r'-[a-f0-9]{32}', build.name), 'Unexpected player sample ' + name)
    if name == 'carousel':
        check(re.fullmatch(r'Carousel-[a-f0-9]{32}', build.name), 'Unexpected UI demo')
    if name in PHYSICS_GAMES:
        prefix = PHYSICS_GAMES[name][1]
        check(re.fullmatch(prefix + r'-[a-f0-9]{32}', build.name), 'Unexpected Physics Core 2D build')
    if name == 'accessor':
        check(re.fullmatch(r'AccessorCase-[a-f0-9]{32}', build.name), 'Unexpected control suite')
    if name in STREAMS:
        if name == 'stream':
            check(re.fullmatch(r'StreamCase-[a-f0-9]{32}', build.name), 'Unexpected stream run')
        else:
            check(build.parent.parent == folder and re.fullmatch(r'SeekCase-[a-f0-9]{32}', build.parent.name)
                  and build.name == 'Step' + name[-1], 'Unexpected Jobs101 replay ' + name)
            expected = build.parent
    if name in STATIONS:
        check(build.parent.parent == folder and re.fullmatch(r'Stations-[a-f0-9]{32}', build.parent.name)
              and build.name == name[-2:], 'Unexpected XRI scene ' + name)
        expected = build.parent
    if name in GAMES or name in PADDLE or name == 'warriors':
        check(re.fullmatch(r'Pilot-[a-f0-9]{32}', build.parent.name) and build.parent.parent == folder
              and re.fullmatch(r'[0-9]{2}', build.name), 'Unexpected game run ' + name)
        expected = build.parent
    check(build.parent == expected and report.resolve() == report, 'Unexpected export directory ' + name)
    return read(report)


def survey_counts(public, paths):
    """Match the pinned survey after matching exact public declarations.

    A name can be present through both a managed body and a native binding
    across different clients. Count distinct overloads, never call frequency.
    A managed call site alone cannot demonstrate entry into the C# method.
    """
    names = read(ROOT / 'Validation/usage.json')['members']
    counts = {name: [0, 0, 0, 0, 0] for name, *_ in names}
    for signature, (_, kind) in public.items():
        if kind != 'M':
            continue
        owner, symbol = signature.split('::', 1)
        member = symbol.split('(')[0].split('#')[0]
        name = owner.removeprefix('UnityEngine.') + '.' + member
        row = counts.get(name)
        if row is None:
            continue
        row[0] += 1
        for i, methods in enumerate(paths, 1):
            row[i] += signature in methods
    return dict(sorted(counts.items()))


def verify_survey(rows):
    names = read(ROOT / 'Validation/usage.json')['members']
    check(set(rows) == {name for name, *_ in names}, 'Mismatched sample survey')
    for key, counts in rows.items():
        check(isinstance(counts, list) and len(counts) == 5
              and all(type(x) is int and x >= 0 for x in counts)
              and counts[2] <= counts[1] <= counts[0] and counts[4] <= counts[3] <= counts[0],
              'Invalid survey method counts ' + key)


def module_scope(roots):
    """Track every public method in Unity's built-in player modules.

    Only public player declarations leave this process. Each assembly
    set is inspected. Two versions of a module cannot share a row.
    """
    owners, versions, methods = {}, {}, {}
    for lab, folder in roots.items():
        path = folder / 'Builds' / ('api-' + lab + '.tsv')
        size = read(path.with_suffix('.tsv.json'))['size']
        for line in audit['inventory_rows'](path, size):
            if not line.startswith(('A\tUnityEngine.', 'M\tUnityEngine.')):
                continue
            kind, assembly, *fields = line.rstrip('\r\n').split('\t')
            if not re.fullmatch(r'UnityEngine\.[a-zA-Z0-9]+Module', assembly):
                continue
            if kind == 'A':
                check(versions.setdefault(assembly, fields[0]) == fields[0],
                      'Mixed assemblies in ' + assembly)
                continue
            _, owner, member = fields
            signature = owner + '::' + member
            check(owners.setdefault(signature, assembly) == assembly,
                  'Ambiguous module declaration in ' + assembly)
            methods.setdefault(assembly, set()).add(signature)
    return methods


def module_coverage(scopes, bound, called, managed, executed):
    """A method may have a binding and a C# implementation in different builds."""
    def row(keys):
        b, m = keys & bound, keys & managed
        c, e = keys & called, keys & executed
        return dict(methods=len(keys), compiled=len(b | m), observed=len(c | e),
                    bindings=len(b), called=len(c), managed=len(m), entered=len(e),
                    declarationsSha256=digest(keys), compiledSha256=digest(b | m),
                    observedSha256=digest(c | e))

    return {name: row(keys) for name, keys in sorted(scopes.items())}


def verify_modules(rows):
    check({'UnityEngine.' + name + 'Module' for name in (
        'Core', 'Physics', 'Physics2D', 'PhysicsCore2D', 'UIElements', 'Audio')} <= set(rows),
          'Incomplete engine coverage')
    counts = {'methods', 'compiled', 'observed', 'bindings', 'called', 'managed', 'entered'}
    hashes = {'declarationsSha256', 'compiledSha256', 'observedSha256'}
    for name, x in rows.items():
        check(re.fullmatch(r'UnityEngine\.[A-Za-z0-9]+Module', name)
              and set(x) == counts | hashes
              and all(type(x[k]) is int and x[k] >= 0 for k in counts)
              and all(re.fullmatch(r'[0-9a-f]{64}', x[k]) for k in hashes),
              'Invalid engine counts for ' + name)
        check(x['methods'] > 0 and x['observed'] <= x['compiled'] <= x['methods']
              and x['called'] <= x['bindings'] <= x['compiled']
              and x['entered'] <= x['managed'] <= x['compiled']
              and x['compiled'] <= x['bindings'] + x['managed']
              and max(x['entered'], x['called']) <= x['observed'] <= x['entered'] + x['called']
              and x['bindings'] + x['managed'] - x['compiled'] >=
              x['called'] + x['entered'] - x['observed'],
              'Inconsistent engine counts for ' + name)
        check((x['methods'] == x['compiled']) == (x['declarationsSha256'] == x['compiledSha256'])
              and (x['observed'] == x['compiled']) == (x['observedSha256'] == x['compiledSha256'])
              and (x['observed'] == 0) == (x['observedSha256'] == digest([])),
              'Engine method set mismatch in ' + name)
    # Pin the complete Unity 6000.7.1f1 player surface, even unvisited
    # modules and overloads. Review this fingerprint on an Editor update.
    surface = {k: [v['methods'], v['declarationsSha256']] for k, v in rows.items()}
    check(signature(surface) == 'eae03218776441839421f6b3d2727979dd32513417f3630ee0224e104a8783a9',
          'Check the Unity 6.7 player method inventory')


# Only declarations from the pinned public player modules are serializable.
# Keep one replay per path. A nonnegative bit is the absolute bit offset
# in that program's signed usage bitmap. -1 means compile evidence only.
ENGINE = OUTPUT.with_name('engine-api67.json')


def remember_paths(paths, name, report, proof, external, bodies, direct, entered):
    binding, managed = paths
    slots = report['apiUsageSlots']
    sites = {key: i for i, key in enumerate(slots) if key in direct}
    bits = b64decode(proof['usage']['bits'], validate=True)
    for table, methods, hits in ((binding, external, direct), (managed, bodies, entered)):
        for method in methods:
            if method not in hits:
                table.setdefault(method, (name, -1))
                continue
            if method in table and table[method][1] >= 0:
                continue
            if table is binding:
                bit = sites[method]
            else:
                ids = report['emittedDeclarations'][method]
                bit = min(i for i in (len(slots) + n for n in ids) if bits[i // 8] & (1 << (i % 8)))
            table[method] = name, bit


def engine_index(scopes, programs, paths):
    labels = sorted(programs)
    references = {name: i for i, name in enumerate(labels, 1)}
    modules = {}
    for module, methods in sorted(scopes.items()):
        types = modules[module] = {}
        for method in sorted(methods):
            owner, member = method.split('::', 1)
            row = [member]
            if any(method in table for table in paths):
                for table in paths:
                    name, bit = table.get(method, (None, -1))
                    row += [references.get(name, 0), bit]
            types.setdefault(owner, []).append(row)
    return dict(schema=1, programs=labels, modules=modules)


def verify_engine(engine, programs, rows, captures):
    check(set(engine) == {'schema', 'programs', 'modules'} and engine['schema'] == 1
          and engine['programs'] == sorted(programs) and set(engine['modules']) == set(rows),
          'Check engine index')
    keys, ownership, bits = {}, set(), {}
    paths = [set() for _ in range(4)]
    for module, types in engine['modules'].items():
        keys[module] = set()
        for owner, members in types.items():
            check(members and isinstance(owner, str) and owner and '::' not in owner, 'Invalid player type')
            for row in members:
                check(isinstance(row, list) and len(row) in (1, 5) and isinstance(row[0], str)
                      and all(type(n) is int for n in row[1:]), 'Invalid public method')
                key = owner + '::' + row[0]
                check(key not in ownership, 'Duplicate player method')
                ownership.add(key)
                keys[module].add(key)
                if len(row) == 1:
                    continue
                check(row[1] or row[3], 'Missing replay')
                for i, (index, bit) in enumerate((row[1:3], row[3:5])):
                    check(0 <= index <= len(programs) and bit >= -1, 'Invalid path')
                    if not index:
                        check(bit == -1, 'Unattributed bit')
                        continue
                    paths[i * 2].add(key)
                    if bit == -1:
                        continue
                    label = engine['programs'][index - 1]
                    offsets, end, payload = captures[label]
                    check((offsets <= bit < end if i else bit < offsets)
                          and payload[bit // 8] & (1 << (bit % 8)), 'Unobserved bit in ' + label)
                    check((label, bit) not in bits, 'Replay bit assigned twice')
                    bits[label, bit] = key
                    paths[i * 2 + 1].add(key)
    check(rows == module_coverage(keys, *paths), 'Inconsistent engine evidence')
    return ownership, paths[0] | paths[2], paths[1] | paths[3], bits


# Preserve the dependency universe of the five installed packages. A call
# in another project can exercise the same overload without ever loading
# the package. Keep that evidence separate from the installed runs.
DEPENDENCIES = OUTPUT.with_name('package-api67.json')


def package_targets(path):
    public, refs, _, excluded = audit['inventory'](('CompatLab',), path)
    check(not excluded, 'Ambiguous package dependencies')
    allowed = {k for k, v in public.items() if v[0] in libraries['platform']}
    return {lib: refs[lib] & allowed for lib in libraries['libraries']}


def remember_dependencies(targets, uses, name, report, proof, present, direct, entered):
    # Keep the installed-library survey's call-or-entry evidence separate
    # from the stricter engine rule. A virtual call can target an abstract
    # declaration and enter a different method on the actual receiver.
    candidates = targets & present
    if not candidates:
        return
    slots = report['apiUsageSlots']
    sites = {key: i for i, key in enumerate(slots) if key in candidates and key in direct}
    bits = b64decode(proof['usage']['bits'], validate=True)
    installed = name not in PROBES
    for key in candidates:
        row = uses.setdefault(key, [name, None, None])
        site = sites.get(key)
        state = report['apiReferences'][key]
        body = None
        if key in entered:
            indexes = (len(slots) + i for i in report['emittedDeclarations'][key])
            body = min(i for i in indexes if bits[i // 8] & (1 << (i % 8)))
        executed = body if state == 'managed' else site
        invoked = executed if executed is not None else (site if site is not None else body)
        if installed and invoked is not None and row[1] is None:
            row[1] = [name, invoked]
        if executed is not None and (row[2] is None or (installed and row[2][0] in PROBES)):
            row[2] = [name, executed]
            if installed:
                row[1] = row[2]
        # Prefer an execution witness, then an installed test, then any
        # exact declaration included by a signed build.
        if row[2] or row[1]:
            row[0] = (row[2] or row[1])[0]


def dependency_index(targets, uses):
    # The index contains only public platform signatures and anonymous bit
    # positions in public reports. Source paths and vendor code stay local.
    packages = list(libraries['libraries'])
    entries = []
    for key in sorted(set().union(*targets.values())):
        labels = [i for i, lib in enumerate(packages) if key in targets[lib]]
        entries.append([key, labels, *uses.get(key, (None, None, None))])
    return dict(schema=1, packages=packages, entries=entries)


def dependency_summary(index, original, captures, engine=None):
    packages = list(libraries['libraries'])
    check(isinstance(index, dict) and set(index) == {'schema', 'packages', 'entries'}
          and type(index['schema']) is int and index['schema'] == 1 and index['packages'] == packages
          and isinstance(index['entries'], list), 'Check package API index')
    groups = {name: set() for name in packages}
    built, observed, installed, installed_run, keys = set(), set(), set(), set(), set()
    witnesses = {}

    def replay(key, pair):
        check(isinstance(pair, list) and len(pair) == 2, 'Invalid dependency witness')
        label, bit = pair
        check(isinstance(label, str) and label in captures and type(bit) is int and bit >= 0,
              'Invalid dependency witness')
        _, end, payload = captures[label]
        check(bit < end and len(payload) == (end + 7) // 8
              and payload[bit // 8] & (1 << (bit % 8)) and witnesses.setdefault((label, bit), key) == key,
              'Missing or repeated replay bit for package dependency')
        if engine is not None:
            check(engine[3].get((label, bit), key) == key, 'Conflicting replay bit in the engine inventory')
        return label

    previous = ''
    for entry in index['entries']:
        check(isinstance(entry, list) and len(entry) == 5, 'Invalid dependency record')
        key, ids, program, survey, execution = entry
        check(isinstance(key, str) and key.count('::') == 1 and key > previous
              and isinstance(ids, list) and ids and all(type(i) is int and 0 <= i < len(packages) for i in ids)
              and ids == sorted(set(ids)), 'Invalid dependency')
        previous = key
        keys.add(key)
        for i in ids:
            groups[packages[i]].add(key)
        if program is None:
            check(survey is None and execution is None, 'Uncompiled declaration has replay evidence')
            continue
        check(isinstance(program, str) and program in captures, 'Missing package dependency build')
        built.add(key)
        if survey is not None:
            check(replay(key, survey) in original['packages'], 'Expected an installed package replay')
            installed.add(key)
        if execution is not None:
            check(replay(key, execution) == program, 'Mismatched execution and build')
            observed.add(key)
            if program in original['packages']:
                check(survey == execution, 'Check installed package execution')
                installed_run.add(key)
        elif survey is not None:
            check(survey[0] == program, 'Mismatched invocation and build')
    if engine is not None:
        # The two indexes may pick different example programs for a method.
        # Its compilation and execution status must still agree in both.
        owners, compiled_methods, reached_methods, _ = engine
        shared = keys & owners
        check(shared & built == shared & compiled_methods and shared & observed == shared & reached_methods,
              'Engine and package API measurements disagree')
    result = {}
    for name, scope in {**groups, 'unique': keys}.items():
        baseline = original['unique'] if name == 'unique' else original['platformDependencies'][name]
        check(len(scope) == baseline['declarations'] and digest(scope) == baseline['declarationsSha256']
              and len(scope & installed) == baseline['observed'] and len(scope & built) >= baseline['compiled'],
              'Installed dependency evidence changed for ' + name)
        result[name] = dict(declarations=len(scope), installed=len(scope & installed),
                            installedRun=len(scope & installed_run), compiled=len(scope & built),
                            observed=len(scope & observed), unobserved=len(scope - observed))
    return result


def collect(root, testing, *, engine=None, dependencies=None):
    paths = ({}, {})
    roots = {name: testing / name for name in CLIENTS if name in ISOLATED}
    roots['CompatLab'] = root / '.work/CompatLab'
    public, _, inputs, excluded = audit['inventory'](roots, projects=roots)
    profiles = script_targets()
    targets = package_targets(root / '.work')
    signatures = set().union(*targets.values())
    witnesses = {}
    compiled, observed, programs = set(), set(), {}
    is_declared = audit['DECLARATIONS']
    bound, called, managed, executed = set(), set(), set(), set()
    for name, proof in records():
        report = (report_for_input(root / '.work' if source_project(name) == 'CompatLab' else testing, name)
                  if name in PROBES
                  else libraries['private_report'](root, name))
        player = inputs[source_project(name)]
        target = checked_target(name, proof, player, profiles)
        check(report['playerTarget'] == target and report['unity'] == proof['unity'] == player['unity']
              and report['accepted'] and report['signatureVerified'] and report['packageId'] == proof['packageId']
              and report['packageBytes'] == proof['packageBytes'], 'Mismatched build ' + name)
        direct, entered = audit['activity'](name, report, proof)
        refs = report['apiReferences']
        check('blocked' not in refs.values(), 'Blocked member ' + name)
        present = {key for key, value in refs.items() if value in is_declared}
        reached = present & (direct | entered)
        external = {k for k in present if refs[k] == 'binding'}
        bodies = {k for k in present if refs[k] == 'managed'}
        remember_paths(paths, name, report, proof, external, bodies, direct, entered)
        remember_dependencies(signatures, witnesses, name, report, proof, present, direct, entered)
        bound.update(external)
        called.update(external & direct)
        managed.update(bodies)
        executed.update(bodies & entered)
        compiled.update(present)
        observed.update(reached)
        programs[name] = {'packageSha256': proof['packageSha256'], 'compiledSha256': digest(present),
                          'observedSha256': digest(reached), 'usageSha256': audit['snapshot_hash'](name)
                          if name in PROBES else libraries['hash_file'](ROOT / 'Validation/unity67-library/simulator' / (name + '.json'))}
    data = audit['binding_usage'](public, audit['names'](), compiled, observed)
    survey = survey_counts(public, (bound, called, managed, executed))
    scopes = module_scope(roots)
    index = engine_index(scopes, programs, paths)
    if engine is not None:
        engine.update(index)
    packages = dependency_index(targets, witnesses)
    if dependencies is not None:
        dependencies.update(packages)
    modules = module_coverage(scopes, bound, called, managed, executed)
    return dict(schema=1, modules=modules, modulesSha256=signature(modules),
                engineSha256=signature(index), dependenciesSha256=signature(packages),
                survey=survey, surveySha256=signature(survey), inputsSha256=provenance(), inputs=inputs, ambiguous=excluded,
                scriptTargets=profiles, programs=programs, bindingUsage=data, usageSha256=signature(data))


def signature(data):
    return sha256(json.dumps(data, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def verify(data, engine=None, dependencies=None):
    check(data['schema'] == 1 and data['inputsSha256'] == provenance(), 'Regenerate Unity 6.7 evidence')
    check(data['ambiguous'] == 0 and set(data['inputs']) == set(CLIENTS) | {'CompatLab'}, 'Check assemblies')
    for player in data['inputs'].values():
        check(player['target'] == 'StandaloneOSX' and player['unity'] == '6000.7.1f1'
              and player['assemblies'] >= player['compiled'] > 0, 'Inconsistent profiles')
    original = read(ROOT / 'Validation/unity67-library/declarations.json')
    check(data['inputs']['CompatLab'] == original['player'], 'Player profile')
    captures = {}
    programs = data['programs']
    profiles = script_targets()
    check(data.get('scriptTargets') == profiles, 'Verify script targets')
    check(set(programs) == set(PROBES) | set(original['packages']), 'Missing replays')
    for name, proof in records():
        usage = proof['usage']
        checked_target(name, proof, data['inputs'][source_project(name)], profiles)
        captures[name] = usage['slots'], usage['slots'] + usage['methods'], b64decode(usage['bits'], validate=True)
        row = programs[name]
        check(set(row) == {'packageSha256', 'compiledSha256', 'observedSha256', 'usageSha256'}
              and all(re.fullmatch('[0-9a-f]{64}', value) for value in row.values()), 'Invalid replay ' + name)
        check(row['packageSha256'] == proof['packageSha256'], 'Unexpected package ' + name)
        if name in PROBES:
            check(row['usageSha256'] == audit['snapshot_hash'](name), 'Check usage ' + name)
        else:
            check(row['usageSha256'] == libraries['hash_file'](ROOT / 'Validation/unity67-library/simulator' / (name + '.json'))
                  and all(row[k] == v for k, v in original['packages'][name].items()), 'Check package replay ' + name)
    check(signature(data['survey']) == data['surveySha256'], 'Check sample survey counts')
    verify_survey(data['survey'])
    check(signature(data['modules']) == data['modulesSha256'], 'Check engine module coverage')
    verify_modules(data['modules'])
    if engine is None:
        engine = read(ENGINE)
    check(signature(engine) == data['engineSha256'], 'Check player methods')
    method_status = verify_engine(engine, programs, data['modules'], captures)
    if dependencies is None:
        dependencies = read(DEPENDENCIES)
    check(signature(dependencies) == data['dependenciesSha256'], 'Check package API witnesses')
    coverage = dependency_summary(dependencies, original, captures, method_status)
    usage = data['bindingUsage']
    check(signature(usage) == data['usageSha256'], 'Check method counts')
    audit['verify_method_counts'](usage)
    check(len(usage) > 1000 and all(usage[k]['totals'][2] > 0 for k in (
        'Transform', 'Vector3', 'Quaternion', 'InputSystem.InputAction')), 'Missing observed overloads')
    return coverage


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--record', nargs=2, type=Path, metavar=('LIBRARIES', 'UNITY67'))
    mode.add_argument('--inventory', choices=sorted(ISOLATED), metavar='LAB',
                      help='print the Unity script that inventories one player profile')
    args = parser.parse_args()
    if args.inventory:
        print(inventory_script(args.inventory), end='')
        raise SystemExit
    engine = {} if args.record else read(ENGINE)
    dependencies = {} if args.record else read(DEPENDENCIES)
    data = collect(*(folder.resolve() for folder in args.record), engine=engine,
                   dependencies=dependencies) if args.record else read(OUTPUT)
    coverage = verify(data, engine, dependencies)
    if args.record:
        DEPENDENCIES.write_text(json.dumps(dependencies, separators=(',', ':')) + '\n')
        ENGINE.write_text(json.dumps(engine, separators=(',', ':')) + '\n')
        OUTPUT.write_text(json.dumps(data, separators=(',', ':')) + '\n')
    for name, row in coverage.items():
        print(name, row['installed'], 'installed calls,', row['installedRun'], 'installed executions,',
              row['observed'], '/', row['declarations'],
              'platform dependencies observed across the suite')
    print(len(data['programs']), 'signed programs,', len(data['bindingUsage']), 'declaring types')
