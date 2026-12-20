import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

test('rendering layers use sparse project bit positions independently of physics layers',()=>{
    const renderingLayers={names:['Base','Secondary','Glow'],values:[1,8,-2147483648],mask:2147483657,
        last:31,count:32,defaultMask:1};
    const s=polyScene({v:1,mathVersion:67,types:{},layers:{Glow:4},renderingLayers,nodes:[]},[]);
    const q=(k,...args)=>s.call('RenderingLayerMask',k,null,args);
    assert.equal(q('GetRenderingLayerCount'),32);
    assert.equal(q('GetDefinedRenderingLayerCount'),3);
    assert.equal(q('GetLastDefinedRenderingLayerIndex'),31);
    assert.equal(q('GetDefinedRenderingLayersCombinedMaskValue'),2147483657);
    assert.equal(q('get_defaultRenderingLayerMask'),1);
    assert.equal(s.call('LayerMask','NameToLayer',null,['Glow']),4);
    assert.equal(q('NameToRenderingLayer','Glow'),31);
    assert.equal(q('NameToRenderingLayer','glow'),-1);
    assert.equal(q('RenderingLayerToName',1),'');
    assert.equal(q('RenderingLayerToName',3),'Secondary');
    assert.equal(q('RenderingLayerToName',31),'Glow');
    assert.equal(q('GetMask',['Base','Glow','Glow','Unknown']),2147483649);
    const v=q('GetDefinedRenderingLayerValues'),k=q('GetDefinedRenderingLayerNames');
    v[0]=16;k[0]='Changed';
    assert.deepEqual(q('GetDefinedRenderingLayerNames'),['Base','Secondary','Glow']);
    assert.deepEqual(q('GetDefinedRenderingLayerValues'),[1,8,-2147483648]);
    assert.equal(s.call('RenderingLayerMask','op_Implicit',null,[2147483649],'System.Int32'),-2147483647);
    assert.equal(s.call('RenderingLayerMask','op_Implicit',null,[-2147483647],'System.UInt32'),2147483649);
    const slot=[0],ref=s.ref(slot,0);
    s.call('RenderingLayerMask','set_value',ref,[2147483657]);
    assert.equal(s.call('RenderingLayerMask','get_value',ref,[]),2147483657);
});
