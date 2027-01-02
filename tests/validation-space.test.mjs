import test from 'node:test';
import {execFileSync} from 'node:child_process';

test('Grouped lab cleanup keeps captures, active exports and unmatched signed scenes',()=>{
    execFileSync('python3',['-B','-c',`
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
import json, os, runpy, time
compact = runpy.run_path('tools/clean-validation.py')['compact_payloads']
with TemporaryDirectory() as name:
    root = Path(name).resolve()
    lab = root / '.work/Unity67/Stations'
    base = lab / 'Builds'
    (lab/'ProjectSettings').mkdir(parents=True)
    (lab/'ProjectSettings/ProjectVersion.txt').touch()
    (lab/'Temp').mkdir()
    sim = root / 'Validation/simulator'
    sim.mkdir(parents=True)
    def create(i, scene='Grip', code='01'):
        p = base / ('Stations-' + ('%032x' % i)) / code
        p.mkdir(parents=True)
        archive = bytes([i]) + code.encode()
        (p/'PolySpecs.spk').write_bytes(archive)
        (p/'methods.js').write_text('(function(Math,Number,Object,Array,f32){return []})')
        (p/'scene.json').write_text(json.dumps(dict(v=1, name=scene, nodes=[])))
        data = dict(packageId='dev.polyspecs.stations.s' + code, unity='6000.7.1f1',
            accepted=True, signatureVerified=True, mode='Standalone', scene=scene, objects=0,
            packageBytes=len(archive), sha256=sha256(archive).hexdigest())
        (p/'reference.json').write_text('[1,2,3]')
        (p/'report.json').write_text(json.dumps(data))
        for f in p.iterdir():
            t = time.time() - 6000 + i + int(f.name=='report.json')
            os.utime(f,(t,t))
        return p, data
    stale, old = create(1)
    sibling, _ = create(1,'Aim','02')
    pin, _ = create(2)
    same, _ = create(3)
    diff, _ = create(4,'Other scene')
    changed, _ = create(5)
    (changed/'methods.js').write_text('private')
    link, _ = create(6)
    (link/'methods.js').unlink()
    (link/'methods.js').symlink_to(changed/'methods.js')
    hold, _ = create(7)
    (hold/'.keep').touch()
    earlier, _ = create(8)
    corrupt, _ = create(9)
    (corrupt/'PolySpecs.spk').write_bytes(b'bad')
    newest, data = create(10)
    latest, data2 = create(10,'Aim','02')
    after, _ = create(11)
    shortcut = base/'latest-station01.txt'
    shortcut.write_text(str(newest))
    (base/'latest-station02.txt').write_text(str(latest.relative_to(base)))
    (base/'order58-station01.txt').write_text(str(pin))
    def receipt(label, report):
        (sim/(label+'.json')).write_text(json.dumps(dict(label=label, runner='Lens Studio Simulator',
            mode='Standalone', signatureVerified=True, errors=0, checkpoints=[1], packageId=report['packageId'],
            packageSha256=report['sha256'], scriptSha256='f'*64)))
    def check(apply=False):
        return compact(root, apply, [earlier/'report.json'], minutes=0)
    assert not check(True)
    receipt('older',old)
    assert not check(True)
    receipt('a',data)
    receipt('b',data2)
    assert check()['runs']==2  # stale is still a published receipt, but its sibling can retire.
    (sim/'older.json').unlink()
    assert check()['files']==9
    assert not compact(root)  # age guard covers the whole group.
    lock=lab/'Temp/UnityLockfile'
    lock.touch()
    assert not check(True)
    lock.unlink()
    shortcut.write_text(str(stale))
    assert check()['files']==0  # pin protects every sibling in the group.
    shortcut.write_text(str(newest))
    result=check(True)
    assert result['runs']==2 and result['files']==9
    for p in (stale, sibling, same):
        assert not any((p/f).exists() for f in ('PolySpecs.spk','methods.js','scene.json'))
        assert (p/'reference.json').read_text()=='[1,2,3]' and (p/'report.json').is_file()
    for p in (newest, latest, diff, changed, link, hold, pin, corrupt, earlier, after):
        assert (p/'PolySpecs.spk').exists() and (p/'methods.js').exists() and (p/'scene.json').exists()
    assert not check(True)
    # Each camera project exports a single top-level scene. A second
    # camera can use the same scene name with a different package ID.
    lab=root/'.work/Unity67/Rigs'
    base=lab/'Builds'
    (lab/'ProjectSettings').mkdir(parents=True)
    (lab/'ProjectSettings/ProjectVersion.txt').touch()
    def camera(i, number):
        child,row=create(i,'Cutscene',number)
        target=base/('cameras'+number+'-'+('%032x' % i))
        child.rename(target)
        os.utime(target,(time.time()-4500,)*2)
        return target,row
    prior,_=camera(20,'05')
    other,_=camera(21,'06')
    live,row=camera(22,'05')
    (base/'latest-cameras05.txt').write_text(str(live))
    assert not check(True)
    receipt('cameras05',row)
    assert check()['files']==3 and check(True)['files']==3
    assert (prior/'report.json').is_file() and not (prior/'PolySpecs.spk').exists()
    assert all((p/'PolySpecs.spk').exists() for p in (other,live))
`]);
});

test('Validation cleanup retains current runs, keep markers, shared files and user builds',()=>{
    execFileSync('python3',['-B','-c',`
from pathlib import Path
from tempfile import TemporaryDirectory
import json, runpy

prune = runpy.run_path('tools/clean-validation.py')['clean']
with TemporaryDirectory() as name:
    root = Path(name).resolve()
    base = root / '.work/SampleLab/Builds'
    settings = base.parent / 'ProjectSettings'
    settings.mkdir(parents=True)
    (settings / 'ProjectVersion.txt').write_text('version')
    def run(key, folder=base, package='dev.polyspecs.tests.data'):
        path = folder / ('Quay-' + '%032x' % key)
        (path / 'Project/Assets').mkdir(parents=True)
        (path / 'Project/PolySpecs.esproj').write_text('test')
        (path / 'Project/Assets/Bridge.js').write_text('test')
        (path / 'report.json').write_text(json.dumps(dict(
            packageId=package, mode='Standalone', unity='6000.2', objects=3, issues=[], sourceBytes=12)))
        return path
    old, current, marked, open_preview, linked = (run(i) for i in range(5))
    cache = old / 'Project/Cache/PreviewSimulator/lib'
    cache.mkdir(parents=True)
    (cache / 'libtest.so.1').symlink_to('/Applications/Lens Studio.app/Contents/Frameworks/libtest.1.dylib')
    note = run(5)
    (note / 'notes.txt').write_text('keep')
    (base / 'latest-quay.txt').write_text(str(current / 'Project'))
    (marked / 'Project/.keep').touch()
    (linked / 'Project/Assets/External').symlink_to(old)
    personal = run(6, package='dev.mygame.user')
    sibling = run(7, root / 'Builds')
    extra = run(8, base / 'Other')
    (base / ('Quay-' + 'a'*32)).symlink_to(sibling)
    batch = base / ('Arcade-' + 'b'*32)
    item = run(9,batch)
    (base / 'latest-arcade.txt').write_text(str(item))
    assert prune(root, minutes=0, keep=[open_preview])['runs'] == 1
    assert old.exists()
    assert prune(root, apply=True)['runs'] == 0
    assert prune(root, apply=True, minutes=0, keep=[open_preview / 'Project'])['runs'] == 1
    assert not old.exists()
    assert all(p.exists() for p in (current,marked,open_preview,linked,note,personal,sibling,extra,item))
    assert prune(root, minutes=0, keep=[open_preview])['runs'] == 0
    # The 2D physics lab writes a second, reparented reference in each trial.
    trial = base / ('Trials-' + 'c'*32)
    part = run(10, trial)
    (part / 'reparented.json').write_text('[]')
    (part / 'reference-4.json').write_text('[]')
    (base / 'selected').symlink_to(part)
    pointer = base / 'latest-trials.txt'
    pointer.write_text(str(base / 'selected'))
    assert prune(root, apply=True, minutes=0, keep=[open_preview])['runs'] == 0
    assert part.exists()
    pointer.unlink()
    (base / 'selected').unlink()
    # A similarly named file elsewhere could be an unrelated local export.
    other = run(11)
    (other / 'reparented.json').write_text('[]')
    assert prune(root, apply=True, minutes=0, keep=[open_preview])['runs'] == 1
    assert not trial.exists() and other.exists()
    # A nested latest pointer and explicitly pinned parents protect the whole run.
    nested = run(12,base/'Tests')
    (base / 'Tests/latest-case.txt').write_text(nested.name)
    assert prune(root, apply=True, minutes=0, keep=[open_preview])['runs'] == 0
    assert nested.exists()
    assert prune(root, apply=True, minutes=0, keep=[base])['runs'] == 0
    # The 6.7 consumer has an independent import and signing session.
    # Never sweep a live export before Unity advances the latest pointer.
    lab = root / '.work/Unity67/SampleLab'
    (lab / 'ProjectSettings').mkdir(parents=True)
    (lab / 'ProjectSettings/ProjectVersion.txt').write_text('m_EditorVersion: 6000.7.1f1')
    quiet, pinned = (run(i, lab / 'Builds') for i in (12,13))
    (lab / 'Builds/latest-quay.txt').write_text(str(pinned))
    lock = lab / 'Temp/UnityLockfile'
    lock.parent.mkdir()
    lock.touch()
    assert prune(root, apply=True, minutes=0, keep=[base])['runs'] == 0
    assert quiet.exists() and pinned.exists()
    lock.unlink()
    assert prune(root, apply=True, minutes=0, keep=[base])['runs'] == 1
    assert not quiet.exists() and pinned.exists()
    # Computed and stripped asset groups run as separate exports in one lab.
    for i, kind in enumerate(('Shelf','Stockroom','Lookout','Landfall','Lifeline','Playback','Recorder','Reel','Projector','Digitizer','Contact')):
        store = root / '.work/Unity67' / ('Catalog' if i < 2 else 'Levels' if i < 5 else 'Events' if i < 7 else 'Films' if i < 9 else 'ContactGame')
        (store / 'ProjectSettings').mkdir(parents=True, exist_ok=True)
        (store / 'ProjectSettings/ProjectVersion.txt').write_text('m_EditorVersion: 6000.7.1f1')
        paths = []
        for key in [20+2*i,21+2*i]:
            generated = run(key, store / 'Builds', 'dev.polyspecs.tests.'+kind.lower())
            paths.append(generated.rename(generated.with_name(generated.name.replace('Quay',kind))))
        (store / 'Builds' / ('latest-'+kind.lower()+'.txt')).write_text(str(paths[1]))
        assert prune(root, minutes=0, keep=[base])['runs'] == 1
        assert all(p.exists() for p in paths)
        assert prune(root, minutes=0, apply=True, keep=[base])['runs'] == 1
        assert not paths[0].exists() and paths[1].is_dir()
    # Text layout captures have no SPK. Only retire an exact, complete set.
    def text_capture(n):
        out = lab / 'Builds' / ('TextLayout-' + '%032x' % n)
        out.mkdir()
        for name in ('text-lines', 'text-moves', 'native-quads', 'categories', 'styles', 'interaction', 'pointer'):
            (out / (name + '.json')).write_text('[]')
        (out / 'version.json').write_text(json.dumps(dict(unity='6000.7.1f1')))
        return out
    obsolete, last, incomplete, extra, linked = map(text_capture, range(5))
    (lab / 'Builds/latest-text-layout.txt').write_text(str(last))
    (incomplete / 'pointer.json').unlink()
    (extra / 'notes.json').write_text('{}')
    (linked / 'styles.json').unlink()
    (linked / 'styles.json').symlink_to(last / 'styles.json')
    assert prune(root, minutes=0, keep=[base])['runs'] == 1
    assert prune(root, apply=True, minutes=0, keep=[base])['runs'] == 1
    assert not obsolete.exists() and all(p.exists() for p in (last, incomplete, extra, linked))
    assert (last / 'styles.json').read_text() == '[]'
`]);
});

test('A release pass removes its private temp folder and sweeps superseded runs even if a check fails',()=>{
    execFileSync('python3',['-B','-c',`
import runpy
from pathlib import Path
module = runpy.run_path('tools/verify-release.py')
for fail in (False, True):
    seen = []
    temporary = []
    def run(command, cwd, check, env=None):
        assert check and cwd == Path.cwd()
        if env is None:
            assert 'tools/clean-validation.py' in command and '--apply' in command
            assert command[-2:] == ['--keep', str(cwd)]
            seen.append('sweep')
            return
        tmp = Path(env['TMPDIR'])
        assert tmp.parent == cwd / '.work' and tmp.is_dir()
        assert str(tmp) == env['TEMP'] == env['TMP'] == env['POLYSPECS_SCRATCH']
        temporary.append(tmp)
        seen.append('test')
        (tmp / 'result.txt').write_text('generated')
        if fail:
            raise RuntimeError('failed check')
    try:
        module['verify']([Path('.')], run)
        assert not fail
    except RuntimeError:
        assert fail
    assert seen == ['sweep'] + ['test'] * (1 if fail else 4) + ['sweep']
    assert len(set(temporary)) == 1 and not temporary[0].exists()
`]);
});

test('One-off release trials give the child private storage and remove the full extraction tree',()=>{
    execFileSync('python3',['-B','-c',`
import runpy, subprocess, sys
from pathlib import Path
verify = runpy.run_path('tools/verify-release.py')['verify']
trial = [sys.executable, '-B', '-c', '''
import os, sys, tempfile
from pathlib import Path
p = Path(os.environ['POLYSPECS_SCRATCH'])
assert Path(tempfile.gettempdir()).resolve() == p
assert sys.argv[1] == 'a path with spaces'
(p / 'kit/Assets').mkdir(parents=True)
(p / 'kit/Assets/scene').write_text('temporary')
''', 'a path with spaces']
roots = []
def run(args, cwd, check, env=None):
    if env is None:
        assert 'tools/clean-validation.py' in args
        return
    assert args == trial
    folder = Path(env['POLYSPECS_SCRATCH'])
    subprocess.run(args, cwd=cwd, check=check, env=env)
    assert (folder / 'kit/Assets/scene').exists()
    roots.append(folder)
verify([], run, trial=trial)
assert len(roots) == 1 and not roots[0].exists()
`]);
});

test('Final cleanup retires only fully recorded latest tests and keeps selected, modified and live projects',()=>{
    execFileSync('python3',['-B','-c',`
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
import runpy, json
clean = runpy.run_path('tools/clean-validation.py')['clean']
with TemporaryDirectory() as name:
    root = Path(name).resolve()
    lab = root / '.work/SampleLab'
    playground = root / 'Playground'
    receipt = root / 'Validation/simulator'
    receipt.mkdir(parents=True)
    for project in (lab,playground):
        (project / 'ProjectSettings').mkdir(parents=True)
        (project / 'ProjectSettings/ProjectVersion.txt').touch()
    def create(label, base, nested=False):
        path = base / (label + '-' + '0'*32)
        (path/'Project/Assets').mkdir(parents=True)
        (path/'Project/PolySpecs.esproj').write_text('temporary')
        asset = path/'Project/Assets/Bridge.js'
        asset.write_text('demo')
        (path/'PolySpecs.spk').write_bytes(label.encode())
        row = dict(packageId='dev.polyspecs.tests.'+label, mode='Standalone', sourceBytes=19,
                   unity='6',issues=[],objects=4,signatureVerified=True,accepted=True,
                   sha256=sha256(label.encode()).hexdigest())
        (path/'report.json').write_text(json.dumps(row))
        data = dict(runner='Lens Studio Simulator', mode='Standalone',label=label,errors=0,
                    packageId=row['packageId'],packageSha256=row['sha256'],signatureVerified=True,
                    checkpoints=['60 frames | 4 objects'],scriptSha256=sha256(asset.read_bytes()).hexdigest())
        (receipt/(label+'.json')).write_text(json.dumps(data))
        pointer = base / ('latest-'+label+'.txt')
        pointer.write_text(str(path / 'Project' if nested else path))
        return path, pointer
    released, pointer = create('quay', lab/'Builds', True)
    kept = [create(k, lab/'Builds') for k in ('pinned','edited','unverified','mismatch','missing','custom')]
    (kept[1][0]/'Project/Assets/Bridge.js').write_text('changed')
    (receipt/'unverified.json').write_text('{}')
    (kept[3][0]/'PolySpecs.spk').write_bytes(b'wrong')
    (receipt/'missing.json').unlink()
    (kept[5][0]/'.keep').touch()
    kept.append(create('owner',playground/'Builds'))
    checked, testlink = create('demo',playground/'Builds/Tests')
    def sweep(**kwargs):
        return clean(root,playground=True,keep=[kept[0][0]],minutes=0,**kwargs)
    assert sweep(apply=True)['runs']==0
    assert sweep(finish=True)['retired']==2 and pointer.exists() and released.is_dir()
    assert sweep(finish=True,apply=True)['retired']==2
    assert not any(q.exists() for q in (released,pointer,checked,testlink))
    assert all(q.exists() for pair in kept for q in pair)
    assert sweep(finish=True)['runs']==0
`]);
});

test('A disposable SDK and starter trial verifies archives, removes imports and fails closed on a bad kit',()=>{
    execFileSync('python3',['-B','-c',`
from hashlib import sha256
import json, runpy
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo
verify = runpy.run_path('tools/verify-release.py')['verify']
with TemporaryDirectory() as temp:
    root = Path(temp).resolve()
    verify.__globals__['ROOT'] = root
    downloads = root / 'docs/dist/downloads'
    downloads.mkdir(parents=True)
    version = '0.5.0'
    sdk, project, packages = {}, {}, []
    def fingerprint(data):
        return dict(bytes=len(data), sha256=sha256(data).hexdigest())
    def archive(name, entries, key):
        path = downloads / name
        with ZipFile(path, 'w') as out:
            for filename, data in entries.items():
                item = ZipInfo(filename)
                item.external_attr = 0o100644 << 16
                out.writestr(item, data)
        return {key: name, **fingerprint(path.read_bytes())}
    for n in ('bridge', 'xr', 'samples'):
        name = 'com.polyspecs.' + n
        file = name + '-' + version + '.tgz'
        sdk[file] = b'fixture-' + n.encode()
        packages.append(dict(name=name, version=version, file=file, **fingerprint(sdk[file])))
        project['PolySpecsArcade/Packages/' + name + '/package.json'] = json.dumps(dict(name=name, version=version))
    def index():
        manifest = dict(version=version, packages=packages, **archive('polyspecs-0.5.0.zip', sdk, 'bundle'),
                        starter=archive('polyspecs-arcade-0.5.0.zip', project, 'file'))
        (downloads / 'packages.json').write_text(json.dumps(manifest))
    index()
    observed = []
    def run(command, cwd, check, env=None):
        if not env:
            return
        folder = Path(env['POLYSPECS_SCRATCH'])
        app, kit = Path(env['POLYSPECS_ARCADE']), Path(env['POLYSPECS_SDK'])
        assert app.parent == folder == kit.parent and app != kit
        assert all((kit / name).read_bytes() == data for name, data in sdk.items())
        (app / 'Library').mkdir()
        (app / 'Library/ArtifactDB').write_bytes(b'generated')
        observed.append(folder)
        if command == ['fail']:
            raise RuntimeError('test failure')
    verify([], run, trial=['pass'], kit=True)
    try:
        verify([], run, trial=['fail'], kit=True)
        raise AssertionError('Failure lost')
    except RuntimeError:
        pass
    assert len(observed)==2 and all(not p.exists() for p in observed)
    def rejected():
        try:
            verify([], run, trial=['pass'], kit=True)
            raise AssertionError('Invalid kit accepted')
        except ValueError:
            pass
        assert not list((root / '.work').iterdir())
        assert len(observed)==2
    (downloads / 'polyspecs-0.5.0.zip').write_bytes(b'incomplete')
    rejected()
    project['PolySpecsArcade/../../escape'] = 'bad'
    index()
    rejected()
    del project['PolySpecsArcade/../../escape']
    packages[0]['sha256'] = '0' * 64
    index()
    rejected()
`]);
});

test('starter excludes the exact local Unity policy file and rejects unexpected policy inputs',()=>{
    execFileSync('python3',['-B','-c',`
from pathlib import Path
from tempfile import TemporaryDirectory
import runpy
scan=runpy.run_path('tools/starter.py')['scan']
with TemporaryDirectory() as d:
    root=Path(d)
    scan.__globals__.update(PROJECT=root,SAMPLES=[{'scene':'Board'}])
    for name in ('ProjectSettings','Assets/Settings','Assets/XRI','Assets/UI Toolkit','Packages'):
        (root/name).mkdir(parents=True)
    for name in ('Packages/manifest.json','Packages/packages-lock.json','Assets/InputSystem_Actions.inputactions',
                 'Assets/InputSystem_Actions.inputactions.meta','Assets/Settings.meta','Assets/XRI.meta','Assets/UI Toolkit.meta','Assets/PolySpecs Arcade.meta',
                 'ProjectSettings/ProjectVersion.txt'):
        (root/name).write_bytes(b'sample')
    scene='Assets/PolySpecs Arcade/Board/Board.unity'
    (root/scene).parent.mkdir(parents=True)
    (root/'Assets/PolySpecs Arcade/Board.meta').write_text('guid: '+'1'*32)
    (root/scene).write_text('sample')
    guid='2'*32
    (root/(scene+'.meta')).write_text('guid: '+guid)
    (root/'ProjectSettings/EditorBuildSettings.asset').write_text(
        f'  m_Scenes:\\n  - enabled: 1\\n    path: {scene}\\n    guid: {guid}\\n  m_configObjects: {{}}\\n')
    base=scan()
    local=root/'ProjectSettings/PackageManager.policy'
    local.write_bytes(b'local configuration')
    assert scan()==base
    for name in ('ProjectSettings/Other.policy','Assets/XRI/PackageManager.policy'):
        bad=root/name
        bad.write_bytes(b'sample')
        try:
            scan()
            raise AssertionError('Unexpected policy included')
        except ValueError as e:
            assert 'Unexpected project file' in str(e)
        finally:
            bad.unlink()
    local.unlink()
    local.symlink_to(root/'ProjectSettings/ProjectVersion.txt')
    try:
        scan()
        raise AssertionError('Unexpected symlink accepted')
    except ValueError as e:
        assert 'Unexpected symlink' in str(e)
`]);
});

test('starter checks accept the URI parser and still reject literal local paths and credentials',()=>{
    execFileSync('python3',['-B','-c',`
import runpy
from pathlib import Path
check=runpy.run_path('tools/starter.py')['allow']
name='Packages/com.polyspecs.bridge/Runtime~/webValues.js'
source=(Path('Playground')/name).read_bytes()
check(name,source)
for other in (name,'Packages/other.js','Assets/Example.asset'):
    for payload in [b"'file:///tmp/test'",b"'file://other/path'",b'FiLe:/tmp/data',b'/Users/hidden',
                    b'-----BEGIN PRIVATE KEY',b'"pairingKey":"pair"',b'Bearer abc',b'Authorization: Basic abc']:
        try:
            check(other,source+payload if other==name else payload)
        except ValueError:
            continue
        raise AssertionError(other)
`]);
});

test('compact scene exports only after verifying the archived report, source identity and exact Simulator bytes',()=>{
    execFileSync('python3',['-B','-c',`
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
import json,runpy
compact=runpy.run_path('tools/clean-validation.py')['compact_scenes']
with TemporaryDirectory() as d:
    root=Path(d).resolve()
    base=root/'.work/CompatLab/Builds'
    settings=base.parent/'ProjectSettings'
    settings.mkdir(parents=True)
    (settings/'ProjectVersion.txt').write_text('test')
    public=root/'Validation'
    (public/'Packages').mkdir(parents=True)
    (public/'Packages/scenes.json').write_text('{"G":{"sky":"Sky"}}')
    (public/'simulator').mkdir()
    run=base/('Integration-'+'a'*32)
    script=run/'Project/Assets/Bridge.js'
    script.parent.mkdir(parents=True)
    script.write_bytes(b'script')
    (run/'Project/PolySpecs.esproj').write_text('test')
    (run/'PolySpecs.spk').write_bytes(b'content')
    pointer=base/'latest-rendersky.txt'
    pointer.write_text(str(run))
    report=dict(packageId='dev.polyspecs.tests.rendersky',accepted=True,mode='Standalone',unity='test',
                signatureVerified=True,objects=1,sourceBytes=42,issues=[],sha256=sha256(b'content').hexdigest())
    (run/'report.json').write_text(json.dumps(report))
    asset='b'*64
    proof=dict(packageId=report['packageId'],mode='Standalone',signatureVerified=True,errors=0,
               label='render-sky',runner='Lens Studio Simulator',checkpoints=['60 frames'],
               scriptSha256=sha256(b'script').hexdigest(),packageSha256=report['sha256'],playback=dict(sourceSha256=asset))
    (public/'simulator/render-sky.json').write_text(json.dumps(proof))
    audit=base/'PlayerAudit'
    audit.mkdir()
    (audit/'sky.summary').write_text(json.dumps(dict(id='sky',scene='Sky',source=asset,accepted=True,signatureVerified=True)))
    trace=audit/'sky.play'
    trace.write_text(json.dumps(dict(runner='Player',frames=60,source=asset)))
    def kept():
        assert compact(root,apply=True,minutes=0)['runs']==0 and pointer.exists() and run.exists()
    kept()
    (audit/'sky.json').write_text(json.dumps(dict(report,objects=2)))
    kept()
    (audit/'sky.json').write_text(json.dumps(report))
    script.write_bytes(b'changed')
    kept()
    script.write_bytes(b'script')
    note=run/'notes.txt'
    note.touch()
    kept()
    note.unlink()
    other=base/'latest-game.txt'
    other.write_text(str(run))
    kept()
    other.unlink()
    assert compact(root,apply=True,keep=[script],minutes=0)['runs']==0
    assert compact(root,minutes=0)['runs']==1 and run.exists()
    import shutil
    secondary=root/'.work/HighDefinition/.work/CompatLab'
    shutil.copytree(base.parent,secondary)
    copied=secondary/'Builds'/run.name
    link=copied.parent/pointer.name
    link.write_text(str(copied))
    # A second lab requires a declared environment for this exact id.
    assert compact(root,minutes=0)['runs']==1
    env=public/'Packages/environments.json'
    env.write_text(json.dumps({'package':'com.unity.render-pipelines.high-definition','scenes':[{'id':'sky'}]}))
    assert compact(root,minutes=0)['runs']==2
    assert compact(root,apply=True,keep=[script],minutes=0)['runs']==1
    assert not copied.exists() and not link.exists() and run.exists()
    assert compact(root,apply=True,minutes=0)['runs']==1
    assert not pointer.exists() and not run.exists() and (audit/'sky.json').is_file() and trace.is_file()
`]);
});

test('AR cleanup accepts only this lab’s export names, IDs and closed, unpinned outputs',()=>{
    execFileSync('python3',['-B','-c',`
from pathlib import Path
from tempfile import TemporaryDirectory
import json, runpy
prune = runpy.run_path('tools/clean-validation.py')['clean']
with TemporaryDirectory() as name:
    root = Path(name).resolve()
    base = root / '.work/Unity67/Playground/Builds'
    settings = base.parent / 'ProjectSettings'
    settings.mkdir(parents=True)
    (settings / 'ProjectVersion.txt').write_text('version')
    def make(index, label='cycle', package='validation.anchorcycle', kind='Surfaces'):
        path = base / (kind + '-' + '%032x' % index)
        item = path / label
        item.mkdir(parents=True)
        (item/'report.json').write_text(json.dumps(dict(packageId='dev.polyspecs.'+package,
            mode='Standalone', unity='6000.7', objects=3, issues=[], sourceBytes=12)))
        return path
    old, live, other = map(make,range(3))
    (base/'latest-world.txt').write_text(str(live))
    (other/'house.asset').touch()
    swapped = make(3,'anchors')
    ok = make(4,'events','test.placement')
    study = make(5,'practice','samples.tidebell.practice','Harbor')
    demo = make(6,'tracked','samples.tidebell.tracked','Harbor')
    (base/'latest-harbor.txt').write_text(str(demo))
    other_game = make(7,'tracked','samples.tidebell.practice','Harbor')
    unrelated = make(8,'tracked','samples.tidebell.tracked','Harbor')
    (unrelated/'personal.wav').touch()
    lock = base.parent/'Temp/UnityLockfile'
    lock.parent.mkdir()
    lock.touch()
    assert prune(root, minutes=0, apply=True)['runs'] == 0
    lock.unlink()
    assert prune(root, minutes=0, apply=True)['runs'] == 3
    assert not old.exists() and not ok.exists() and not study.exists()
    assert all(p.exists() for p in (live, other, swapped, demo, other_game, unrelated))
`]);
});

test('Sprite Press cleanup verifies the two labeled exports, package IDs and the current build pointer',()=>{
    execFileSync('python3',['-B','-c',`
from pathlib import Path
from tempfile import TemporaryDirectory
import json, runpy
prune = runpy.run_path('tools/clean-validation.py')['clean']
with TemporaryDirectory() as name:
    root = Path(name).resolve()
    base = root / 'Playground/Builds'
    settings = base.parent / 'ProjectSettings'
    settings.mkdir(parents=True)
    (settings / 'ProjectVersion.txt').write_text('version')
    def make(index, package='dev.polyspecs.tests.spritepress'):
        path = base / ('SpritePress-' + '%032x' % index)
        for label in ['sprite-default', 'sprite-layers']:
            item = path/label
            item.mkdir(parents=True)
            (item/'report.json').write_text(json.dumps(dict(packageId=package, mode='Standalone',
                unity='6000.7', objects=3, issues=[], sourceBytes=12)))
            (item/'reference.json').write_text('{}')
        return path
    old, live, edited, renamed, missing = map(make,range(5))
    other = make(5,'dev.polyspecs.private')
    (base / 'latest-spritepress.txt').write_text(str(live))
    (edited / 'sprite-default/keep.txt').touch()
    (renamed / 'sprite-default').rename(renamed/'other')
    (missing / 'sprite-layers/report.json').unlink()
    assert prune(root, minutes=0, playground=True, apply=True)['runs'] == 1
    assert not old.exists()
    assert all(p.exists() for p in (live, edited, renamed, missing, other))
`]);
});


test('timing cleanup checks the scene, latest recorded candidate, signed package and closed lab',()=>{
    execFileSync('python3',['-B','-c',`
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
import json, runpy
prune = runpy.run_path('tools/clean-validation.py')['compact_pacing']
with TemporaryDirectory() as name:
    root = Path(name).resolve()
    base = root / '.work/compat49/.work/CompatLab/Builds'
    settings = base.parent / 'ProjectSettings'
    settings.mkdir(parents=True)
    (settings / 'ProjectVersion.txt').write_text('6000.7.1f1')
    (root / 'Validation').mkdir()
    proof = dict(packageId='dev.polyspecs.tests.paceccd', unity='6000.7.1f1', signatureVerified=True)
    proof.update(runner='Lens Studio Simulator', packageSha256=sha256(b'0').hexdigest(),
                 comparison=dict(sceneSha256='b'*64, preparedSha256='a'*64, preparedSceneCount=82,
                                 sources={'Interop/LibraryPace.js':'c'*64}))
    evidence = root / 'Validation/library-pairs.json'
    evidence.write_text(json.dumps(dict(ccd=[dict(measure=proof)])))
    def run(i, source='b', package=proof['packageId'], signed=True):
        path=base / ('Pacing-%032x' % i)
        (path/'Project/Assets').mkdir(parents=True)
        (path/'Project/PolySpecs.esproj').touch()
        (path/'Project/Assets/Bridge.js').touch()
        s=str(i).encode()
        (path/'PolySpecs.spk').write_bytes(s)
        details = dict(sha256=sha256(s).hexdigest(), packageBytes=len(s), methods=18, objects=12)
        (path/'report.json').write_text(json.dumps(dict(packageId=package, unity=proof['unity'],
            mode='Standalone', signatureVerified=signed, accepted=True, sourceBytes=40, issues=[], **details)))
        (path/'timing.json').write_text(json.dumps(dict(id='ccd', source=source*64,
            preparedSha256='a'*64, preparedSceneCount=82, trace='c'*64, **details)))
        return path
    paths = [run(i) for i in range(7)]
    live, old, keep, marked, extra, modified, linked = paths
    invalid = [run(7,'f'),run(8,package='dev.polyspecs.other'),run(9,signed=False)]
    (marked/'Project/.keep').touch()
    (extra/'notes.txt').touch()
    (modified/'PolySpecs.spk').write_bytes(b'x')
    (linked/'Project/Assets/link').symlink_to(evidence)
    pointer = base / 'latest-paceccd.txt'
    assert not prune(root,minutes=0)
    pointer.write_text(str(old))
    assert not prune(root,minutes=0)
    pointer.write_text(str(live))
    lock = base.parent / 'Temp/UnityLockfile'
    lock.parent.mkdir()
    lock.touch()
    assert not prune(root,minutes=0,apply=True)
    lock.unlink()
    assert not prune(root)
    (live/'PolySpecs.spk').write_bytes(b'unrelated')
    assert not prune(root,minutes=0)
    (live/'PolySpecs.spk').write_bytes(b'0')
    assert prune(root,minutes=0)['runs']==2 and old.is_dir()
    assert prune(root,minutes=0,apply=True,keep=[keep/'Project'])['runs']==1
    assert not old.exists()
    assert all(p.is_dir() for p in [live,*paths[2:],*invalid])
    assert pointer.read_text()==str(live) and evidence.is_file()
`])
});

test('paired Player cleanup requires a newer verified Simulator replay for the same client',()=>{
    execFileSync('python3',['-B','-c',`
import json,os,runpy
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
compact=runpy.run_path('tools/clean-validation.py')['compact_players']
with TemporaryDirectory() as d:
    root=Path(d).resolve()
    base=root/'.work/Unity67/Routes/Builds'
    settings=base.parent/'ProjectSettings'
    settings.mkdir(parents=True)
    (settings/'ProjectVersion.txt').write_text('m_EditorVersion: 6000.7.1f1')
    evidence=root/'Validation/simulator'
    evidence.mkdir(parents=True)
    (evidence.parent/'players67.json').write_text(json.dumps(dict(schema=1,
        groups=[dict(lab='Routes',clients={'gatewidth':'gatewidth','bad/escape':'other'})])))
    def make(n):
        directory=base/('gatewidth-'+'%032x'%n)
        (directory/'Project/Assets').mkdir(parents=True)
        archive=str(n).encode()
        (directory/'PolySpecs.spk').write_bytes(archive)
        (directory/'Project/Assets/Bridge.js').write_bytes(b'js')
        for leaf in ['scene.json','methods.js','Project/PolySpecs.esproj','capture.log','routes.values']:
            (directory/leaf).write_text('data')
        report=dict(accepted=True,packageId='dev.polyspecs.tests.gatewidth',
                    unity='6000.7.1f1',packageBytes=len(archive),mode='Standalone',
                    signatureVerified=True,sha256=sha256(archive).hexdigest())
        (directory/'report.json').write_text(json.dumps(report))
        os.utime(directory/'report.json',(2000+n,2000+n))
        return directory
    old,pinned,linked,marker,broken,custom,manual,latest,newer=[make(i) for i in range(9)]
    symbol='Routes_BackUpThisFolder_ButDontShipItWithYourGame/lib_burst_generated'
    client,both,other,extra=[make(i) for i in range(9,13)]
    for path in (client,both,other,extra):
        os.utime(path/'report.json',(2001,2001))
    for path,owner in [(old,'Routes'),(custom,'Routes'),(client,'gatewidth'),
                       (both,'Routes'),(both,'gatewidth'),(other,'Other'),(extra,'gatewidth')]:
        folder=path/symbol.replace('Routes',owner)
        folder.mkdir(parents=True)
        (folder/'lib_burst_generated.txt').write_text('report')
    (extra/symbol.replace('Routes','gatewidth')/'other.txt').touch()
    (marker/'Project/.keep').touch()
    (broken/'PolySpecs.spk').write_bytes(b'changed')
    (custom/symbol/'personal.txt').touch()
    (linked/'Project/Assets/link').symlink_to(pinned/'scene.json')
    (base/'latest-alt.txt').write_text(str(pinned/'Project'))
    pointer=base/'latest-gatewidth.txt'
    pointer.write_text(str(latest))
    def run(dry=False):
        return compact(root,apply=not dry,minutes=0,keep=[manual/'routes.values'])['runs']
    assert run()==0
    record=dict(runner='Lens Studio Simulator',packageId='dev.polyspecs.tests.gatewidth',
        label='gatewidth',mode='Standalone',signatureVerified=True,errors=0,checkpoints=['pass'],
        packageSha256=sha256(b'7').hexdigest(),scriptSha256=sha256(b'wrong').hexdigest())
    (evidence/'gatewidth.json').write_text(json.dumps(record))
    assert run()==0
    record['scriptSha256']=sha256(b'js').hexdigest()
    (evidence/'gatewidth.json').write_text(json.dumps(record))
    lock=base.parent/'Temp/UnityLockfile'
    lock.parent.mkdir()
    lock.touch()
    assert run()==0
    lock.unlink()
    assert compact(root,minutes=60)['runs']==0
    assert run(True)==2 and old.is_dir() and client.is_dir()
    assert run()==2 and not old.exists() and not client.exists()
    assert run()==0
    assert all(p.is_dir() for p in (pinned,linked,marker,broken,custom,manual,latest,newer,both,other,extra))
    assert pointer.read_text()==str(latest)
`]);
});

test('Orphaned Unity import indices require closed designated scratch projects, verified headers and retired artifacts',()=>{
    execFileSync('python3',['-B','-c',`
from pathlib import Path
from tempfile import TemporaryDirectory
import json, os, runpy, time
compact = runpy.run_path('tools/clean-validation.py')['compact_imports']
with TemporaryDirectory() as name:
    root = Path(name).resolve()
    old = time.time() - 7200
    def make(client):
        project = root / '.work/Unity67' / client
        lib = project / 'Library'
        for folder in ('Assets','Builds','Temp','ProjectSettings','Packages','Library/ScriptAssemblies'):
            (project / folder).mkdir(parents=True)
        (project / 'ProjectSettings/ProjectVersion.txt').write_text('m_EditorVersion: 6000.7.1f1')
        manifest = 'file:' + str(root / '.work/candidate-703/com.polyspecs.bridge-0.70.0.tgz')
        (project / 'Packages/manifest.json').write_text(json.dumps({'dependencies':{'com.polyspecs.bridge':manifest}}))
        for db in ('SourceAssetDB','ArtifactDB'):
            (lib / db).write_bytes(bytes(16)+bytes.fromhex('dec0efbe01000000')+bytes(4096))
            (lib / (db+'-lock')).write_bytes(bytes.fromhex('dec0efbe010001002f4d4442')+bytes(4096))
        (lib / 'ScriptAssemblies/Probe.dll').write_text('pinned')
        (project / 'Builds/measurements').write_text('pinned')
        for n in range(1,5):
            guid = str(n)*32
            folder = lib / 'BuildHistory' / ('20261219-12000'+str(n)+'Z-'+guid[:8])
            folder.mkdir(parents=True)
            out = project / 'Builds' / (client+'-'+guid) / (client+'.app')
            summary = {'OutputPath':str(out),'BuildSessionGUID':guid,'BuildResultName':'Failed' if n==3 else 'Succeeded'}
            (folder/'BuildReportSummary.json').write_text(json.dumps(summary))
            for file in ('BuildLog.jsonl','BuildPlayerTEP.json',guid+'.buildreport'):
                (folder/file).write_text('generated')
            if n==2:(folder/'unrelated').write_text('keep')
        for p in [lib,*lib.rglob('*')]:os.utime(p,(old,old))
        return lib
    ok = make('Keel')
    for client,extra in [('Hall','Artifacts'),('Warriors','Bee'),('Pines','.keep')]:
        p = make(client)
        (p/extra).mkdir()
        os.utime(p,(old,old))
    make('Playground')
    make('Unknown')
    make('Match').joinpath('SourceAssetDB').write_text('unrelated')
    make('Room').parent.joinpath('Temp/UnityLockfile').touch()
    make('Scoreboard').joinpath('SourceAssetDB-lock').touch()
    p=make('Rigs')
    (p/'ArtifactDB').unlink()
    (p/'ArtifactDB').symlink_to(ok/'SourceAssetDB')
    os.utime(p,(old,old))
    keep=[make('Paddle')/'SourceAssetDB']
    dry=compact(root,keep=keep)
    assert dry['runs']==1 and dry['files']==8 and dry['bytes']>16384, dry
    assert (ok/'SourceAssetDB').exists()
    assert compact(root,True,keep=keep)==dry
    assert not (ok/'SourceAssetDB').exists()
    assert len(list((ok/'BuildHistory').iterdir()))==3
    assert (ok/'ScriptAssemblies/Probe.dll').read_text()=='pinned'
    assert (ok.parent/'Builds/measurements').read_text()=='pinned'
    assert not compact(root,True,keep=keep)
    assert all((p/'Library/SourceAssetDB').is_file() for p in ok.parent.parent.iterdir() if p!=ok.parent)
`]);
});

test('Player cache cleanup preserves recorded players, library inputs and ambiguous trees',()=>{
    execFileSync('python3',['-B','-c',`
from pathlib import Path
from tempfile import TemporaryDirectory
import json, os, runpy, time
compact = runpy.run_path('tools/clean-validation.py')['compact_player_cache']
with TemporaryDirectory() as name:
    root = Path(name).resolve()
    old = time.time() - 8 * 3600
    def make(client):
        project = root / '.work/Unity67' / client
        cache = project / 'Library/PlayerDataCache/OSXUniversal2'
        data = cache / 'Data'
        for folder in ('Assets','Builds','Temp','ProjectSettings','Packages','Library/ScriptAssemblies'):
            (project / folder).mkdir(parents=True)
        (data / 'Resources').mkdir(parents=True)
        (project / 'ProjectSettings/ProjectVersion.txt').write_text('m_EditorVersion: 6000.7.1f1')
        path = 'file:' + str(root / 'Builds/Unity/com.polyspecs.bridge-0.70.0.tgz')
        (project / 'Packages/manifest.json').write_text(json.dumps({'dependencies':{'com.polyspecs.bridge':path}}))
        (project / 'Library/ScriptAssemblies/Game.dll').write_text('loaded')
        (project / 'Builds/Control.app').write_text('player')
        (project / 'Builds/result.values').write_text('reference')
        (cache / 'ScriptsOnlyCache.yaml').write_text('ScriptsOnlyBuild:')
        (cache / 'DataBuildDirtyInfo.json').write_text(json.dumps({'scenes':[
            {'path':'Assets/Control.unity','contentHash':'a'*32}]}))
        (data / 'ScriptingAssemblies.json').write_text('{"names":["PolySpecs.dll"]}')
        (data / 'RuntimeInitializeOnLoads.json').write_text('{"root":[]}')
        for file in ('level0','sharedassets0.assets','globalgamemanagers','Resources/unity_builtin_extra'):
            (data / file).write_text('generated')
        return project
    def age(folder):
        for p in (folder, *folder.rglob('*')):
            if not p.is_symlink():os.utime(p,(old,old))
    ok = make('Keel')
    unknown = make('Unrelated')
    mixed = make('Sentry')
    linked = make('Scribe')
    busy = make('Hall')
    pinned = make('Patterns')
    live = make('Tiles')
    changed = make('Playroom')
    multiple = make('Room')
    base = Path('Library/PlayerDataCache')
    system = base / 'OSXUniversal2'
    (mixed / system / 'Data/user.asset').touch()
    (linked / system / 'Data/boot.config').symlink_to(ok / 'Builds/result.values')
    os.link(ok / 'Builds/result.values', multiple / system / 'Data/boot.config')
    (busy / 'Temp/UnityLockfile').touch()
    (live / 'Library/Bee').mkdir()
    (changed / system / 'ScriptsOnlyCache.yaml').write_text('not a cache')
    age(root)
    keep = [pinned / system / 'Data/level0']
    plan = compact(root, keep=keep)
    assert plan['runs']==1 and plan['files']==8 and plan['bytes']>0
    assert (ok / base).exists()
    (ok / system / 'Data/level0').touch()
    assert compact(root, keep=keep, minutes=0)['runs']==0
    age(ok)
    assert compact(root, apply=True, keep=keep)==plan
    assert not (ok / base).exists()
    for p in (unknown,mixed,linked,busy,pinned,live,changed,multiple):
        assert (p/system/'Data/level0').read_text()=='generated'
    assert (ok / 'Library/ScriptAssemblies/Game.dll').read_text()=='loaded'
    assert (ok / 'Builds/Control.app').read_text()=='player'
    assert (ok / 'Builds/result.values').read_text()=='reference'
    assert compact(root, keep=keep)['runs']==0
`]);
});

test('Preview cleanup requires a closed project, matching code and a signed Simulator receipt',()=>{
    execFileSync('python3',['-B','-c',`
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
from unittest.mock import patch
import json, os, runpy
sweep = runpy.run_path('tools/clean-validation.py')['compact_previews']
with TemporaryDirectory() as work:
    root = Path(work).resolve()
    lab = root/'.work/Unity67/Rigs'
    for name in ['Packages','ProjectSettings','Temp','Assets','Builds']:
        (lab/name).mkdir(exist_ok=True, parents=True)
    (lab/'ProjectSettings/ProjectVersion.txt').write_text('m_EditorVersion: 6000.7.1f1')
    manifest = lab/'Packages/manifest.json'
    deps = {'com.polyspecs.bridge':'file:'+str(root/'Builds/Unity/com.polyspecs.bridge-0.72.0.tgz')}
    manifest.write_text(json.dumps(dict(dependencies=deps)))
    proof = root/'Validation/simulator'
    proof.mkdir(parents=True)
    def create(i):
        p = lab/'Builds'/('Staged-'+format(i, '032x'))
        if i%2 == 0: p /= 'scene'
        cache = p/'Project/Cache'
        (cache/'PreviewSimulator/lib').mkdir(parents=True)
        (cache/'PreviewSimulator/bundle').write_bytes(b'generated')
        (cache/'PreviewSimulator/lib/sdk').symlink_to('/Applications/Lens Studio.app/Contents/Frameworks/libsample.dylib')
        (p/'Project/Assets').mkdir()
        scene = p/'Project/PolySpecs.esproj'
        scene.write_text('project')
        (p/'Project/ls-live-instance.json').write_text(json.dumps(dict(projectPath=str(scene))))
        label = 'scene'+str(i)
        (p/'Project/Assets/Bridge.js').write_bytes(label.encode())
        (p/'PolySpecs.spk').write_bytes(b'archive')
        doc = dict(packageId='dev.polyspecs.tests.'+label, mode='Standalone', signatureVerified=True,
                   accepted=True, unity='6000.7.1f1', sha256=sha256(b'archive').hexdigest())
        (p/'report.json').write_text(json.dumps(doc))
        doc.update(label=label, runner='Lens Studio Simulator', errors=0, checkpoints=['ok'],
                   scriptSha256=sha256(label.encode()).hexdigest(), packageSha256=doc['sha256'])
        (proof/(label+'.json')).write_text(json.dumps(doc))
        return cache
    a,b,c,d,e,f,g,h,i,j,k,l,m,n,o = [create(v) for v in range(15)]
    (c/'.keep').touch()
    (d.parent/'Assets/Bridge.js').write_bytes(b'edits')
    (e.parent.parent/'PolySpecs.spk').write_bytes(b'changed')
    (proof/'scene5.json').unlink()
    (g/'PreviewSimulator/foreign').symlink_to(root)
    (h/'Notes').mkdir()
    (i.parent/'.git').mkdir()
    (j/'PreviewSimulator/lib/external').symlink_to('/tmp/test.dylib')
    (k.parent/'ls-live-instance.json').write_text('{}')
    real = l.rename(l.with_name('Hold'))
    l.symlink_to(real, target_is_directory=True)
    keep=[n.parent/'Assets/Bridge.js']
    switch = root/'.work/switching-lens-editor'
    lock = lab/'Temp/UnityLockfile'
    assert not sweep(root, True, keep)
    for pin in (lock, switch):
        pin.touch()
        assert not sweep(root, True, keep, 0)
        pin.unlink()
    assert sweep(root, False, keep, 0)['runs'] == 4
    with patch('subprocess.check_output', side_effect=OSError()):
        try: sweep(root, True, keep, 0)
        except RuntimeError: pass
        else: raise AssertionError('missing lsof must block deletion')
    def clients(*args, **kwargs):
        (o/'.keep').touch() # changed after planning
        return b'p101'+bytes([10])+b'n'+os.fsencode(m.parent/'Assets/Bridge.js')+bytes([10])
    with patch('subprocess.check_output', side_effect=clients):
        size = 18 + sum((q/'PreviewSimulator/lib/sdk').lstat().st_size for q in (a,b))
        assert sweep(root, True, keep, 0) == dict(runs=2,files=4,bytes=size)
    for cache in [a,b]:
        assert not cache.exists()
        assert (cache.parent/'Assets/Bridge.js').is_file()
        assert (cache.parent.parent/'PolySpecs.spk').read_bytes() == b'archive'
    for cache in [c,d,e,f,g,h,i,j,k,l,m,n,o]:
        assert (cache/'PreviewSimulator/bundle').read_bytes() == b'generated'

    # A recorded difference can release its preview cache only. Keep the
    # standalone export available to debug and replay the differing stage.
    from base64 import b64encode
    import struct
    receipts = runpy.run_path('tools/clean-validation.py')['receipts']
    path = root/'Validation/observations/scene5.json'
    path.parent.mkdir()
    report = json.loads((f.parent.parent/'report.json').read_text())
    report.update(label='scene5', runner='Lens Studio Simulator', errors=0, checkpoints=['ok'],
                  scriptSha256=sha256(b'scene5').hexdigest(), packageSha256=report['sha256'],
                  status='different')
    record = dict(summary=[dict(count=2, missed=1)])
    for key, value in [('desktop', 3), ('lens', 4)]:
        raw = struct.pack('<iiiff', 1, 2, 2, 1, value)
        record[key] = b64encode(raw).decode()
        record[key+'Sha256'] = sha256(raw).hexdigest()
    fields = tuple(report[k] for k in ('packageId','packageSha256','scriptSha256'))
    for change in (dict(desktop=None), dict(lens='!'), dict(desktopSha256='bad'),
                   dict(lensSha256='bad'), dict(summary=[dict(count=3,missed=1)]),
                   dict(summary=[dict(count=2,missed=0)])):
        path.write_text(json.dumps(dict(report, scene5={**record, **change})))
        assert fields not in receipts(root, cache_only=True)
    path.write_text(json.dumps(dict(report, scene5=record)))
    assert fields in receipts(root, cache_only=True) and fields not in receipts(root)
    with patch('subprocess.check_output', return_value=b'p101'):
        assert sweep(root, True, keep+[m], 0)['runs'] == 1
    assert not f.exists() and (f.parent.parent/'PolySpecs.spk').is_file()
    assert json.loads(path.read_text())['scene5'] == record
`]);
});
