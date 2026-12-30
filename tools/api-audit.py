"""Audit public overloads and fields in real Unity player builds.

Run Validation/Editor/ApiInventory.cs in SampleLab and CompatLab first. Only
--record writes aggregate results. No sources, member names from private
packages, local paths or compiled dependencies are published. A reference
is evidence of compilation, never evidence that a branch ran or was correct.
"""
from argparse import ArgumentParser
from base64 import b64decode
from collections import Counter, defaultdict
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
SDK = ROOT / 'Playground/Packages/com.polyspecs.bridge'
RESULT = ROOT / 'Validation/api-surface.json'
CLIENTS = ('catalog', 'channels', 'detail', 'focus', 'widgets', 'panels', 'dispatch', 'pipeline', 'gait', 'ticker', 'signals', 'prism', 'hops', 'badges', 'reach', 'timeline', 'async', 'letter', 'numbers', 'ribbons', 'curves', 'asyncflow', 'streams', 'buffers', 'batch')
REQUESTS = ('requests', 'transfer', 'http-direct', 'http-adapter', 'localfiles', 'headers', 'ownership', 'bundle', 'downloads', 'freight', 'versions')
PROBES = (
    'audio-download', 'sample-data', 'audio-meter', 'lexical', 'lanes-physx', 'lanes-compact',
    'tasks', 'cooperation', 'exception', 'guideexamples', 'forms', 'worldtext', 'linq', 'digest', 'imports', 'ranges', 'memoryviews', 'hashing', 'binaryio',
    'chario', 'fileio', 'folders', 'tuples', 'framework', 'metadata', 'ordering', 'copies', 'timers', 'phases',
    'stepper', 'mass', 'readback', 'uploads', 'affine', 'scale', 'interpolation', 'contacts', 'physicsworlds', 'raysurfaces', 'sweep', 'swing',
    'graphicsprofile', 'surface', 'kernel', 'texels', 'texelvolumes',
    'layoutgroups', 'masks', 'keycaps', 'selection', 'choices',
)
FEATURES = (
    'UnityEngine.AudioClip', 'UnityEngine.AudioSource', 'UnityEngine.AudioListener', 'UnityEngine.AudioSettings',
    'System.String', 'System.StringComparer', 'System.Collections.Generic.SortedDictionary`2',
    'System.Collections.Generic.SortedList`2', 'System.Collections.Generic.SortedSet`1',
    'UnityEngine.Rendering.AsyncGPUReadback', 'UnityEngine.Rendering.AsyncGPUReadbackRequest',
    'UnityEngine.Rendering.CommandBuffer',
    'System.IO.Stream',
    'System.IO.MemoryStream',
    'System.IO.FileStream',
    'System.IO.BufferedStream',
    'System.IO.File',
    'System.IO.Directory',
    'System.IO.FileSystemInfo',
    'System.IO.DirectoryInfo',
    'System.IO.FileInfo',
    'System.IO.Path',
    'System.IO.BinaryReader',
    'System.IO.BinaryWriter',
    'System.IO.StreamReader',
    'System.IO.StreamWriter',
    'System.Text.Encoding',
    'System.Linq.Enumerable',
    'System.Array',
    'System.Guid',
    'System.Enum',
    'System.Random',
    'System.Reflection.MemberInfo',
    'System.Reflection.FieldInfo',
    'System.Runtime.InteropServices.Marshal',
    'Unity.Collections.LowLevel.Unsafe.UnsafeUtility',
    'UnityEngine.AssetBundle',
    'UnityEngine.Caching',
    'UnityEngine.Cache',
    'UnityEngine.Hash128',
    'UnityEngine.AssetBundleManifest',
    'UnityEngine.CachedAssetBundle',
    'UnityEngine.BuildCompression',
    'UnityEngine.Object',
    'UnityEngine.MonoBehaviour', 'UnityEngine.GameObject',
    'UnityEngine.Rigidbody2D', 'UnityEngine.Rigidbody', 'UnityEngine.SpriteRenderer',
    'UnityEngine.Rect', 'UnityEngine.RectOffset', 'UnityEngine.Renderer',
    'UnityEngine.UI.DefaultControls', 'UnityEngine.UI.ScrollRect', 'UnityEngine.UI.Shadow', 'UnityEngine.UI.Outline',
    'UnityEngine.Playables.PlayableDirector',
    'System.Threading.CancellationTokenSource', 'System.Threading.CancellationToken',
    'System.Threading.CancellationTokenRegistration',
    'System.Threading.AsyncLocal`1',
    'System.Threading.AsyncLocalValueChangedArgs`1',
    'System.Threading.ThreadPool',
    'System.Threading.RegisteredWaitHandle',
    'System.Threading.Timer',
    'System.Threading.WaitHandle',
    'System.Threading.EventWaitHandle',
    'System.Threading.ManualResetEvent',
    'System.Threading.AutoResetEvent',
    'System.Threading.Mutex',
    'System.Threading.Semaphore',
    'System.Threading.ManualResetEventSlim',
    'System.Threading.CountdownEvent',
    'System.Threading.SemaphoreSlim',
    'UnityEngine.UI.Button',
    'UnityEngine.UI.Toggle',
    'UnityEngine.UI.ToggleGroup',
    'UnityEngine.UI.Slider',
    'UnityEngine.UI.Scrollbar',
    'UnityEngine.UI.Dropdown',
    'UnityEngine.UI.InputField',
    'UnityEngine.UI.Selectable',
    'UnityEngine.UI.Text',
    'UnityEngine.UI.Graphic',
    'UnityEngine.UI.Image',
    'UnityEngine.UI.RawImage',
    'UnityEngine.UI.Mask',
    'System.IObservable`1', 'System.IObserver`1',
    'UnityEngine.PhysicsScene',
    'UnityEngine.PhysicsScene2D',
    'UnityEngine.Physics',
    'UnityEngine.Texture2D',
    'UnityEngine.Texture3D',
    'UnityEngine.Texture2DArray',
    'UnityEngine.RenderTexture',
    'UnityEngine.ComputeShader',
    'UnityEngine.ComputeBuffer',
    'UnityEngine.GraphicsBuffer',
    'UnityEngine.Graphics',
    'UnityEngine.Camera',
    'UnityEngine.Experimental.Rendering.GraphicsFormatUtility',
    'UnityEngine.UI.RectMask2D',
    'UnityEngine.UI.MaskableGraphic',
    'UnityEngine.UI.LayoutUtility',
    'UnityEngine.CanvasRenderer',
    'UnityEngine.Transform',
    'UnityEngine.Quaternion',
    'UnityEngine.Matrix4x4',
    'UnityEngine.Mathf',
    'UnityEngine.Animator',
    'UnityEngine.Mesh',
    'UnityEngine.Material',
    'UnityEngine.Sprite',
    'UnityEngine.XR.XRSettings',
    'System.Threading.Tasks.Task', 'System.Threading.Tasks.Task`1', 'System.Threading.Tasks.TaskFactory', 'System.Threading.Tasks.TaskFactory`1', 'System.Threading.Tasks.TaskCompletionSource`1', 'System.Threading.Tasks.TaskScheduler', 'System.Threading.Tasks.ValueTask', 'System.Threading.Tasks.ValueTask`1',
    'System.Type', 'System.ArraySegment`1', 'System.Span`1', 'System.ReadOnlySpan`1', 'System.Memory`1', 'System.ReadOnlyMemory`1', 'System.MemoryExtensions', 'System.Index', 'System.Range',
    'System.Buffers.ArrayPool`1',
    'UnityEngine.Awaitable', 'UnityEngine.Awaitable`1', 'UnityEngine.AwaitableCompletionSource', 'UnityEngine.AwaitableCompletionSource`1', 'UnityEngine.AnimationCurve', 'UnityEngine.Gradient', 'UnityEngine.TrailRenderer', 'UnityEngine.LineRenderer', 'UnityEngine.Light', 'UnityEngine.Font', 'UnityEngine.TextMesh',
)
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


def inventory_rows(path, size):
    """Stream a fresh Unity inventory or its lossless, size-checked archive."""
    check(type(size) is int and size > 0, 'Invalid inventory size')
    if path.exists():
        check(path.stat().st_size == size, 'Incomplete survey of ' + path.name)
        handle = path.open(encoding='utf-8-sig')
    else:
        handle = gzip.open(path.with_suffix('.tsv.gz'), 'rt', encoding='utf-8-sig')
    with handle:
        yield from handle
        # Compare byte counts after UTF-8 BOM handling and newline conversion.
        check(handle.buffer.tell() == size, 'Incomplete survey of ' + path.name)


def inventory(labs=LABS, workspace=ROOT/'.work', *, projects=None):
    public, dependencies, inputs = {}, defaultdict(set), {}
    ambiguities = set()
    for lab in labs:
        project = projects[lab] if projects is not None else workspace / lab
        path = project / 'Builds' / ('api-'+lab+'.tsv')
        info = read(path.with_suffix('.tsv.json'))
        check(info['lab'] == lab, 'Unexpected survey of '+lab)
        check(info['compiled'] == info['sources'] and info['sources'] > 0, 'Player compilation missing assemblies')
        assemblies = 0
        for row in inventory_rows(path, info['size']):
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
               SDK/'Editor/ManagedCode.cs',SDK/'Editor/BuildModel.cs',SDK/'Editor/ScriptCompiler.cs',
               SDK/'Runtime~/bindings.json',SDK/'Runtime~/apiUsage.js',SDK/'Tools~/api-usage.mjs',Path(__file__)]
    return digest(p.name+':'+sha256(p.read_bytes()).hexdigest() for p in sources)


def fixtures():
    for label in REQUESTS:
        yield label, 'SampleLab', 'request' if label=='requests' else label
    keys = {'sample-data':'voices', 'audio-meter':'meter', 'audio-download':'wave'}
    for label in PROBES:
        yield label, 'SampleLab', keys.get(label,label)
    for key in CLIENTS:
        yield 'pkg-'+key, 'CompatLab', 'pkg'+key


def scenes():
    """Original third-party applications are a separate stratum from the client programs."""
    measured = read(ROOT / 'Validation/package-survey.json')
    manifest = read(ROOT / 'Validation/Packages/scenes.json')
    keys = {key for group in manifest.values() for key in group}
    check(len(keys) == len(measured['rows']) == 84 and keys == {x['id'] for x in measured['rows']},
          'Refresh the full project comparison before recording declarations')
    for row in measured['rows']:
        if 'blocked' not in row:
            yield 'source-' + row['id'], 'CompatLab', 'source' + row['id']
    player = measured['player']['rows']
    check(len(player) == 84 and keys == {x['id'] for x in player}, 'Incomplete player comparison')
    for row in player:
        if row.get('frames'):
            yield 'render-' + row['id'], 'CompatLab', 'render' + row['id']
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


def binding_usage(public, bindings, compiled, seen):
    """Count method declarations. Never expose private names or signatures."""
    rows = {}
    for signature, (group_name, kind) in public.items():
        if kind != 'M' or group_name not in PLATFORM:
            continue
        owner, symbol = signature.split('::', 1)
        key = owner.removeprefix('UnityEngine.')
        if key not in bindings:
            continue
        name = symbol.split('(')[0].split('#')[0]
        row = rows.setdefault(key, {'totals':[0, 0, 0], 'members':{}})
        groups = [row['totals']]
        if name in bindings[key]:
            groups.append(row['members'].setdefault(name, [0, 0, 0]))
        for counts in groups:
            counts[0] += 1
            counts[1] += signature in compiled
            counts[2] += signature in seen
    return {key:{'totals':row['totals'], 'members':dict(sorted(row['members'].items()))}
            for key, row in sorted(rows.items())}


def verify_method_counts(evidence):
    listed = names()
    def validate(values):
        check(isinstance(values, list) and len(values)==3 and all(type(n) is int for n in values)
              and 0<=values[2]<=values[1]<=values[0] and values[0]>0, 'Invalid method counters')
    check(evidence and evidence.keys()<=listed.keys(), 'Unlisted declaring type')
    for key, row in evidence.items():
        check(set(row)=={'totals', 'members'} and row['members'].keys()<=listed[key], 'Unexpected binding '+key)
        validate(row['totals'])
        for values in row['members'].values():
            validate(values)
        other=[n-sum(v[i] for v in row['members'].values()) for i,n in enumerate(row['totals'])]
        check(0<=other[2]<=other[1]<=other[0], 'Inconsistent method totals for '+key)


def verify_binding_usage(data):
    evidence = data['bindingUsage']
    verify_method_counts(evidence)
    for owner, row in data['features'].items():
        key=owner.removeprefix('UnityEngine.')
        if key in evidence:
            declared, compiled, observed=evidence[key]['totals']
            # The per-type feature inventory may also contain public fields.
            check(declared<=row['declarations'] and compiled<=row['combined'] and observed<=row['observedTogether'],
                  'Inflated binding coverage for '+owner)
    for key, target in [('Networking.UnityWebRequest',85), ('Rendering.AsyncGPUReadback',57),
                        ('Rendering.AsyncGPUReadbackRequest',12)]:
        check(evidence[key]['totals']==[target]*3, 'A previously exercised overload is missing for '+key)


def activity(label, report, record=None):
    """Verify the bitmap against the exact compiler output before aggregating."""
    if record is None:
        record=read(ROOT/'Validation/simulator'/(label+'.json'))
    check(report['sha256']==record['packageSha256'], 'Stale API usage '+label)
    snap=record['usage']
    slots,methods=report['apiUsageSlots'],report['methods']
    check(snap['id']==report['apiUsageId'] and re.fullmatch('[0-9a-f]{64}',snap['id']), 'Usage identity '+label)
    check(snap['slots']==len(slots)==len(set(slots))==snap['siteDeclarations'] and
          snap['methods']==methods==snap['emittedMethods']==record['methods'], 'Usage shape '+label)
    bits=b64decode(snap['bits'],validate=True)
    n=len(slots)+methods
    check(len(bits)==(n+7)//8 and (n%8==0 or not (bits[-1]>>(n%8))), 'Usage padding '+label)
    def hit(i):
        return bits[i//8] & 1<<(i%8)
    direct={key for i,key in enumerate(slots) if hit(i)}
    reached={i for i in range(methods) if hit(i+len(slots))}
    declarations=report['emittedDeclarations']
    bodies={key for key,ids in declarations.items() if reached.intersection(ids)}
    check(snap['reached']==len(direct)>0 and snap['entered']==len(reached)>0 and
          snap['enteredPublicDeclarations']==len(bodies), 'Usage counts '+label)
    check(set(slots)<=set(report['apiReferences']) and bodies<=set(report['apiReferences']), 'Usage overlap '+label)
    if label.startswith('pkg-'):
        comparison=record['comparison']
        owned=set(report['apiUsageAssemblies'][comparison['owner']])
        included=set(comparison['dependencyIds'])
        entered=len(reached & included)
        check(included<=owned and len(included)==comparison['dependencyMethods'] and
              comparison['metrics']['dependencyEntered']==entered>0, 'No package method entry '+label)
    return direct, bodies


def snapshot_hash(label):
    snap=read(ROOT/'Validation/simulator'/(label+'.json'))['usage']
    return sha256(json.dumps(snap,sort_keys=True,separators=(',',':')).encode()).hexdigest()


def instrumented(label):
    return label in REQUESTS or label in PROBES or label.startswith(('pkg-','source-','render-','controls-'))


def collect(strict, gaps):
    public, imports, inputs, excluded = inventory()
    bindings = names()
    receipts, refs, by_lab = {}, defaultdict(set), defaultdict(set)
    scene_refs, added = defaultdict(set), {}
    sites, bodies = defaultdict(set), defaultdict(set)
    graphics, exercised = {}, set()
    survey = read(ROOT/'Validation/package-survey.json') if (ROOT/'Validation/package-survey.json').is_file() else {}
    extra = list(scenes()) if strict or 'player' in survey else []
    matched = {'render-'+row['id'] for row in survey.get('player',{}).get('rows',[]) if row.get('matched')}
    # The HDRP project uses the same standalone target. Only the physical
    # location of the original-scene reports differs from the primary lab.
    profiles = read(ROOT/'Validation/Packages/environments.json')
    check(profiles['package']=='com.unity.render-pipelines.high-definition','Unknown scene environment')
    hdrp = {row['id'] for row in profiles['scenes']}
    scene_calls, player_calls = set(), set()
    for label, lab, pointer in list(fixtures()) + extra:
        base=ROOT/'.work'/lab/'Builds'
        link=base/('latest-'+pointer+'.txt')
        if label.startswith(('source-', 'render-')):
            # PackageProjects writes an identical private copy of each report.
            # The matching SPK and editor project can be retired after replay.
            kind, key=label.split('-',1)
            check(re.fullmatch('[a-z0-9]{1,32}',key), 'Scene identifier')
            if key in hdrp:
                base=ROOT/'.work/HighDefinition/.work/CompatLab/Builds'
            audit=base/('PackageAudit' if kind=='source' else 'PlayerAudit')/(key+'.json')
            if not strict and not audit.exists():
                continue
            check(audit.resolve()==audit, 'Check private audit location for '+label)
            report=read(audit)
            check(report['packageId']=='dev.polyspecs.tests.'+kind+key,'Wrong archived report')
        else:
            if not link.exists() and not strict:
                continue
            build = Path(link.read_text().strip()).resolve()
            expected = base.resolve()/'Tests' if label in {'keycaps','selection','choices'} else base.resolve()
            check(build.parent==expected, 'Check build location for '+label)
            report = read(build/'report.json')
        if not report.get('apiReferences') and not strict:
            continue
        check(report['signatureVerified'] and report['accepted'] and report['playerTarget']==inputs[lab]['target'],
              'Unsigned or non-player test '+label)
        if strict:
            check(report['sha256']==proof_id(label), 'Retest the signed build '+label)
        seen = report['apiReferences']
        check('blocked' not in seen.values(), 'Blocked member in signed test '+label)
        scene = label.startswith(('source-', 'render-', 'controls-'))
        out = added if scene else receipts
        out[label] = {'packageSha256':report['sha256'], 'referencesSha256':digest(k+' '+v for k,v in seen.items())}
        if instrumented(label) and (strict or report.get('apiUsageId') and
                                    (ROOT/'Validation/simulator'/(label+'.json')).is_file() and report['sha256']==proof_id(label)):
            direct, entered=activity(label,report)
            if scene:
                scene_calls.update(direct|entered)
                if label in matched:
                    player_calls.update(direct|entered)
            else:
                exercised.update(direct|entered)
            # Each transfer suite has its own denominator. Executing a
            # method in a different suite cannot satisfy a missing test.
            if label=='readback':
                for owner in ('AsyncGPUReadback', 'AsyncGPUReadbackRequest', 'CommandBuffer'):
                    prefix='UnityEngine.Rendering.'+owner+'::'
                    scope={k for k in public if k.startswith(prefix) and
                           (owner!='CommandBuffer' or k[len(prefix):].startswith(('RequestAsyncReadback','WaitAllAsyncReadbackRequests')))}
                    graphics[owner]=dict(declarations=len(scope), declarationsSha256=digest(scope),
                                         reached=len(scope & direct), unobserved=sorted(scope-direct))
            elif label in REQUESTS or label.startswith('pkg-'):
                sites[lab].update(direct)
                bodies[lab].update(entered)
            out[label]['usageSha256']=snapshot_hash(label)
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
        for suffix, declarations in [('Methods',methods),('Fields',fields)]:
            families[family]['observedClient'+suffix]=len(exercised&declarations)
            families[family]['observedScene'+suffix]=len(scene_calls&declarations)
            families[family]['observedMatchedPlayer'+suffix]=len(player_calls&declarations)
            families[family]['observedCombined'+suffix]=len((scene_calls|exercised)&declarations)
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
            # A client can use more than one package. Count the observed
            # intersection, without attributing an individual call to a library.
            tested=targets & (sites['CompatLab'] | bodies['CompatLab'])
            external[family].update(exercisedInClients=len(tested),
                                    outsideObservedClients=len(targets-tested),
                                    exercisedInScenes=len(targets & scene_calls),
                                    exercisedInMatchedPlayers=len(targets & player_calls),
                                    exercisedTogether=len(targets & (tested | scene_calls)),
                                    outsideObserved=len(targets-tested-scene_calls))
            if gaps and (gaps==family or gaps=='all'):
                missing=Counter(key.split('::')[0] for key in targets-overlap)
                print(family,missing.most_common(24))
    web = {}
    for label, owners in [('request',{BOUNDARY}), ('handlers',{'UnityEngine.Networking.'+h for h in HANDLERS}|{'UnityEngine.WWWForm'}),
                          ('assetBundles',{'UnityEngine.Networking.'+h for h in ('UnityWebRequestAssetBundle','DownloadHandlerAssetBundle')})]:
        scope={k for k in public if k.split('::')[0] in owners}
        direct=scope & sites['SampleLab']
        entered=scope & bodies['SampleLab']
        tested=direct | entered
        web[label]=dict(declarations=len(scope),referenced=len(scope & by_lab['SampleLab']),
                        executedSites=len(direct),enteredBodies=len(entered),exercised=len(tested),
                        unobserved=sorted(scope-tested))
        if gaps=='http':
            print(label, 'unreferenced',sorted(scope-by_lab['SampleLab']), 'not observed',sorted(scope-tested))
    # The denominator is the actual public declaration inventory. Matching
    # a name in the dispatch table says nothing about a particular overload.
    features = {}
    for owner in FEATURES:
        scope = {k for k in public if k.split('::')[0]==owner}
        check(scope,'Missing declaration set for '+owner)
        compiled = scope.intersection(refs)
        original = scope.intersection(scene_refs)
        features[owner] = dict(declarations=len(scope), clients=len(compiled), scenes=len(original),
                               combined=len(compiled|original), exercised=len(scope & exercised),
                               observedScenes=len(scope & scene_calls), observedMatchedPlayers=len(scope & player_calls),
                               observedTogether=len(scope & (exercised|scene_calls)),
                               declarationsSha256=digest(scope))
        if gaps=='features':
            print(owner, sorted(scope-compiled-original))
    return dict(schema=4, features=features, sourcesSha256=source_digest(), inputs=inputs, ambiguous=excluded, families=families,
                bindingUsage=binding_usage(public, bindings, refs.keys()|scene_refs.keys(), exercised|scene_calls),
                platformDependencies=external, requests=web, readback=graphics, clients=receipts, scenes=added)


def verify(data):
    check(data['schema']==4 and data['sourcesSha256']==source_digest(), 'Regenerate inventory from the current player')
    check(set(data['clients'])=={k for k,_,_ in fixtures()}, 'Missing client')
    check(set(data['scenes'])=={k for k,_,_ in scenes()}, 'Missing scene receipt')
    for label, receipt in {**data['clients'], **data['scenes']}.items():
        check(receipt['packageSha256']==proof_id(label), 'Build mismatch '+label)
        check(re.fullmatch('[0-9a-f]{64}',receipt['referencesSha256']), 'Reference digest')
        if instrumented(label):
            check(receipt['usageSha256']==snapshot_hash(label),'Usage changed '+label)
    check(set(data['inputs'])==set(LABS) and all(x['assemblies']>=x['compiled']>0 for x in data['inputs'].values()),
          'Survey at least both players')
    check(set(data['families'])==set(PLATFORM+PLUGINS), 'Incomplete declaration survey')
    check(set(data['platformDependencies'])==set(PLUGINS), 'Missing library')
    verify_binding_usage(data)
    def counts(a,b,n,x,y,p,u,message):
        check(0<=x<=a and 0<=p<=y<=b and max(x,y)<=u<=min(x+y,n), message)
    for key,v in data['families'].items():
        check(v['methods']>=v['referencedMethods']>0 and v['fields']>=v['referencedFields']>=0, 'Invalid survey '+key)
        check(re.fullmatch('[0-9a-f]{64}',v['declarationsSha256']), 'Missing public declarations')
        for suffix in ('Methods','Fields'):
            a,b,union=v['scene'+suffix],v['referenced'+suffix],v['combined'+suffix]
            counts(b,a,union,v['observedClient'+suffix],v['observedScene'+suffix],
                   v['observedMatchedPlayer'+suffix],v['observedCombined'+suffix], 'Invalid observation count '+key)
            check(0<=a and max(a,b)<=union<=min(a+b,v[suffix.lower()]), 'Impossible combined count for '+key)
        if key in PLATFORM:
            check(0<=v['matchingNameUnused']<=v['matchingName']<=v['methods'], 'Name counts')
        else:
            deps=data['platformDependencies'][key]
            counts(deps['alsoInClients'],deps['alsoInScenes'],deps['referencedByLibrary']-deps['outsideBoth'],
                   deps['exercisedInClients'],deps['exercisedInScenes'],deps['exercisedInMatchedPlayers'],
                   deps['exercisedTogether'],'Invalid package observation count '+key)
            check(deps['exercisedTogether']+deps['outsideObserved']==deps['referencedByLibrary'],'Dependency count '+key)
            check(0<=deps['exercisedInClients']<=deps['alsoInClients'] and
                  deps['outsideObservedClients']+deps['exercisedInClients']==deps['referencedByLibrary'],
                  'Impossible observed library dependency overlap '+key)
            check(deps['referencedByLibrary']==deps['outsideClients']+deps['alsoInClients']
                  and deps['outsideClients']>=0 and deps['alsoInClients']>0
                  and 0<=deps['alsoInScenes']<=deps['referencedByLibrary']
                  and 0<=deps['outsideBoth']<=deps['outsideClients']
                  and 0<=deps['outsideClients']-deps['outsideBoth']<=deps['alsoInScenes'], 'Missing library dependencies')
    check(set(data['features'])==set(FEATURES), 'Missing API family')
    for owner, group in data['features'].items():
        a,b,n=group['clients'],group['scenes'],group['combined']
        counts(a,b,n,group['exercised'],group['observedScenes'],group['observedMatchedPlayers'],
               group['observedTogether'],'Invalid feature observation count '+owner)
        check(0 <= min(a,b) and 0 <= group['exercised'] <= a
              and max(a,b) <= n <= min(a+b,group['declarations'])
              and group['declarations']>0 and re.fullmatch('[a-f0-9]{64}',group['declarationsSha256']),
              'Impossible declaration counts for '+owner)
    sizes={'AsyncGPUReadback':57, 'AsyncGPUReadbackRequest':12, 'CommandBuffer':34}
    check(data['readback'].keys()==sizes.keys(), 'Missing readback group')
    for owner, minimum in sizes.items():
        row=data['readback'][owner]
        check(minimum<=row['declarations']==row['reached'] and row['unobserved']==[]
              and re.fullmatch('[a-f0-9]{64}',row['declarationsSha256']), 'Missing readback overload '+owner)
        if owner!='CommandBuffer':
            inventory_row=data['features']['UnityEngine.Rendering.'+owner]
            check(row['declarationsSha256']==inventory_row['declarationsSha256']
                  and row['declarations']==inventory_row['declarations'], 'Readback denominator changed')
    web=data['requests']
    check(web['request']['declarations']>=85 and web['request']['declarations']==web['request']['referenced'],
          'Exercise every UnityWebRequest declaration in the transfer clients')
    for group,minimum in (('handlers',93),('assetBundles',20)):
        check(web[group]['declarations']>=minimum and web[group]['referenced']==web[group]['declarations'],
              'Exercise the full '+group+' surface in the transfer clients')
    for group,v in web.items():
        site,body,union=v['executedSites'],v['enteredBodies'],v['exercised']
        check(union==v['declarations'], 'Unobserved public request declaration on '+group)
        check(0<=min(site,body) and max(site,body)<=union<=min(site+body,v['referenced'])<=v['declarations'] and
              v['unobserved']==sorted(set(v['unobserved'])) and
              len(v['unobserved'])+union==v['declarations'], 'Invalid request counters '+group)


if __name__=='__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--record',action='store_true')
    parser.add_argument('--inspect', choices=PLUGINS+('all','http','features'),help='Private inventory including untested builds')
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
        print(name, row['referenced'],'of',row['declarations'],'declarations referenced,',row['exercised'],'observed')
