"""Measure public declarations reached by the installed-library survey.

Use --record with a private lab root only after recording the signed replays.
The standard check consumes public receipts and aggregated counts. It never
requires third-party sources, assemblies, project files or package manifests.
"""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
import json
import re
import runpy

ROOT = Path(__file__).resolve().parents[1]
PROOFS = ROOT / 'Validation/unity67-library'
OUTPUT = PROOFS / 'declarations.json'
audit = runpy.run_path(str(ROOT / 'tools/api-audit.py'))
check, read, digest = (audit[k] for k in ('check', 'read', 'digest'))
libraries, platform = audit['PLUGINS'], audit['PLATFORM']


def hash_file(file):
    return sha256(file.read_bytes()).hexdigest()


def provenance():
    return digest(hash_file(file) for file in (
        Path(__file__), ROOT / 'tools/api-audit.py',
        ROOT / 'Validation/Metadata/ApiReader.cs', ROOT / 'Validation/Editor/ApiInventory.cs',
        PROOFS / 'imports.json', PROOFS / 'results.json', PROOFS / 'references.json'))


def receipts():
    results = read(PROOFS / 'results.json')
    labels = {}
    for item in results['clients']:
        labels['pkg-' + item['id']] = item['receipt']
    for group, prefix in [('editor', 'source'), ('player', 'render')]:
        lane = results[group]
        check(len(lane['rows']) == 84, 'Check scene manifest')
        for item in lane['rows'] + lane['supplement']:
            if item.get('frames'):
                labels[prefix + '-' + item['id']] = item['receiptSha256']
    base = PROOFS / 'simulator'
    check({file.stem for file in base.glob('*.json')} == set(labels), 'Unaccounted library replay')
    for label, expected in labels.items():
        check(re.fullmatch(r'(?:pkg|source|render)-[a-z0-9]+', label), 'Invalid receipt label')
        file = base / (label + '.json')
        proof = read(file)
        check(hash_file(file) == expected and proof['label'] == label and
              proof['unity'] == results['unity'] and proof['signatureVerified'] is True and
              not proof['errors'] and proof['mode'] == 'Standalone' and
              proof['runner'] == 'Lens Studio Simulator' and
              0 < proof['packageBytes'] <= 25_000_000, 'Invalid replay ' + label)
        yield label, proof


def private_report(root, label):
    mode, key = label.split('-')
    if key in ('tmp28', 'dnphdrp'):
        root = root / 'HighDefinition'
    folder = root / '.work/CompatLab/Builds'
    if mode == 'pkg':
        name = (folder / ('latest-pkg' + key + '.txt')).read_text().strip()
        build = Path(name).resolve()
        check(build.parent == folder.resolve(), 'Check local export directory ' + label)
        path = build / 'report.json'
    else:
        path = folder / ('PlayerAudit' if mode == 'render' else 'PackageAudit') / (key + '.json')
    check(path.resolve() == path, 'Check local project ' + label)
    return read(path)


def counters(scope, compiled, clients, editor, player):
    scenes = editor | player
    observed = clients | scenes
    return dict(declarations=len(scope), compiled=len(scope & compiled),
                clients=len(scope & clients), editor=len(scope & editor),
                player=len(scope & player), scenes=len(scope & scenes),
                observed=len(scope & observed), unseen=len(scope - observed),
                declarationsSha256=digest(scope))


def collect(root):
    public, references, inputs, excluded = audit['inventory'](('CompatLab',), root / '.work')
    player = inputs['CompatLab']
    calls = dict(pkg=set(), source=set(), render=set())
    compiled, packages = set(), {}
    for label, proof in receipts():
        report = private_report(root, label)
        check(report['playerTarget'] == player['target'] and
              report['unity'] == player['unity'] == proof['unity'] and
              report['signatureVerified'] and report['accepted'] and
              report['packageId'] == 'dev.polyspecs.tests.' + label.replace('-', '') and
              report['packageBytes'] == proof['packageBytes'], 'Rebuild ' + label)
        invoked, entered = audit['activity'](label, report, proof)
        refs = report['apiReferences']
        check('blocked' not in refs.values(), 'Blocked member ' + label)
        built = {key for key, state in refs.items() if state in audit['DECLARATIONS']}
        compiled.update(built)
        measured = built & (invoked | entered)
        calls[label.split('-')[0]].update(measured)
        packages[label] = dict(packageSha256=proof['packageSha256'],
                               compiledSha256=digest(built), observedSha256=digest(measured))
    groups = (compiled, calls['pkg'], calls['source'], calls['render'])
    families = {}
    for family in platform + libraries:
        families[family] = {key: counters({k for k, v in public.items() if v == (family, kind)}, *groups)
                            for key, kind in (('methods', 'M'), ('fields', 'F'))}
    available = {k for k, v in public.items() if v[0] in platform}
    targets = {lib: references[lib] & available for lib in libraries}
    total = set().union(*targets.values())
    return dict(schema=1, inputsSha256=provenance(), player=player, excluded=excluded,
                families=families, packages=packages, unique=counters(total, *groups),
                platformDependencies={lib: counters(t, *groups) for lib, t in targets.items()})


def verify(data):
    def valid_hash(value):
        return bool(re.fullmatch('[a-f0-9]{64}', value))
    def validate(row):
        n, built, observed = (row[key] for key in ('declarations', 'compiled', 'observed'))
        a, b, c, scenes = (row[key] for key in ('clients', 'editor', 'player', 'scenes'))
        check(all(type(x) is int and x >= 0 for x in (n, built, observed, a, b, c, scenes, row['unseen'])),
              'Invalid declaration count')
        check(max(b, c) <= scenes <= b+c and max(a, scenes) <= observed <= min(built, a+scenes)
              and built <= n and row['unseen'] == n-observed and valid_hash(row['declarationsSha256']),
              'Inconsistent declaration counts')
    check(data['schema'] == 1 and data['inputsSha256'] == provenance(), 'Regenerate library coverage')
    evidence = dict(receipts())
    player = data['player']
    check(player['assemblies'] >= player['compiled'] > 0 and player['target'] == 'StandaloneOSX'
          and all(p['unity'] == player['unity'] for p in evidence.values()), 'Mixed player inventory')
    check(set(data['packages']) == set(evidence), 'Incomplete set of package hashes')
    for label, row in data['packages'].items():
        check(set(row) == {'packageSha256', 'compiledSha256', 'observedSha256'}
              and all(valid_hash(v) for v in row.values())
              and row['packageSha256'] == evidence[label]['packageSha256'], 'Stale coverage ' + label)
    check(set(data['families']) == set(platform+libraries), 'Missing assembly group')
    for row in data['families'].values():
        validate(row['methods'])
        validate(row['fields'])
    groups = data['platformDependencies']
    check(set(groups) == set(libraries), 'Missing library')
    for row in groups.values():
        validate(row)
        check(row['declarations'] > 0, 'Empty dependencies')
    validate(data['unique'])
    for name in ('declarations', 'compiled', 'clients', 'editor', 'player', 'scenes', 'observed', 'unseen'):
        counts = [row[name] for row in groups.values()]
        check(max(counts) <= data['unique'][name] <= sum(counts), 'Invalid union ' + name)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--record', type=Path, metavar='LAB_ROOT')
    args = parser.parse_args()
    result = collect(args.record.resolve()) if args.record else read(OUTPUT)
    verify(result)
    if args.record:
        OUTPUT.write_text(json.dumps(result, indent=2) + '\n')
    for library, group in [*result['platformDependencies'].items(), ('Unique', result['unique'])]:
        print(library, group['observed'], '/', group['declarations'], 'declarations observed')
