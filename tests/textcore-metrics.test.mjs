import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const keys=['Width','Height','HorizontalBearingX','HorizontalBearingY','HorizontalAdvance'];
const decode=x=>keys.map(k=>Math.round(x['m_'+k]*64));
const encode=a=>Object.fromEntries(keys.map((k,i)=>['m_'+k,a[i]/64]));
// Inter Regular, glyph 2, sampled by Unity 6.7. Dynamic distance-field
// metrics and the rasterized glyph table differ by one unit of 1/64 px.
const design=[1760,2048,72,2048,1904],outline=[961,1117,39,1117,1039];
const atlas=[960,1117,39,1117,1039],hinted=[1024,1152,0,1152,1024];
function setup(renderMode,mode=1,existing=false){
    const flags=[];
    const driver={openFace:()=>((input,output)=>{
        const [op,index,mask]=new Int32Array(input,0,8),result=new Int32Array(output,0,16);
        result.fill(0);
        if(op===1)result.set([2816,2600,-650,3250,-125,100,1,0,2000,mask,0]);
        if(op===4){
            assert.equal(index,2);
            flags.push(mask);
            const data=mask===1?design:mask===32768?hinted:mask===2?atlas:null;
            assert.ok(data,'The font request must specify how to handle hinting');
            result.set(data,1);
        }
        return 0;
    })};
    const s=polyScene({v:1,nodes:[],fontEngine:{faces:[]},textCore:true,spans:true,buffers:true},[],driver);
    const call=(k,...args)=>s.call('TextCore.Text.FontAsset',k,null,args);
    const font={$sourceFace:{file:'test.ttf',buffer:new ArrayBuffer(8)}};
    const owner={$asset:true,m_GlyphTable:[],m_CharacterTable:[],m_AtlasPopulationMode:mode};
    if(existing)owner.m_GlyphTable.push({m_Index:2,m_Metrics:encode(atlas)});
    const face={m_UnitsPerEM:2816,m_PointSize:24,m_Scale:1};
    const id=call('CreateNativeFontAsset',face,font,null,'',s.entityId(owner),[],[],[],renderMode,0,0,0,4,0,owner);
    const read=()=>{
        const metrics={};
        assert.ok(call('TryGetGlyphMetrics',id,2,s.ref(metrics,'value')));
        return decode(metrics.value);
    };
    return {read,flags,call:(name,x)=>call(name,id,x),owner,face};
}
test('Distance-field outline bounds remain independent of cached atlas metrics',()=>{
    for(const mode of [4165,4134]){
        const {read,flags,owner}=setup(mode,1,true);
        assert.deepEqual(read(),outline);
        assert.deepEqual(read(),outline);
        assert.deepEqual(flags,[1]);
        assert.deepEqual(decode(owner.m_GlyphTable[0].m_Metrics),atlas);
        const fixed=setup(mode,0,true);
        assert.deepEqual(fixed.read(),atlas);
        assert.deepEqual(fixed.flags,[]);
    }
});
test('Switching render mode and face size invalidates cached measurements',()=>{
    const {read,flags,call,face}=setup(4165);
    assert.deepEqual(read(),outline);
    call('UpdateNativeFaceInfo',{...face,m_PointSize:48});
    assert.deepEqual(read(),[1921,2234,78,2234,2077]);
    call('UpdateNativeFaceInfo',face);
    call('UpdateNativeRenderMode',4169);
    assert.deepEqual(read(),hinted);
    call('UpdateNativeRenderMode',4117);
    assert.deepEqual(read(),atlas);
    call('UpdateNativeRenderMode',4122);
    assert.deepEqual(read(),hinted);
    assert.deepEqual(flags,[1,1,32768,2,32768]);
    call('DestroyNativeFontAsset');
});
