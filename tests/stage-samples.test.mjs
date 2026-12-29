import test from 'node:test';
import {execFileSync} from 'node:child_process';

function staging(body) {
    execFileSync('python3',['-B','-c',`
import json, io, runpy, tarfile
from pathlib import Path
from hashlib import sha256
from tempfile import TemporaryDirectory
def loader(name):
    return runpy.run_path('tools/stage-' + name + '.py')
def digest(blob):
    return sha256(blob).hexdigest()
def refuses(action):
    try:
        list(action())
    except ValueError:
        return
    raise AssertionError('Expected source verification to fail')
def write(file, blob):
    file.parent.mkdir(parents=True,exist_ok=True)
    file.write_bytes(blob)
    return digest(blob)
with TemporaryDirectory() as work:
    package = Path(work).resolve()
    ${body.trim().split('\n').join('\n    ')}`],{stdio:'pipe'});
}

test('Package staging requires the recorded sample contents and preserves Unity identities',()=>{
    staging(`
fetch = loader('cinemachine-rig')['materialize']
asset = '3D Samples/Test.unity'
path = package/'Samples~'/asset
meta = Path(str(path)+'.meta')
write(package/'package.json',b'{"name":"com.unity.cinemachine","version":"6.7.0"}')
pin = {'version':'6.7.0','metadata':{asset:write(meta,b'id')}}
target = 'Assets/Samples/Cinemachine/6.7.0/' + asset
catalog = {'files':{target:write(path,b'scene')}}
assert dict(fetch(package,pin,catalog)) == {target:b'scene', target+'.meta':b'id'}
meta.write_bytes(b'other')
refuses(lambda: fetch(package,pin,catalog))
meta.unlink()
meta.symlink_to(path)
refuses(lambda: fetch(package,pin,catalog))
controls = loader('input-system')
write(package/'package.json',b'{"name":"com.unity.inputsystem","version":"6.7.0"}')
for name,(folder,count,checksum) in controls['SAMPLES'].items():
    assert len(checksum)==64
    directory=package/'Samples~'/folder
    directory.mkdir(exist_ok=True)
    for i in range(count):
        write(directory/str(i),b'x')
    refuses(lambda: controls['inputs'](package,name))
`);
});

test('Cinemachine UI dependencies resolve through the pinned GUID before staging any file',()=>{
    staging(`
fetch = loader('cinemachine-rig')['materialize']
write(package/'package.json',b'{"name":"com.unity.cinemachine","version":"6.7.0"}')
pin = {'version':'6.7.0','metadata':{}}
catalog = {'files':{}}
prefix = 'Assets/Samples/Cinemachine/6.7.0/'
def stage():
    return fetch(package,pin,catalog)
def add(name,body,guid):
    dst = package/'Samples~'/name
    catalog['files'][prefix+name] = write(dst,body)
    pin['metadata'][name] = write(Path(str(dst)+'.meta'),b'guid: ' + guid + bytes([13,10]))
def markup(query):
    url = b'project://database/Assets/Samples/Cinemachine/3.0.0-pre.5/Shared%20Assets/Test.uss?fileID=1' + query
    add('Menu.uxml',b'<Style src="' + url + b'&amp;type=3#Test"/>',b'a'*32)
query = b'&amp;guid=' + b'b'*32
markup(query)
refuses(lambda: [next(stage())])
add('Shared Assets/Test.uss',b'.test {}',b'c'*32)
refuses(stage)
add('Shared Assets/Test.uss',b'.test {}',b'b'*32)
markup(b'')
refuses(stage)
markup(query + query)
refuses(stage)
markup(query)
assert dict(stage())[prefix+'Shared Assets/Test.uss'] == b'.test {}'
`);
});

test('Royale staging checks both the source bytes and the common Unity migration',()=>{
    staging(`
royale = loader('royale-ui')
name = 'Assets/Piece.cs'
original = b'public class Piece : VisualElement {}'
pin = {'files':{name:write(package/name,original)},'unity67':{name:digest(original)}}
def stage():
    return royale['materialize'](package,pin)
refuses(stage)
upgrade = royale['convert'](name,original)
assert b'[UxmlElement]' in upgrade and b'partial class Piece' in upgrade
pin['unity67'][name]=digest(upgrade)
assert dict(stage())=={name:upgrade}
assert (package/name).read_bytes() == original
(package/name).write_bytes(upgrade)
refuses(stage)
`);
});

test('Timeline staging checks customization scripts and metadata before opening the TMP archive',()=>{
    staging(`
scripts = loader('timeline-samples')
timeline = package/'timeline'
ui = package/'ui'
write(timeline/'package.json',b'{"name":"com.unity.timeline","version":"6.7.0"}')
write(ui/'package.json',b'{"name":"com.unity.ugui","version":"2.7.0"}')
pins={'timeline':'6.7.0','ugui':'2.7.0','files':{}}
for section in scripts['SECTIONS']:
    name = section+'/Actor.cs'
    pins['files'][name]=write(timeline/'Samples~/Customization'/name,b'class Actor {}')
archive = ui/'Package Resources/TMP Essential Resources.unitypackage'
def embed(dest):
    blob = io.BytesIO()
    with tarfile.open(fileobj=blob,mode='w:gz') as tar:
        for path,data in [('pathname',dest),('asset',b'asset bytes'),('asset.meta',b'id')]:
            member = tarfile.TarInfo('id/'+path)
            member.size = len(data)
            tar.addfile(member,io.BytesIO(data))
    pins['resources']=write(archive,blob.getvalue())
def unpack():
    return scripts['originals'](timeline,ui,pins)
embed(b'Assets/TextMesh Pro/../../outside')
refuses(unpack)
embed(b'Assets/TextMesh Pro/Test.asset')
files=unpack()
assert files['Assets/TextMesh Pro/Test.asset']==b'asset bytes'
assert files['Assets/TextMesh Pro/Test.asset.meta']==b'id'
archive.write_bytes(b'changed')
refuses(unpack)
embed(b'Assets/TextMesh Pro/Test.asset')
write(timeline/'Samples~/Customization/Text/Actor.cs.meta',b'changed')
refuses(unpack)
`);
});

test('image tracking imports the original demo files and rejects replacements and linked files',()=>{
    staging(`
build=loader('image-tracking')['originals']
folder=package/'Assets/ImageTracking/Scripts'
pin={'files':{}}
for name in ['NumberManager.cs','ImageTrackingObjectManager.cs']:
    path=folder/name
    pin['files'][str(path.relative_to(package))]=write(path,name.encode())
assert dict(build(package,pin))['NumberManager.cs']==b'NumberManager.cs'
write(path,b'wrong version')
refuses(lambda:build(package,pin))
path.unlink()
copy=package/'Other.cs'
write(copy,path.name.encode())
path.symlink_to(copy)
refuses(lambda:build(package,pin))
`);
});
