import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyWorldText} from '../tools/world-text.mjs';

test('every signed world text observation must match its Unity reference',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/worldtext.json'));
    assert(verifyWorldText(proof)<=.00001);
    for(const change of [p=>p.comparison.count--,p=>p.comparison.sources={},p=>p.checkpoints.pop(),
        p=>p.diagnostics.push('PS339'),p=>p.comparison.reference=p.comparison.reference.slice(8),
        p=>{
            const bytes=Buffer.from(p.comparison.simulator,'base64');
            bytes.writeFloatLE(bytes.readFloatLE(109*4)+.0001,109*4);
            p.comparison.simulator=bytes.toString('base64');
        }]){
        const copy=structuredClone(proof);change(copy);
        assert.throws(()=>verifyWorldText(copy));
    }
});

function sample(textGenerator=false){
    const chars=' ?ATo',metrics=[10,12,String.fromCharCode(...[5,7,9,10,7].map(v=>v+48)),{To:-1}];
    const glyphs=Array.from(chars,(c,i)=>c===' '?[0,0,0,0,0,0,0,0,0,0]:[0,7,5,8,i/5,0,(i+1)/5,0,i/5,1]);
    const atlas={glyphs:[glyphs],names:['Test'],line:[10,10,12,8],pixels:10,
        material:{name:'Font Material',materialId:0,texture:'ink',transparent:true,color:[1,1,1,1]}};
    const face={name:'Test',fontSize:10,lineHeight:12,ascent:8,dynamic:true,world:atlas,rows:{10:[metrics]}};
    const s=polyScene({v:1,nodes:[],fonts:[face],typography:true,worldText:true,mutableMeshes:[],
        legacyFont:0,characters:chars,textGenerator},[],{});
    const go=s.call('GameObject','.ctor',null,['Test']);
    const c=s.call('GameObject','AddComponent',go,[],'TextMesh');
    const n=c.$node,t=(key,v)=>s.call('TextMesh','set_'+key,c,[v]);
    const r=(key,...args)=>s.call('Renderer',key,n.components.MeshRenderer,args);
    const box=()=>r('get_localBounds');
    return {s,n,c,t,r,box};
}

test('the label is a mesh renderer, independent of the shared font and mutable across draw calls',()=>{
    const {s,n,c,t,r,box}=sample();
    const font=s.call('TextMesh','get_font',c,[]);
    assert.equal(r('get_sharedMaterial'),s.call('Font','get_material',font,[]));
    assert.equal(s.component(n,'MeshFilter'),null);
    t('text','To\nA');t('anchor',4);t('offsetZ',2);t('alignment',2);
    const b=box(),m=n.drawMesh.mesh;
    assert.equal(b.center.z,2);
    assert.equal(b.size.x,1.6);
    assert.equal(b.size.y,2.2);
    assert.equal(m.vertexCount,12);
    assert.equal(m.parts[0].indices.length,18);
    assert.equal(m.vertices[8].x,-.1);
    assert.equal(m.vertices[0].z,2);
    assert.equal(m.uv[0].x,.6);
    assert.equal(m.uv[0].y,0);
    assert.equal(m.uv[1].y,1);
    const topology=m.topology,revision=m.revision;
    s.tick(1/60);
    assert.equal(m.revision,revision);
    t('text','<color=#00ff00>ATo</color>');s.tick(1/60);
    assert.equal(m.topology,topology);
    assert(m.revision>revision);
    assert.deepEqual({...m.colors[0]},{r:0,g:1,b:0,a:1});
    t('text','A');s.tick(1/60);
    assert.equal(m.parts[0].indices.length,6);
    assert.equal(m.vertexCount,4);
    t('text','Ω');s.tick(1/60);
    assert(n.worldText.fallback);assert.equal(m.vertexCount,0);
    t('text','A');s.tick(1/60);assert(!n.worldText.fallback);
    s.call('Object','DestroyImmediate',null,[c]);
    assert.equal(s.component(n,'TextMesh'),null);
    assert(s.component(n,'MeshRenderer'));
    assert.equal(s.meshes.draws(n).length,0);
});

test('yield instructions retain their runtime type in checked reference arrays',()=>{
    const s=polyScene({v:1,nodes:[],valueContracts:true,types:{$elements:{'WaitForSeconds[]':['WaitForSeconds',0]}}},[],{});
    const items=s.boxes.tag(Array(2).fill(null),'WaitForSeconds[]');
    const pause=kind=>s.call(kind,'.ctor',null,[.125]);
    const wait=pause('WaitForSeconds');
    s.storeReference(items,0,wait);
    assert.equal(items[0],wait);
    assert.equal(wait.seconds,.125);
    s.storeReference(items,1,null);
    for(const type of ['WaitForFixedUpdate','WaitForEndOfFrame']){
        const other=pause(type);
        assert.equal(other.$type,type);
        assert.throws(()=>s.storeReference(items,0,other),err=>err.$type==='System.ArrayTypeMismatchException');
    }
});

function legacySheet(){
    const {s}=sample(true),face=s.typography.fonts[0];
    const g=s.call('TextGenerator','.ctor',null,[]);
    const api=(name,...args)=>s.call('TextGenerator',name,g,args);
    function populate(str,options={}){
        const err={value:-1},ref={$ref:true,owner:err,key:'value'};
        const {font=face,style=0,size=10,scale=1,space=1,rich=false,fit=false,lo=6,hi=16,
            horizontal=0,vertical=1,anchor=0,w=100,h=80,align=false}=options;
        const ok=api('Populate_Internal',str,font,{r:1,g:1,b:1,a:1},size,scale,space,style,rich,fit,lo,hi,
            vertical,horizontal,true,anchor,{x:w,y:h},{x:0,y:0},false,align,ref);
        assert.equal(ok,+!!font);assert.equal(err.value,font?0:4);
    }
    return {s,g,api,populate};
}

test('legacy generation shares the exported kerning, geometry, packed UVs and independent copy lists',()=>{
    const {g,api,populate}=legacySheet();
    populate('To\nA');
    assert.equal(api('get_characterCount'),5);
    assert.equal(api('get_vertexCount'),12);
    assert.equal(api('get_lineCount'),2);
    const lines=api('GetLinesArray');
    assert.deepEqual([...lines].map(l=>l.startCharIdx),[0,3]);
    const chars=[0];
    api('GetCharactersInternal',chars);
    assert.equal(chars.length,5);
    // Kerning affects the advance to the next cursor. Individual
    // metrics retain the glyph's own unkerned width.
    assert.equal(chars[1].charWidth+chars[0].charWidth,17);
    assert.equal(chars[2].cursorPos.x-chars[0].cursorPos.x,16);
    assert.equal(chars[3].cursorPos.y,chars[0].cursorPos.y-12);
    assert.equal(api('get_rectExtents').width,Math.fround(100+.0001));
    assert.equal(api('get_rectExtents').height,22);
    const v=api('GetVerticesArray'),t=v[0];
    assert.equal(t.$type,'UIVertex');
    assert.equal(t.uv0.x,.6);
    assert.equal(t.uv0.y,1);
    assert.equal(t.position.y-v[3].position.y,8);
    assert.equal(v[1].position.x-t.position.x,5);
    t.position.x=123;
    api('GetVerticesInternal',g.m_Verts);
    assert.equal(g.m_Verts[0].position.x,0);
    populate('To\nA',{horizontal:1});
    assert.equal(api('get_rectExtents').width,16);
    assert.equal(api('get_rectExtents').height,22);
    populate('To\nA',{horizontal:1,vertical:0});
    assert.equal(api('get_rectExtents').width,16);
    assert.equal(api('get_rectExtents').height,Math.fround(80+.0001));
    populate('<color=#ff0000>A</color>',{rich:true});
    const colored=api('GetVerticesArray');
    assert.equal(colored.length,4);
    assert.deepEqual([colored[0].color.r,colored[0].color.g,colored[0].color.a],[255,0,255]);
    assert.equal(v.length,12);
});

test('legacy layouts reflow, resize, clip by line and keep the layout and draw caches independent',()=>{
    const {s,g,api,populate}=legacySheet();
    populate('A A A',{w:17});
    assert.deepEqual([...api('GetLinesArray')].map(l=>l.startCharIdx),[0,2,4]);
    populate('A A A',{w:17,h:22,vertical:0});
    assert.equal(api('get_lineCount'),2);
    populate('AAAA',{w:36,h:10,vertical:0,fit:true});
    assert.equal(api('get_fontSizeUsedForBestFit'),10);
    populate('AA',{font:null});
    const n={ui:{legacy:{fontSize:12,pixelsPerUnit:1},face:s.typography.fonts[0]},label:{color:{r:1,g:1,b:1,a:1}}};
    const draw=s.legacyText.text('get_cachedTextGenerator',n);
    assert.notEqual(draw,s.legacyText.text('get_cachedTextGeneratorForLayout',n));
    assert.equal(draw,s.legacyText.text('get_cachedTextGenerator',n));
    draw.m_HasGenerated=1;s.legacyText.invalidate(n);
    assert.equal(draw.m_HasGenerated,0);
    s.release(g);s.release(g);
    assert.throws(()=>api('GetLinesArray'),e=>e.$type==='System.ObjectDisposedException');
});

test('legacy anchoring preserves terminal kerning and uses ink for geometry alignment',()=>{
    const {api,populate}=legacySheet();
    const cursor=()=>[...api('GetCharactersArray')].map(c=>c.cursorPos.x);
    populate('To',{anchor:1});
    // The pair advances 16 pixels. Its last cursor plus the unkerned
    // width spans 17 while the painted glyphs cover just 14.
    assert.deepEqual(cursor(),[41,51,57]);
    populate('To',{anchor:1,align:true});
    const v=api('GetVerticesArray');
    assert.deepEqual(cursor(),[43,53,59]);
    assert.deepEqual([v[0].position.x,v[5].position.x],[43,57]);
    assert.equal(api('get_rectExtents').height,8);
    assert.deepEqual([v[0].position.y,v[3].position.y],[8,0]);
    populate('To',{anchor:1,horizontal:1});
    assert.equal(api('get_rectExtents').width,16);
    assert.equal(cursor()[2],16);
    populate('A A',{anchor:2,w:17});
    assert.deepEqual(cursor(),[8,17,8,17]);
});
test('geometry alignment has an empty ink box for spaces and a stable baseline for the next glyph',()=>{
    const {api,populate}=legacySheet();
    populate('  ',{align:true,anchor:4});
    assert.equal(api('get_rectExtents').height,0);
    assert.equal(api('get_vertexCount'),0);
    assert.equal(api('get_lineCount'),1);
    const line=api('GetLinesArray')[0];
    assert.equal(line.topY,8);
    for(const c of api('GetCharactersArray'))assert.equal(c.cursorPos.y,line.topY);
    populate('A',{align:true,anchor:4,vertical:0});
    const v=api('GetVerticesArray');
    assert.deepEqual([v[0].position.y,v[3].position.y],[44,36]);
    assert.equal(api('get_rectExtents').height,Math.fround(80+.0001));
});
