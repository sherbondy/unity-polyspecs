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
