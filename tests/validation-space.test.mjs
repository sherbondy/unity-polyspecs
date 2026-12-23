import test from 'node:test';
import {execFileSync} from 'node:child_process';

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
    for path in [old,custom]:
        (path/symbol).mkdir(parents=True)
        (path/symbol/'lib_burst_generated.txt').write_text('report')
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
    assert run(True)==1 and old.is_dir()
    assert run()==1 and not old.exists()
    assert run()==0
    assert all(p.is_dir() for p in (pinned,linked,marker,broken,custom,manual,latest,newer))
    assert pointer.read_text()==str(latest)
`]);
});
