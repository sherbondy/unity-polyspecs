import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function open(faces=[
    {file:'Regular.ttc',bytes:'AAH/',font:0,family:'Quay',style:'Regular',faces:['Quay - Regular','Quay - Condensed']},
    {file:'Regular.ttc',bytes:'BAU=',font:1,family:'Book',style:'Bold'},
    {file:'Extras/Layer:4.otf',bytes:'Bgc=',font:2,family:'Quay',style:'Italic'}
]){
    const s=polyScene({v:1,nodes:[],types:{},collections:true,scheduling:true,storage:{},volumes:true,i64:true,
        fontEngine:{faces},streamFiles:[['list',0]],streamBlocks:['YQ=='],fileStreams:true},[],{});
    const call=(name,...args)=>s.call('TextCore.LowLevel.FontEngine',name,null,args);
    const fonts=name=>s.call('Font',name,null,[]);
    const file=(name,...args)=>s.storage.file(name,args);
    const dir=(name,...args)=>s.volumes.call('Directory',name,null,args);
    const paths=fonts('GetPathsToOSFonts');
    return {s,call,fonts,file,dir,paths};
}
test('font paths address each embedded file once and share no names with StreamingAssets',()=>{
    const {paths,dir,file,fonts}=open();
    assert.equal(new Set(paths).size,3);
    assert.deepEqual([...dir('GetFiles','/data/Fonts','*')].sort(),[...paths].sort());
    assert.deepEqual([...dir('GetFiles','/data/StreamingAssets','*')],['/data/StreamingAssets/list']);
    assert.ok(paths.every(p=>/^\/data\/Fonts\/[^/:]+$/.test(p)));
    const copy=fonts('GetPathsToOSFonts');copy.length=0;
    assert.deepEqual([...fonts('GetPathsToOSFonts')],[...paths]);
    assert.deepEqual([...file('ReadAllBytes',paths[0])],[0,1,255]);
    assert.deepEqual([...file('ReadAllBytes',paths[1])],[4,5]);
    assert.equal(file('Exists','/data/Fonts/../list'),0);
    file('Copy',paths[0],'/persistent/saved.ttf');
    assert.deepEqual([...file('ReadAllBytes','/persistent/saved.ttf')],[0,1,255]);
    assert.throws(()=>file('WriteAllText',paths[0],'replacement'),/read-only/i);
    assert.throws(()=>file('Delete',paths[0]),/read-only/i);
    assert.throws(()=>dir('Delete','/data/Fonts',true),/read-only/i);
    assert.equal(file('Exists',paths[0]),1);
});
test('family names, full face names and references preserve collection order and indices',()=>{
    const {s,paths,call,fonts}=open();
    assert.deepEqual([...fonts('GetOSInstalledFontNames')],['Quay','Book']);
    assert.deepEqual([...call('GetSystemFontNames')],['Quay - Regular','Quay - Condensed','Book - Bold','Quay - Italic']);
    const all=call('GetSystemFontReferences');
    assert.deepEqual(Array.from(all,item=>item.faceIndex),[0,1,0,0]);
    assert.deepEqual(Array.from(all,item=>item.filePath),[paths[0],paths[0],paths[1],paths[2]]);
    all[0].familyName='changed';
    assert.equal(call('GetSystemFontReferences')[0].familyName,'Quay');
    const box={},reference=s.ref(box,'selected',null);
    assert.equal(call('TryGetSystemFontReference','QUAY','condensed',reference),1);
    assert.equal(box.selected.filePath,paths[0]);
    assert.equal(box.selected.faceIndex,1);
    assert.equal(call('TryGetSystemFontReference','Book','Italic',reference),0);
    assert.equal(box.selected.filePath,null);assert.equal(box.selected.familyName,null);assert.equal(box.selected.faceIndex,0);
    assert.equal(call('TryGetSystemFontReference','Quay','',reference),1);
    assert.equal(box.selected.styleName,'Regular');
    assert.equal(call('LoadFontFace','/Users/host/Regular.ttc'),1);
    assert.equal(call('LoadFontFace','../Regular.ttc'),1);
});
test('an empty font inventory exposes no host directories or implicit names',()=>{
    const {paths,call,dir,fonts}=open([]);
    assert.equal(paths.length,0);
    assert.equal(fonts('GetOSInstalledFontNames').length,0);
    assert.equal(call('GetSystemFontNames').length,0);
    assert.equal(dir('Exists','/data/Fonts'),0);
    assert.equal(call('GetFontFaces'),null);
});
