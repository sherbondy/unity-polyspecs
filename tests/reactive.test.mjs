import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const reference=JSON.parse(readFileSync('Validation/Fixtures/bindings/reference.json'));
const fixture=()=>play('../Validation/Fixtures/bindings');
const tween='XR.Interaction.Toolkit.Utilities.Tweenables.',bindings='Unity.XR.CoreUtils.Bindings.';
test('compiled XRI bindings match the Unity Play Mode job and subscription reference',()=>{
    const app=fixture(),g=app.script('BindingProbe');
    app.tick(30);
    assert.deepEqual(app.logs,['PolySpecs bindings and tween sequence PASS']);
    for(const key of ['changes','first','second','value','count','result'])assert.equal(g[key],reference[key],key);
    for(const key of ['unbound','bound','completed'])assert.equal(!!g[key],reference[key],key);
    for(const key of ['point','orientation'])for(const k of Object.keys(reference[key]))
        assert(Math.abs(g[key][k]-reference[key][k])<1e-6,key+' '+k);
    app.state.dispose(g.$node);app.tick();
    assert.equal(g.motion.list.length,0);
});
test('24 async samples agree before reading the next tween job',()=>{
    const s=fixture().state,x=s.call(tween+'Primitives.FloatTweenableVariable','.ctor',null,[]);
    x.Value=1;x.target=11;
    for(const [i,n] of reference.results.entries()){
        s.call(tween+'TweenableVariableBase`1','HandleTween',x,[(i+1)/24]);
        assert(Math.abs(x.Value-n)<.00007,'frame '+i+' '+x.Value+' != '+n);
    }
    assert.equal(x.Value,11);
});
test('silent updates, repeated unbind and dispose, and nested subscriptions',()=>{
    const app=fixture(),s=app.state;
    app.tick();
    const b=s.reactive.variable(3),type=bindings+'Variables.BindableVariableBase`1';
    const invoke=(name,...args)=>s.call(type,name,b,args);
    const fn={receiver:app.script('BindingProbe'),id:app.doc.symbols.findIndex(x=>x.endsWith('.OnScore')),args:1};
    const sub=invoke('SubscribeAndUpdate',fn);
    const binding=(name)=>s.call(bindings+'IEventBinding',name,sub,[]);
    assert.equal(fn.receiver.value,3);
    invoke('SetValueWithoutNotify',7);assert.equal(fn.receiver.value,3);
    invoke('BroadcastValue');assert.equal(fn.receiver.value,7);
    binding('Unbind');binding('Unbind');assert.equal(b.list.length,0);
    binding('Bind');binding('Bind');assert.equal(b.list.length,1);
    binding('ClearBinding');binding('Bind');assert.equal(b.list.length,0);
});
test('float vectors are copied across math operators and use per-axis scalar broadcast',()=>{
    const s=fixture().state,M=polyMath(),t='Unity.Mathematics.float3';
    const point=s.call(t,'.ctor',null,[1,2,-3]),copy=s.call(t,'op_Implicit',null,[point]);
    point.x=6;
    assert.deepEqual([...M.ar(s.call(t,'op_Multiply',null,[2,copy]))],[2,4,-6]);
    assert.deepEqual([...M.ar(s.call(t,'op_Addition',null,[point,copy]))],[7,4,-6]);
    assert.equal(s.call('System.Single','IsNaN',null,[NaN]),1);
    assert.equal(s.call('System.Single','IsFinite',null,[Infinity]),0);
});

test('XRI jobs snap the full vector, publish one update later and keep the threshold exclusive',()=>{
    const s=fixture().state,m=polyMath();
    function result(kind,a,b,t){
        const x=s.call(tween+'Primitives.'+kind+'TweenableVariable','.ctor',null,[]);
        x.Value=a;x.target=b;
        const handle=()=>s.call(tween+'TweenableVariableBase`1','HandleTween',x,[t]);
        handle();
        assert.deepEqual(x.Value,a);
        handle();
        return x.Value;
    }
    const edge=Math.fround(.0005);
    assert.equal(result('Float',0,.00048,.2),.00048);
    assert.equal(result('Float',0,edge,.5),edge*.5);
    assert.equal(result('Float',1,5,-.5),-1);
    const pos=m.v(0,0,-.032);
    assert.deepEqual(result('Vector3',m.v(0,0,-.0317),pos,.5),pos);
    const pair=m.v2(.0004,.0004);
    assert.equal(result('Vector2',m.v2(),pair,.5).x,Math.fround(.0002));
    const a=m.q(0,0,0,0),b=m.q(0,0,0,.00025);
    assert.deepEqual(result('Vector4',a,b,.1),b);
    const tint=m.color(.2,.3,.2,.9);
    assert.deepEqual(result('Color',m.color(.2,.3,.2,.9004),tint,.1),tint);
});
