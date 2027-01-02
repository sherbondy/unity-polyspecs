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
            if name in tools['PROBES'] and (source in ('Runtime','Interop') or tools['PROBES'][name].get('recordClock')):
                expected = tools['probe_source'](name, file)
                assert name.encode() in expected and b'@Name@' not in expected and b'@RecordClock@' not in expected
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

test('Unity sample staging verifies package identity, all bytes and contained paths before copying',()=>{
    run(`
helpers = runpy.run_path('tools/stage-engine-samples.py')
materialize = helpers['materialize']
origin, out = parent/'Sample Source', parent/'Scratch'
origin.mkdir()
out.mkdir()
key = 'Samples~/Draw/Pass.cs'
path = origin/key
path.parent.mkdir(parents=True)
data = b'public sealed class Pass {}'
path.write_bytes(data)
package = {'name':'com.example.samples', 'version':'1.0.0'}
meta = origin/'package.json'
meta.write_text(json.dumps(package))
target = 'Assets/Test/Pass.cs'
digest = hashlib.sha256(data).hexdigest()
row = [key,target,digest]
pin = dict(package=package['name'],version=package['version'],files=[row])

def refuse(spec):
    try:
        materialize(origin,out,spec)
    except ValueError:
        return
    raise AssertionError('Unexpected source accepted')

refuse(dict(pin,files=[row,row]))
refuse(dict(pin,version='1.0.1'))
refuse(dict(pin,package='com.other.samples'))
refuse(dict(pin,files=[[key,'Assets/../Pass.cs',digest]]))
refuse(dict(pin,files=[[key,'ProjectSettings/TagManager.asset',digest]]))
refuse(dict(pin,files=[['/tmp/input.cs',target,digest]]))
payload = materialize(origin,out,pin)
assert payload == {out/target:data}
path.write_bytes(data + b' ')
refuse(pin)
path.unlink()
real = parent/'Pass.cs'
real.write_bytes(data)
path.symlink_to(real)
refuse(pin)
path.unlink()
path.write_bytes(data)
(out/'Assets').symlink_to(parent, target_is_directory=True)
refuse(pin)
(out/'Assets').unlink()
assert list(out.iterdir()) == []
helpers['write'](payload)
assert (out/target).read_bytes() == data
try:
    helpers['write'](payload)
except FileExistsError:
    pass
else:
    raise AssertionError('Existing file overwritten')
assert path.read_bytes() == real.read_bytes() == data
`);
});

test('each package control requires a pinned sample root before producing a player project',()=>{
    run(`
pins = runpy.run_path('tools/stage-engine-samples.py')
upstream = [n for n,stage in tools['UPSTREAM'].items() if stage=='engine-samples']
assert len(upstream) >= 11
assert set(upstream) == {s.parent.parent.name for s in Path('Validation/Players').glob('*/Fixtures/sources.json')}
for name in upstream:
    spec = pins['fixture'](name)
    assert len(spec['files']) > 0
    assert len({t for _,t,_ in spec['files']}) == len(spec['files'])
    assert all(len(d)==64 and int(d,16)>=0 for _,_,d in spec['files'])
    profile = tools['PROBES'][name]
    if spec.get('package'):
        assert 'com.unity.' + spec['package'][len('com.unity.'):] == spec['package']
        assert profile['packages'][spec['package'][len('com.unity.'):]] == spec['version']
    rejects(ValueError,name,parent)
    rejects(ValueError,name,parent,parent)
    assert not (parent/name).exists()
for group in ('GlazeTrials','HandsetTrials','Surveyor'):
    rejects(ValueError,group,parent)
    assert not (parent/group).exists()
`);
});

test('Each Unity player build enables its own recorder and accepts an empty serialized failure string',()=>{
    run(`
import re
for name,profile in tools['PROBES'].items():
    export = tools['input_bytes'](name, 'Editor', name+'Export.cs').decode()
    capture = tools['probe_source'](name, name+'Capture.cs').decode()
    runtime = tools['input_bytes'](name, 'Runtime', name+'Trial.cs').decode()
    symbol = 'POLYSPECS_' + name.upper() + '_PLAYER'
    assert '#if ' + symbol + ' ' in capture, name
    assert re.findall('POLYSPECS_[A-Z0-9_]+_PLAYER',export)==[symbol], name
    assert 'Assets/'+name+'Client.unity' in export and 'Inputs/'+name+'Trace.js' in export, name
    # Public strings round-trip as "" on deserializing a saved scene.
    assert not re.search(r'\\bfailure\\s*[=!]=\\s*null(?!\\s*&&\\s*failure\\.Length\\s*>\\s*0)',runtime), name
    if profile.get('renderCamera'):
        assert 'camera.Render();' in capture and 'camera.targetTexture' in capture
        for incompatible in [{'foreground':True}, {'offscreen':True}, {'packages':{}}, {'renderCamera':False}]:
            tools['PROBES'][name] = dict(profile, **incompatible)
            try:
                tools['probe_source'](name,name+'Capture.cs')
            except ValueError:
                pass
            else:
                raise AssertionError('Invalid camera profile accepted: '+name)
            finally:
                tools['PROBES'][name] = profile
`);
});

test('AR Foundation reference projects declare why the player contains camera and microphone APIs',()=>{
    run(`
for flags in ({'usesARFoundation':True}, {'packages':{'xr.arfoundation':'6.7.1'}}):
    text = tools['settings']('Probe', flags)
    assert 'cameraUsageDescription: This Unity AR Foundation test' in text
    assert 'microphoneUsageDescription: This AR Foundation player' in text
text = tools['settings']('Probe', {'inputBackend':'InputSystem'})
assert 'cameraUsageDescription' not in text and 'microphoneUsageDescription' not in text
`);
});

test('recorded reference intervals flow from the batch player into the signed extension only',()=>{
    run(`
for name, profile in tools['PROBES'].items():
    if not profile.get('recordClock'):
        continue
    export = tools['input_bytes'](name, 'Editor', name+'Export.cs').decode()
    capture = tools['probe_source'](name,name+'Capture.cs').decode()
    trace = tools['probe_source'](name,name+'Trace.js').decode()
    assert 'Time.unscaledTimeAsDouble' in capture and 'frames.bin' in capture
    assert 'const timestamps=null;' in trace and 'set_captureFramerate' in trace
    assert export.index('BuildPipeline.BuildPlayer') < export.index('frames.bin') < export.index('LensBuild.Build')
    assert '.values' not in export and 'ReadDouble()' in export
    if profile.get('recordDisplay'):
        assert 'display.bin' in capture and 'display.bin' in export and 'viewportDpi' in export
    for bad in [{'foreground':True}, {'realtime':True}, {'offscreen':True}, {'recordClock':1}, {'window':[0,320]}]:
        tools['PROBES'][name] = dict(profile, **bad)
        try:
            tools['probe_source'](name,name+'Export.cs')
            raise AssertionError('Expected invalid reference settings')
        except ValueError:
            pass
    tools['PROBES'][name] = profile
`);
});
