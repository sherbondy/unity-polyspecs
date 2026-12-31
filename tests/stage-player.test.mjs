import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

// All outputs live under TemporaryDirectory. No Unity install, package downloads
// or upstream games are needed to exercise the preparation and refusal paths.
function run(body) {
    execFileSync('python3',['-B','-c',`
import json, runpy, hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
tools = runpy.run_path('tools/stage-player.py')
build = tools['build']
def rejects(error, *args):
    try:
        build(*args)
    except error:
        return
    raise AssertionError('staging unexpectedly succeeded')
with TemporaryDirectory() as temp:
    parent = Path(temp).resolve()
${body.trimEnd().split('\n').map(line=>'    '+line).join('\n')}`],{stdio:'pipe'});
}

test('Every self-contained player has the same client, observer and batch scripts as its receipt',()=>{
    run(`
catalog = json.loads(Path('Validation/players67.json').read_bytes())
for name in tools['LOCAL']:
    dest = build(name, parent)
    deps = json.loads((dest/'Packages/manifest.json').read_bytes())['dependencies']
    assert deps['com.unity.pipeline'] == '1.1.0'
    assert deps[tools['SDK']] == 'file:' + str(Path('Playground/Packages/com.polyspecs.bridge').resolve())
    check = Path('Validation/Players/Cadence') if name == 'Cadence' else Path('Validation/Players')/name if name in tools['PROBES'] or name=='Alloy' else Path('Validation')
    groups = [r for r in catalog['groups'] if r['lab']==name]
    assert groups
    for g in groups:
        reader = 'WindTunnel' if g['reader']=='Wind' else g['reader']
        for (folder, source, file) in [
            ('AgentScripts','Editor',reader+'Export.cs'),
            ('Inputs','Interop',reader+'Trace.js'),
            ('Assets','Runtime',reader+'Capture.cs')]:
            if name in tools['PROBES'] and source in ('Runtime','Interop'):
                expected = tools['probe_source'](name, file)
                assert name.encode() in expected and b'@Name@' not in expected
            else:
                expected = (check/source/file).read_bytes()
            assert (dest/folder/file).read_bytes() == expected
        for case in g['clients'].values():
            assert (dest/'Assets'/(case+'Trial.cs')).read_bytes() == (check/'Runtime'/(case+'Trial.cs')).read_bytes()
assert (parent/'Scribe/Assets/csc.rsp').read_bytes() == Path('Validation/Fixtures/Scribe.rsp').read_bytes()
assert (parent/'Menus/Assets/Menus.uxml').read_bytes() == Path('Validation/Runtime/Menus.uxml').read_bytes()
`);
});

test('Touch input is explicit in both individual and shared projects, independently of color space',()=>{
    run(`
settings = tools['settings']
single = build('Pinhole', parent)
config = (single/'ProjectSettings/ProjectSettings.asset').read_text()
assert 'activeInputHandler: 1' in config and 'm_ActiveColorSpace' not in config
for flag in ('framework', 'linear', 'tweens'):
    assert 'activeInputHandler: 0' in settings('Legacy', {flag:True})
assert 'activeInputHandler: 0' in settings('Logbook')
assert 'activeInputHandler: 2' in settings('Lexicon')
assert settings('Wisp') is None
# Use the local subset so the test needs no downloads or purchased content.
tools['COHORTS']['PanelTrials'] = ['Pinhole', 'Strobe']
group = build('PanelTrials', parent)
assert 'activeInputHandler: 1' in (group/'ProjectSettings/ProjectSettings.asset').read_text()
tools['COHORTS']['Conflict'] = ['Pinhole', 'Strobe']
tools['PROBES']['Strobe']['inputBackend'] = 'Legacy'
rejects(ValueError, 'Conflict', parent)
tools['PROBES']['Strobe']['inputBackend'] = 'unknown'
rejects(ValueError, 'Strobe', parent)
assert not (parent/'Strobe').exists()
`);
});

test('Input System scenes that ship SimpleLit.shader compile against the same URP as Playground',()=>{
    run(`
samples = runpy.run_path('tools/stage-input-system.py')['SAMPLES']
urp = 'com.unity.render-pipelines.universal'
target = json.loads(Path('Playground/Packages/manifest.json').read_bytes())['dependencies'][urp]
users = {lab for lab, (folder, *_) in samples.items()
         if folder in {'SimpleMultiplayer', 'UIvsGameInput', 'UnityRemote'}}
assert users == {'Tandem', 'Turnstile', 'Quiver'}
for lab in users:
    assert tools['manifest'](lab, None)['dependencies'][urp] == target, lab
`);
});

test('The XR Interaction Simulator player compiles the XR Simulation offset and loader checks',()=>{
    run(`
deps = tools['manifest']('Trident', None)['dependencies']
# XRI gates these methods on both AR_FOUNDATION_5_2_OR_NEWER and XR_MANAGEMENT_4_0_OR_NEWER.
for package,version in [('arfoundation','6.7.1'),('management','6.0.0'),('interaction.toolkit','3.7.0'),('hands','1.10.0')]:
    assert deps['com.unity.xr.'+package] == version
`);
});

test('Lab staging preserves existing projects and refuses missing or modified upstream inputs',()=>{
    run(`
dest = parent/'Scribe'
dest.mkdir()
(dest/'user').write_text('keep')
rejects(FileExistsError,'Scribe',parent)
assert (dest/'user').read_text() == 'keep'
(parent/'Menus').symlink_to(dest, target_is_directory=True)
rejects(FileExistsError,'Menus',parent)
rejects(ValueError,'../Other',parent)
rejects(ValueError,'Routes',parent)
wrong = parent/'UPM'
wrong.mkdir()
(wrong/'package.json').write_text('{"name":"com.unity.timeline","version":"6.7.0"}')
(wrong/'Samples~/GameplaySequenceDemo').mkdir(parents=True)
rejects(ValueError,'Cutscene',parent,wrong)
assert not (parent/'Cutscene').exists() and not list(parent.glob('.staging-*'))
`);
});

test('Packaged tests resolve only the recorded archive for this checkout',()=>{
    run(`
sdk = parent/'SDK'
sdk.mkdir()
name = tools['SDK']
version = json.loads(Path('Playground/Packages',name,'package.json').read_bytes())['version']
archive = sdk/(name+'-'+version+'.tgz')
archive.write_bytes(b'test bytes')
record = dict(name=name,version=version,file=archive.name,bytes=10,sha256=hashlib.sha256(archive.read_bytes()).hexdigest())
(sdk/'packages.json').write_text(json.dumps([record]))
(sdk/'unused.tgz').write_text('other')
lab = build('Gauge',parent,None,sdk)
assert json.loads((lab/'Packages/manifest.json').read_bytes())['dependencies'][name] == 'file:'+str(archive)
archive.write_bytes(b'bad digest')
rejects(ValueError,'Hoist',parent,None,sdk)
assert not (parent/'Hoist').exists()
`);
});

test('shared player builds keep package flags for both desktop and Android compilation',()=>{
    run(`
env = build.__globals__
names = [name for name, profile in env['PROBES'].items()
         if name in env['LOCAL'] and name not in env['UPSTREAM'] and profile.get('project') == 'PanelTrials'][:2]
assert len(names) == 2
for i, lab in enumerate(names):
    env['PROBES'][lab] = dict(env['PROBES'][lab], project='MixedBuild')
    if i == 0:
        env['PROBES'][lab]['scriptTarget'] = 'Android'
    else:
        env['PROBES'][lab]['tweens'] = True
for label, labs in [('MobileFirst', names), ('MobileLast', list(reversed(names)))]:
    env['COHORTS'][label] = labs
    project = build(label, parent)
    settings = (project/'ProjectSettings/ProjectSettings.asset').read_text()
    for target in ('Standalone', 'Android'):
        line = next(s.strip() for s in settings.splitlines() if s.strip().startswith(target + ': DOTWEEN'))
        assert set(line.split(': ')[1].split(';')) == {'DOTWEEN','DOTWEEN_UITOOLKIT','UNITASK_DOTWEEN_SUPPORT'}
assert 'Android:' not in tools['settings']('DesktopOnly', {'tweens': True})
`);
});
