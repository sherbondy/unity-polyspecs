import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function scene(){
    const fixed=[];
    const doc={v:1,mathVersion:67,dt:Math.fround(1/60),integerTime:true,i64:true,
        nodes:[{id:1,scripts:[{type:'Probe',fields:{}}]}],types:{Probe:{FixedUpdate:0}}};
    const s=polyScene(doc,[s=>fixed.push(s.time.fixedTime)]);
    return {fixed,s,get:key=>s.call('Time','get_'+key,null,[]),set:(key,v)=>s.call('Time','set_'+key,null,[v])};
}

test('the fixed loop uses tick boundaries while the integrator sees a float step',()=>{
    const {fixed,s,get,set}=scene();
    set('captureFramerate',30);
    s.tick(.017);
    assert.deepEqual(fixed,[0,1/60,2/60]);
    assert.equal(get('fixedDeltaTime'),Math.fround(1/60));
    set('timeScale',0);
    for(let i=0;i<7;i++)s.tick(.017);
    assert.equal(fixed.length,3);
    assert.equal(get('timeAsRational').m_Count,4704000);
    set('timeScale',.5);
    s.tick(.017);
    assert.equal(fixed.length,4);
    set('timeScale',2);
    s.tick(.017);
    assert.equal(fixed.length,8);
    assert.equal(get('timeAsRational').m_Count,7*2352000);
    assert.equal(s.exceptionCount,0);
});

test('fractional capture rates preserve scale quantization and rebase fixed time on rate changes',()=>{
    const {s,get,set}=scene();
    const change=(n,d=1,m=1)=>set('captureDeltaTimeRational',{$struct:true,m_Count:m,
        m_TicksPerSecond:{$struct:true,m_Numerator:n,m_Denominator:d}});
    set('fixedDeltaTime',.02);
    change(30000,1001);
    const elapsed=[];
    for(const scale of [1,.25,.5,.75,1.2,1.5,2.5,2,1,.5]){
        set('timeScale',scale);
        s.tick(.02);
        elapsed.push(get('timeAsRational').m_Count);
    }
    assert.deepEqual(elapsed,[1,1,1,1,2,3,5,7,8,8]);
    set('timeScale',1);
    change(24,1,2);s.tick(.02);
    const step=2822399/141120000;
    assert(Math.abs(get('fixedTimeAsDouble')-16*step)<1e-10);
    assert.equal(get('timeAsRational').m_Count,8);
    change(30000,1001);s.tick(.02);
    assert(Math.abs(get('fixedTimeAsDouble')-18*step)<1e-10);
    assert.equal(get('timeAsRational').m_Count,11);
    assert.equal(get('captureFramerate'),30);
    set('captureFramerate',27);
    assert.equal(get('captureDeltaTimeRational').m_Count,5226666);
    set('captureDeltaTime',.02);
    assert.equal(get('captureDeltaTimeRational').m_Count,2822399);
    set('captureFramerate',0);
    const before=get('timeAsDouble');
    s.tick(.014);
    assert(Math.abs(get('timeAsDouble')-before-.014)<1e-10);
});

test('clock conversion preserves large counts and rejects mixed rates',()=>{
    const {s}=scene();
    const rate=(m_Numerator,m_Denominator=1)=>({m_Numerator,m_Denominator,$struct:true});
    const duration=(m_Count,m_TicksPerSecond)=>({m_Count,m_TicksPerSecond,$struct:true});
    const out=s.ref([null],0),call=s.integerTime.invoke;
    const convert=(v,r)=>{
        call('Convert',v,r,out);
        return s.i64.string(s.get(out).m_Count);
    };
    const huge=duration(s.i64.make(1,2097152),rate(10));
    assert.equal(convert(huge,rate(10)),'9007199254740993');
    assert.equal(convert(huge,rate(11)),'9907919180215093');
    assert.equal(convert(huge,rate(4)),'3602879701896397');
    assert.equal(convert(huge,rate(30000,1001)),'26994603161061916');
    assert.equal(convert(huge,rate(141120000)),'9223372036854775807');
    assert.equal(convert(duration(-3,rate(10)),rate(4)),'-1');
    assert.equal(convert(duration(-3,rate(10)),rate(24)),'-8');
    assert.throws(()=>call('Subtract',huge,duration(1,rate(30)),out),e=>e.$type==='System.ArgumentException');
    assert.throws(()=>call('ToDouble',duration(0,rate(0,0))),e=>e.$type==='System.ArgumentException');
});
