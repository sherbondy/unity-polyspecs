import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';

test('Mathf half conversion preserves every finite binary16 encoding, signed zero, subnormals and infinities',()=>{
    const m=polyMath();
    for(let i=0;i<=65535;i++){
        const x=m.scalar('HalfToFloat',[i]);
        if((i&32767)>31744){
            assert.ok(Number.isNaN(x));
            assert.ok((m.scalar('FloatToHalf',[x])&32767)>31744);
        }else{
            assert.equal(m.scalar('FloatToHalf',[x]),i);
            assert.equal(m.unhalf(i),x);
        }
    }
    for(let i=0;i<31743;i++){
        const f=(m.unhalf(i)+m.unhalf(i+1))*.5;
        assert.equal(m.scalar('FloatToHalf',[f]),i+1);
        assert.equal(m.scalar('FloatToHalf',[-f]),32768+i+1);
    }
    assert.equal(m.unhalf(0x8000),-0);
    assert.equal(m.half(0.5*2**-24),0);
    assert.equal(m.half(1.5*2**-24),2);
    assert.equal(m.half(1+2**-11),0x3c00);
    assert.equal(m.half(1+3*2**-11),0x3c02);
    assert.equal(m.half(65519),31743);
    assert.equal(m.half(65520),31744);
    const s=polyScene({v:1,nodes:[]},[]);
    assert.equal(s.call('Mathf','FloatToHalf',null,[-8]),0xc800);
    assert.equal(s.call('Mathf','HalfToFloat',null,[0xc800]),-8);
});
function stage(){
    const s=polyScene({v:1,tags:['Untagged','Player','Paths','__proto__','Unused'],nodes:[
        {id:1,name:'Start',kind:'MeshRenderer',lightmapIndex:43,realLightmapST:[3,4,5,6]},
        {id:2,name:'Second',tag:'Player'},
        {id:3,name:'Hidden',active:false,tag:'Player'}]},[]);
    const go=(i,type='GameObject')=>s.component(s.map[i],type);
    const game=(target,name,...args)=>s.call('GameObject',name,target,args);
    const handle=name=>s.call('TagHandle','GetExistingTag',null,[name]);
    return {s,go,game,handle};
}
test('The same project tag table drives handles, components, assignment, active searches and the result list',()=>{
    const {s,go,game,handle}=stage();
    const p=go(1),tr=go(1,'Transform');
    assert.equal(game(p,'CompareTag',s.zero('TagHandle')),1);
    assert.equal(s.call('TagHandle','ToString',handle('Unused'),[]),'Unused');
    assert.deepEqual(Array.from(game(null,'FindGameObjectsWithTag','Player'),x=>x.$node.name),['Second']);
    const dest=[p];
    game(null,'FindGameObjectsWithTag','Player',dest);
    assert.deepEqual(dest.map(x=>x.$node.name),['Second']);
    for(const tag of ['Paths','Player','__proto__']){
        game(p,'set_tag',tag);
        assert.equal(s.call('Component','CompareTag',tr,[handle(tag)]),1);
        assert.equal(game(p,'CompareTag',tag),1);
        assert.equal(game(p,'get_tag'),tag);
    }
    assert.throws(()=>handle('player'),/not defined/);
    assert.equal(game(p,'CompareTag','Missing'),0);
    game(p,'set_tag','Missing');
    assert.throws(()=>handle(''),/null or empty/);
    assert.equal(game(p,'get_tag'),'__proto__');
    assert.throws(()=>game(null,'FindWithTag','Missing'),/not defined/);
});
test('Lightmap slots and static and dynamic atlas transforms are independent renderer values',()=>{
    const {s,go}=stage();
    const r=go(1,'Renderer');
    const get=key=>s.call('Renderer','get_'+key,r,[]);
    const set=(key,value)=>s.call('Renderer','set_'+key,r,[value]);
    assert.equal(get('lightmapIndex'),43);
    assert.equal(get('realtimeLightmapIndex'),-1);
    assert.deepEqual({...get('realtimeLightmapScaleOffset')},{x:3,y:4,z:5,w:6});
    const a=get('lightmapScaleOffset');
    a.x=.5;
    assert.equal(get('lightmapScaleOffset').x,1);
    set('lightmapScaleOffset',a);
    a.x=.8;
    set('lightmapIndex',7);
    set('realtimeLightmapIndex',11);
    assert.equal(get('lightmapScaleOffset').x,.5);
    assert.equal(get('realtimeLightmapScaleOffset').x,3);
    assert.equal(get('lightmapIndex'),7);
    assert.equal(get('realtimeLightmapIndex'),11);
    for(const i of [-3,-2,-1,0,32767,32768,65533,65534,65535,65536]){
        set('lightmapIndex',i);
        assert.equal(get('lightmapIndex'),i>=0&&i<65535?i:-1);
    }
});
