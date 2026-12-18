// Summarize private, reviewed project runs without redistributing scene data.
// Give this tool the three Unity Test Runner XML reports in the order below.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {runInNewContext} from 'node:vm';
import {fromProject} from './runtime.mjs';
import {matchingEditor} from './unity-version.mjs';

const [addressXml,roomXml,fileXml]=process.argv.slice(2);
if(!addressXml||!roomXml||!fileXml)throw Error('Use node tools/workflows.mjs <address.xml> <room.xml> <files.xml> [--write]');
const read=f=>readFileSync(f,'utf8');
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const base=realpathSync('.work/SampleLab/Builds');
const source=JSON.parse(read('Validation/room.lock.json'));
const lab=resolve(base,'../Assets/ControlsRoom');
for(const [path,expected] of Object.entries(source.files)){
    const name=path.split('/').at(-1);
    const folder=source.folders[path.replace(/\.meta$/,'')]??'';
    assert.match(folder,/^[a-zA-Z0-9]*$/);
    const sum=digest(resolve(lab,folder,name));
    assert(sum===expected||(name.endsWith('.meta')&&sum===source.imports[path]),name);
}
const xml=`import sys,json
from xml.etree import ElementTree as xt
r=xt.parse(sys.argv[1]).getroot()
checks=r.findall(".//test-case")
if not checks or r.get("result")!="Passed" or not all(t.get("result")=="Passed" for t in checks):
    raise ValueError("Unity test run incomplete")
print(json.dumps(sorted(t.get("fullname") for t in checks)))`;
function results(path,suite,expected){
    const tests=JSON.parse(execFileSync('python3',['-B','-c',xml,path]));
    assert.deepEqual(tests,expected.map(x=>'PolySpecs.Measurements.'+suite+'.'+x).sort());
    return tests;
}
const play=[
    ...results(addressXml,'AddressChecks',['DependencyLifetime','DynamicKeyAndConversion']),
    ...results(roomXml,'SpatialRoomChecks',['PlaceSelectDragHome']),
    ...results(fileXml,'ResourceChecks',['FilesAndRequests'])
];
const scenarios={
    delivery:['Delivery','file label, Addressables crate, three seconds and release PASS'],
    quay:['Quay','22 checks, UTF-8 and UTF-16, binary bytes, three requests PASS'],
    address:['Address','32 checks, prefab, shared texture, callbacks and release PASS'],
    lookup:['Lookup','eight checks, dynamic keys, conversion and synchronous waiting PASS'],
    spatial:['Spatial','level placement, two hands, select, drag, six shapes and Home reset PASS']
};
const evidence=[],demos={},hz=[[15],[30],[60],[90],[120],[90,60,27,15,80]];
for(const [key,[scene,marker]] of Object.entries(scenarios)){
    const dir=realpathSync(read(resolve(base,'latest-'+key+'.txt')).trim());
    assert.equal(dirname(dir),base);
    const project=resolve(dir,'Project'),proof=JSON.parse(read('Validation/simulator/'+key+'.json'));
    const script=digest(resolve(project,'Assets/Bridge.js'));
    const build=JSON.parse(read(resolve(dir,'report.json')));
    assert(build.accepted&&build.signatureVerified&&build.mode==='Standalone');
    assert.equal(build.sha256,proof.packageSha256);
    assert.equal(build.packageId,proof.packageId);
    assert.equal(build.packageBytes,proof.packageBytes);
    evidence.push(build,proof);
    assert.equal(proof.mode,build.mode);
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert.equal(proof.label,key);
    assert.equal(proof.scriptSha256,script);
    assert.equal(proof.packageSha256,digest(resolve(dir,'PolySpecs.spk')));
    assert(proof.signatureVerified&&proof.packageBytes<=25_000_000&&proof.warningCount===0&&proof.errors===0);
    assert(proof.checkpoints.some(line=>line.endsWith(marker)));
    const text=read('Validation/Interop/'+scene+'Trace.js');
    const run=demos[key]={scriptSha256:script,packageSha256:proof.packageSha256,
        traceSha256:digest('Validation/Interop/'+scene+'Trace.js'),replays:[]};
    for(const rates of hz){
        const lines=[];
        const input=runInNewContext(text+'\npolyExtension.beforeTick',{print:m=>lines.push(m)});
        const {state,doc,tick}=fromProject(project);
        if(key==='spatial'){
            assert.equal(doc.name,'SpatialUI');
            assert.equal(doc.scale,4.5);assert.equal(doc.xr.surfaces,true);
            const required=['Select','SelectOption','Slider','AddButton','UIManager','InputManager','ButtonVisual','LoadSceneButton'];
            for(const type of required)assert(doc.symbols.some(s=>s.startsWith('PICO.SpatialDemo.'+type+'.')),type);
            run.classes=required;
            const corners=state.nodes.filter(n=>/^anchor[NP]{3}$/.test(n.name));
            assert.equal(corners.length,8);
            assert.equal(new Set(corners.map(n=>n.name)).size,8);
            assert(corners.every(n=>n.parts?.length===1&&n.parts[0].name==='White'&&
                n.parts[0].lit&&doc.meshes[n.parts[0].mesh]));
            assert.equal(new Set(corners.map(n=>n.parts[0].mesh)).size,1);
            const icons=Object.entries(doc.textureInfo).filter(([,t])=>t.name==='Home'&&t.width===66&&t.height===71);
            assert.equal(icons.length,1);
            assert(state.nodes.some(n=>n.name==='Image'&&n.parts?.some(p=>p.texture===icons[0][0])));
            run.corners=corners.length;
            run.homeIcon=[icons[0][1].width,icons[0][1].height];
            assert.equal(proof.textures,1);
            assert.deepEqual(proof.diagnostics,[]);
        }else if(key==='delivery'){
            assert.equal(doc.textAssets.length,1);
            assert.equal(doc.addresses.length,1);
            assert.deepEqual(Array.from(doc.addresses[0].keys),['supply/crate']);
            run.entries=1;run.files=1;
        }else if(key==='quay'){
            assert.equal(doc.textAssets.length,4);
            assert.equal(doc.textAssets.filter(r=>r.raw).length,2);
            assert.equal(doc.textAssets.find(r=>r.name==='North').size,20);
            run.files=4;run.binary=2;
        }else{
            assert.equal(doc.addressablesVersion,'2.7.6');
            assert.equal(doc.addresses.length,2);assert.equal(proof.textures,1);
            assert(doc.addresses.every(item=>!item.keys.includes('unreferenced')));
            const a=doc.addresses.find(r=>r.types.includes('GameObject'));
            const b=doc.addresses.find(r=>r.types.includes('Texture2D'));
            assert(b.dependencies.length>0&&b.dependencies.every(id=>a.dependencies.includes(id)));
            run.version=doc.addressablesVersion;run.shared=b.dependencies.length;
            run.entries=2;run.textures=proof.textures;
        }
        let n=0;
        for(;n<650&&!lines.length;n++){
            input(state,p=>state.spatial.update(p));
            tick(1,1/rates[n%rates.length]);
        }
        assert.equal(lines.length,1);
        assert(lines[0].endsWith(marker));
        if(key==='spatial'){
            assert.equal(state.nodes.filter(n=>!n.dead&&n.name.endsWith('(Clone)')).length,0);
        }else if(key==='quay'){
            const result=state.find('Quay').scripts[0];
            assert(result.complete&&!result.failure&&result.checks===22);
        }else assert.equal(state.addresses.count(),0);
        run.replays.push({hz:rates,frames:n,passed:true});
    }
    console.log(key,run.replays.length,'replays');
}
const report={unity:matchingEditor(evidence),play,room:source.revision,
    inputs:Object.keys(source.files).length,scene:source.files[source.source],demos};
const output=JSON.stringify(report,null,2)+'\n';
if(process.argv.includes('--write'))writeFileSync('Validation/workflows.json',output);
else assert.equal(output,read('Validation/workflows.json'));
