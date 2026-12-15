"""Audit public overloads and fields in real Unity player builds.

Run Validation/Editor/ApiInventory.cs in SampleLab and CompatLab first. Only
--record writes aggregate results. No sources, member names from private
packages, local paths or compiled dependencies are published. A reference
is evidence of compilation, never evidence that a branch ran or was correct.
"""
from argparse import ArgumentParser
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
SDK = ROOT / 'Playground/Packages/com.polyspecs.bridge'
RESULT = ROOT / 'Validation/api-surface.json'
CLIENTS = ('reach', 'timeline', 'async', 'letter', 'numbers')
REQUESTS = ('requests', 'transfer', 'http-direct', 'http-adapter', 'localfiles')
LABS = ('SampleLab', 'CompatLab')
PLUGINS = ('UniTask', 'DOTween', 'Final IK', 'Damage Numbers Pro', 'TextMesh Pro')
PLATFORM = ('UnityEngine', 'Unity packages', '.NET')
BOUNDARY = 'UnityEngine.Networking.UnityWebRequest'
HANDLERS = ('UnityWebRequestAsyncOperation', 'DownloadHandler', 'DownloadHandlerBuffer', 'DownloadHandlerTexture',
            'DownloadHandlerAudioClip', 'DownloadHandlerScript', 'DownloadHandlerFile', 'UploadHandler',
            'UploadHandlerRaw', 'UploadHandlerFile', 'DownloadedTextureParams', 'UnityWebRequestTexture',
            'UnityWebRequestMultimedia', 'MultipartFormFileSection', 'MultipartFormDataSection', 'IMultipartFormSection')
DECLARATIONS = ('binding', 'managed', 'field')


def check(value, reason):
    if not value:
        raise ValueError(reason)


def read(path):
    return json.loads(path.read_bytes())


def group(assembly, namespace):
    # Only the audit labels know the exemplars. The compiler has no mapping
    # or dispatch branch for these libraries.
    if assembly.startswith('UniTask'):
        return 'UniTask'
    if assembly == 'DOTween' or namespace.startswith('DG.Tweening'):
        return 'DOTween'
    if namespace == 'RootMotion.FinalIK' or namespace.startswith('RootMotion.FinalIK.'):
        return 'Final IK'
    if assembly == 'DamageNumbersPro':
        return 'Damage Numbers Pro'
    if assembly == 'Unity.TextMeshPro':
        return 'TextMesh Pro'
    if assembly in ('mscorlib', 'netstandard', 'System', 'Microsoft.CSharp') or assembly.startswith('System.'):
        return '.NET'
    if assembly.startswith('UnityEngine') and assembly not in ('UnityEngine.UI', 'UnityEngine.TestRunner'):
        return 'UnityEngine'
    if (assembly.startswith('Unity.') or assembly == 'UnityEngine.UI') and 'Test' not in assembly:
        return 'Unity packages'


def inventory():
    public, dependencies, inputs = {}, defaultdict(set), {}
    ambiguities = set()
    for lab in LABS:
        path = ROOT / '.work' / lab / 'Builds' / ('api-'+lab+'.tsv')
        info = read(path.with_suffix('.tsv.json'))
        check(info['lab'] == lab and info['size'] == path.stat().st_size, 'Incomplete survey of '+lab)
        check(info['compiled'] == info['sources'] and info['sources'] > 0, 'Player compilation missing assemblies')
        assemblies = 0
        with path.open(encoding='utf-8-sig') as rows:
            for row in rows:
                cols = row.rstrip('\r\n').split('\t')
                kind, owner, namespace = cols[:3]
                if kind == 'A':
                    assemblies += 1
                    continue
                family = group(owner, namespace)
                if not family:
                    continue
                if kind == 'R':
                    if family in PLUGINS:
                        dependencies[family].add(cols[3])
                    continue
                check(kind in ('M', 'F') and len(cols) == 5, 'Invalid metadata row')
                key = cols[3]+'::'+cols[4]
                if key in public and public[key] != (family,kind):
                    ambiguities.add(key)
                public[key] = (family,kind)
        check(assemblies == info['assemblies'], 'Incomplete module list')
        inputs[lab] = {k:info[k] for k in ('unity','target','assemblies','compiled')}
    for key in ambiguities:
        public.pop(key)
    check(len({(v['unity'],v['target']) for v in inputs.values()}) == 1, 'Different Unity installations')
    return public, dependencies, inputs, len(ambiguities)


def digest(lines):
    return sha256(('\n'.join(sorted(lines))+'\n').encode()).hexdigest()


def source_digest():
    sources = [ROOT/'Validation/Metadata/ApiReader.cs',ROOT/'Validation/Editor/ApiInventory.cs',
               SDK/'Editor/ManagedCode.cs',SDK/'Editor/BuildModel.cs',SDK/'Runtime~/bindings.json',Path(__file__)]
    return digest(p.name+':'+sha256(p.read_bytes()).hexdigest() for p in sources)


def fixtures():
    for label in REQUESTS:
        yield label, 'SampleLab', 'request' if label=='requests' else label
    for key in CLIENTS:
        yield 'pkg-'+key, 'CompatLab', 'pkg'+key


def scenes():
    """Original third-party applications are a separate stratum from the five client programs."""
    measured = read(ROOT / 'Validation/package-survey.json')
    manifest = read(ROOT / 'Validation/Packages/scenes.json')
    keys = {key for group in manifest.values() for key in group}
    check(len(keys) == len(measured['rows']) == 84 and keys == {x['id'] for x in measured['rows']},
          'Refresh the full project comparison before recording declarations')
    for row in measured['rows']:
        if 'blocked' not in row:
            yield 'source-' + row['id'], 'CompatLab', 'source' + row['id']
    for key in ('chat', 'menu'):
        yield 'controls-' + key, 'CompatLab', 'controls' + key


def proof_id(label):
    record = read(ROOT/'Validation/simulator'/(label+'.json'))
    check(record['label']==label and record['mode']=='Standalone' and record['signatureVerified'] is True
          and record['errors']==0 and record['runner']=='Lens Studio Simulator'
          and 0 < record['packageBytes'] <= 25_000_000, 'Incomplete receipt '+label)
    return record['packageSha256']


def names():
    return {k:set(v.split()) for k,v in read(SDK/'Runtime~/bindings.json').items()}


def advertised(key, bindings):
    owner,member = key.split('::',1)
    if member.startswith('@'):
        return False
    name = member.split('(')[0].split('#')[0]
    return name in bindings.get(owner.removeprefix('UnityEngine.'),())


def collect(strict, gaps):
    public, imports, inputs, excluded = inventory()
    bindings = names()
    receipts, refs, by_lab = {}, defaultdict(set), defaultdict(set)
    scene_refs, added = defaultdict(set), {}
    extra = list(scenes()) if strict or (ROOT / 'Validation/package-survey.json').is_file() else []
    for label, lab, pointer in list(fixtures()) + extra:
        base=ROOT/'.work'/lab/'Builds'
        link=base/('latest-'+pointer+'.txt')
        if not link.exists() and not strict:
            continue
        build = Path(link.read_text().strip()).resolve()
        check(build.parent==base.resolve(), 'Check build location for '+label)
        report = read(build/'report.json')
        if not report.get('apiReferences') and not strict:
            continue
        check(report['signatureVerified'] and report['accepted'] and report['playerTarget']==inputs[lab]['target'],
              'Unsigned or non-player test '+label)
        if strict:
            check(report['sha256']==proof_id(label), 'Retest the signed build '+label)
        seen = report['apiReferences']
        check('blocked' not in seen.values(), 'Blocked member in signed test '+label)
        scene = label.startswith(('source-', 'controls-'))
        out = added if scene else receipts
        out[label] = {'packageSha256':report['sha256'], 'referencesSha256':digest(k+' '+v for k,v in seen.items())}
        for key, state in seen.items():
            if state in DECLARATIONS and key in public:
                if scene:
                    scene_refs[key].add(state)
                else:
                    refs[key].add(state)
                    by_lab[lab].add(key)
    families, external = {}, {}
    for family in PLATFORM+PLUGINS:
        scope={k for k,v in public.items() if v[0]==family}
        methods={k for k in scope if public[k][1]=='M'}
        fields=scope-methods
        used=scope.intersection(refs)
        families[family]=dict(methods=len(methods),fields=len(fields),referencedMethods=len(used & methods),
                              referencedFields=len(used & fields),declarationsSha256=digest(scope))
        observed = scope.intersection(scene_refs)
        families[family].update(sceneMethods=len(observed & methods),sceneFields=len(observed & fields),
                                combinedMethods=len((observed | used) & methods),
                                combinedFields=len((observed | used) & fields))
        if family in PLATFORM:
            candidates={k for k in methods if advertised(k,bindings)}
            families[family].update(matchingName=len(candidates),matchingNameUnused=len(candidates-used))
        else:
            # Count metadata references in all installed package IL, even
            # branches the test never enters. Only count public declarations
            # resolved against an exact signature in the player inventory.
            targets={k for k in imports[family] if k in public and public[k][0] in PLATFORM}
            overlap=targets & by_lab['CompatLab']
            scene_overlap=targets.intersection(scene_refs)
            external[family]=dict(referencedByLibrary=len(targets),alsoInClients=len(overlap),
                                  outsideClients=len(targets-overlap),alsoInScenes=len(scene_overlap),
                                  outsideBoth=len(targets-overlap-scene_overlap),dependenciesSha256=digest(targets))
            if gaps and (gaps==family or gaps=='all'):
                missing=Counter(key.split('::')[0] for key in targets-overlap)
                print(family,missing.most_common(24))
    web = {}
    for label, owners in [('request',{BOUNDARY}), ('handlers',{'UnityEngine.Networking.'+h for h in HANDLERS}|{'UnityEngine.WWWForm'}),
                          ('assetBundles',{'UnityEngine.Networking.'+h for h in ('UnityWebRequestAssetBundle','DownloadHandlerAssetBundle')})]:
        scope={k for k in public if k.split('::')[0] in owners}
        web[label]=dict(declarations=len(scope),referenced=len(scope & by_lab['SampleLab']))
        if gaps=='http':
            print(label,sorted(scope-by_lab['SampleLab']))
    return dict(schema=2, sourcesSha256=source_digest(), inputs=inputs, ambiguous=excluded, families=families,
                platformDependencies=external, requests=web, clients=receipts, scenes=added)


def verify(data):
    check(data['schema']==2 and data['sourcesSha256']==source_digest(), 'Regenerate inventory from the current player')
    check(set(data['clients'])=={k for k,_,_ in fixtures()}, 'Missing client')
    check(set(data['scenes'])=={k for k,_,_ in scenes()}, 'Missing scene receipt')
    for label, receipt in {**data['clients'], **data['scenes']}.items():
        check(receipt['packageSha256']==proof_id(label), 'Build mismatch '+label)
        check(re.fullmatch('[0-9a-f]{64}',receipt['referencesSha256']), 'Reference digest')
    check(set(data['inputs'])==set(LABS) and all(x['assemblies']>=x['compiled']>0 for x in data['inputs'].values()),
          'Survey at least both players')
    check(set(data['families'])==set(PLATFORM+PLUGINS), 'Incomplete declaration survey')
    check(set(data['platformDependencies'])==set(PLUGINS), 'Missing library')
    for key,v in data['families'].items():
        check(v['methods']>=v['referencedMethods']>0 and v['fields']>=v['referencedFields']>=0, 'Invalid survey '+key)
        check(re.fullmatch('[0-9a-f]{64}',v['declarationsSha256']), 'Missing public declarations')
        for suffix in ('Methods','Fields'):
            a,b,union=v['scene'+suffix],v['referenced'+suffix],v['combined'+suffix]
            check(0<=a and max(a,b)<=union<=min(a+b,v[suffix.lower()]), 'Impossible combined count for '+key)
        if key in PLATFORM:
            check(0<=v['matchingNameUnused']<=v['matchingName']<=v['methods'], 'Name counts')
        else:
            deps=data['platformDependencies'][key]
            check(deps['referencedByLibrary']==deps['outsideClients']+deps['alsoInClients']
                  and deps['outsideClients']>=0 and deps['alsoInClients']>0
                  and 0<=deps['alsoInScenes']<=deps['referencedByLibrary']
                  and 0<=deps['outsideBoth']<=deps['outsideClients']
                  and 0<=deps['outsideClients']-deps['outsideBoth']<=deps['alsoInScenes'], 'Missing library dependencies')
    web=data['requests']
    check(web['request']['declarations']>=85 and web['request']['declarations']==web['request']['referenced'],
          'Exercise every UnityWebRequest declaration in the transfer clients')
    check(all(0<=v['referenced']<=v['declarations'] for v in web.values()), 'Invalid request counters')


if __name__=='__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--record',action='store_true')
    parser.add_argument('--inspect', choices=PLUGINS+('all','http'),help='Private inventory including untested builds')
    args=parser.parse_args()
    if args.inspect:
        check(not args.record, 'Use --record after verification')
        data=collect(False,args.inspect)
    else:
        data=collect(True,None) if args.record else read(RESULT)
        verify(data)
        if args.record:
            RESULT.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
    for name,row in data['families'].items():
        print(name, row['referencedMethods'],'of',row['methods'],'public method declarations referenced,',
              row['referencedFields'],'of',row['fields'],'fields')
    for name,row in data['requests'].items():
        print(name, row['referenced'],'of',row['declarations'],'declarations referenced')
