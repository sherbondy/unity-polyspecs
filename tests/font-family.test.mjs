import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
function setup(){
    function face(family,width,materialId){
        const chars=' ?A',metrics=[10,12,String.fromCharCode(53,55,width+48),{}];
        const glyphs=Array.from(chars,(_,i)=>[0,7,width,8,i/3,0,(i+1)/3,0,i/3,1]);
        const world={glyphs:[glyphs],names:[family],line:[10,10,12,8],pixels:10,
            material:{name:family,materialId,texture:family,transparent:true,color:[1,1,1,1]}};
        return {name:family.replace(' ',''),fontSize:10,lineHeight:12,ascent:8,dynamic:true,world,rows:{10:[metrics]}};
    }
    const fonts=[face('Legacy',5,0),face('Ocean Wide',9,1)];
    const s=polyScene({v:1,nodes:[],fonts,fontEngine:{faces:fonts.map((f,font)=>({font,family:f.world.names[0],file:"Regular.ttf",style:"Regular",bytes:"AA=="}))},typography:true,worldText:true,mutableMeshes:[],
        types:{$factory:{}},ui:true,graphicMeshes:true,canvasApi:true,pictures:true,meshes:true,layout:true,legacyFont:0,characters:' ?A'},[],{});
    const run=(f,key,...args)=>s.call('Font',key,f,args);
    const make=(name,size=20)=>run(null,'CreateDynamicFontFromOSFont',name,size);
    return {s,run,make};
}
test('a requested family selects the first packaged dynamic face without shared mutable state',()=>{
    const {s,make,run}=setup();
    const list=['Missing','ocean wide','Legacy'];
    const face=make(list),other=make('OceanWide',10);
    assert.notEqual(face,other);
    assert.equal(run(face,'get_fontSize'),20);
    assert.equal(run(face,'get_lineHeight'),24);
    assert.equal(run(face,'get_ascent'),16);
    assert.equal(run(face,'get_dynamic'),1);
    assert.equal(run(face,'get_material').texture,'Ocean Wide');
    list.splice(1);run(face,'get_fontNames').pop();
    assert.deepEqual(run(face,'get_fontNames'),['Missing','ocean wide','Legacy']);
    run(face,'RequestCharactersInTexture','A',20,0);
    const chars=run(face,'get_characterInfo');
    assert.equal(chars[0].width,18);
    chars[0].width=0;
    assert.equal(run(face,'get_characterInfo')[0].width,18);
    assert.equal(run(other,'get_characterInfo').length,0);
    assert.equal(run(make('Missing'),'get_material').texture,'Legacy');
    s.call('Object','Destroy',null,[face]);s.tick(1/60);
    assert.ok(face.$dead&&!other.$dead);
});
test('clones of dynamic labels retain the runtime Font and refresh when replaced',()=>{
    const {s,make}=setup(),f=make('Ocean Wide');
    const go=s.call('GameObject','.ctor',null,['Status']);
    const field=s.call('GameObject','AddComponent',go,[],'UI.Text');
    const t=(obj,key,...args)=>s.call('UI.Text',key,obj,args);
    t(field,'set_font',f);t(field,'set_fontSize',20);t(field,'set_text','AA');
    assert.equal(t(field,'get_preferredWidth'),36);
    const clone=s.duplicate(field.$node,[]).components['UI.Text'];
    assert.ok(t(clone,'get_font')===f);
    t(field,'set_font',s.typography.fonts[0]);
    assert.equal(t(field,'get_preferredWidth'),20);
    assert.equal(t(clone,'get_preferredWidth'),36);
    const body=s.call('GameObject','.ctor',null,['World']);
    const label=s.call('GameObject','AddComponent',body,[],'TextMesh');
    s.call('TextMesh','set_font',label,[f]);
    assert.ok(s.duplicate(label.$node,[]).worldText.font===f);
});

test('a Font constructor accepts a packaged path and a new family refreshes only consumers of that Font',()=>{
    const {s,run,make}=setup();
    const [regular,wide]=run(null,'GetPathsToOSFonts');
    const chosen=run(null,'.ctor',wide);
    assert.deepEqual([...run(chosen,'get_fontNames')],['Ocean Wide']);
    const go=s.call('GameObject','.ctor',null,['Status']);
    const label=s.call('GameObject','AddComponent',go,[],'UI.Text');
    const set=(name,...args)=>s.call('UI.Text',name,label,args);
    set('set_font',chosen);set('set_fontSize',20);set('set_text','AA');
    assert.equal(set('get_preferredWidth'),36);
    const names=['Legacy'];
    run(chosen,'set_fontNames',names); names[0]='Ocean Wide';
    assert.deepEqual([...run(chosen,'get_fontNames')],['Legacy']);
    assert.equal(set('get_preferredWidth'),20);
    assert.equal(make('Ocean Wide').id,1);
    assert.equal(run(null,'.ctor',regular).id,0);
    run(chosen,'set_fontNames',['Ocean Wide']);
    assert.equal(set('get_preferredWidth'),36);
    assert.equal(run(null,'.ctor').id,0);
});
