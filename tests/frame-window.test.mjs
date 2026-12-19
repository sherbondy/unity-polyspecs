import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/frameWindow.js','utf8');
const frameWindow=runInNewContext(source+'\npolyFrameWindow');
function record(seconds=600){
    const logs=[],labels=[];
    let clock=400e9;
    const meter=frameWindow(seconds,()=>clock,x=>labels.push(x),x=>logs.push(x));
    const step=ns=>{clock+=ns;return meter.update()};
    const many=(count,ns)=>{let last;for(let i=0;i<count;i++)last=step(ns);return last};
    meter.update();
    return {logs,labels,meter,step,many};
}

test('Ten wall-clock minutes, not simulated frame counts, with no samples dropped',()=>{
    const {logs,labels,meter,many,step}=record();
    meter.pointer(2,true);meter.pointer(2,true);meter.pointer(1,true);
    meter.pointer(2,false);meter.pointer(2,true);
    assert.equal(many(23999,25e6),undefined);
    const r=step(25e6);
    assert.equal(r.frames,24000);
    assert.equal(r.elapsedMs,600000);
    assert.equal(r.interactions,3);
    assert.equal(r.p95,750);
    assert.equal(r.p99,750);
    assert.equal(r.late,0);
    assert.equal(r.restarts,0);
    assert.match(labels.at(-1),/30 FPS target met/);
    assert.equal(labels.length,601);
    assert.equal(logs.length,2);
    assert.deepEqual(JSON.parse(logs[1].slice('Frame test complete '.length)),{...r});
    assert.equal(step(90e9),undefined);
    meter.interrupt();meter.pause(true);
    assert.equal(logs.length,2);
});
test('Nearest-rank P95 keeps hitches and treats exactly five percent separately from one extra slow frame',()=>{
    for(const slow of [49,50,51]){
        const {many,step}=record(15);
        const fast=1000-slow;
        const duration=slow*40e6+fast*13e6;
        many(slow-1,40e6);
        many(fast,13e6);
        const result=step(40e6+15e9-duration);
        assert.equal(result.frames,1000);
        assert.equal(result.p95,slow<=50?390:1200);
        assert.equal(result.p99,1200);
        assert.equal(result.late,slow);
        assert.equal(result.maxMs,(40e6+15e9-duration)/1e6);
    }
});
test('Slow overall throughput is visible even if the 95th percentile looks healthy',()=>{
    const {many,step,labels}=record(15);
    many(380,20e6);
    const r=step(8e9);
    assert.equal(r.maxMs,8000);assert.equal(r.late,1);
    assert.equal(r.elapsedMs,15600);
    assert.equal(r.p95,600);
    assert.match(labels.at(-1),/Below/);
});
test('Pause discards all accumulated frames and input. Time away never earns a pass',()=>{
    const {many,step,meter,logs}=record(15);
    many(120,50e6);meter.pointer(1,true);
    meter.pause(true);meter.pause(true);step(70e9);
    meter.pause(false);step(320e9);
    many(748,20e6);meter.pointer(1,true);meter.pointer(1,true);
    assert.equal(step(20e6),undefined);
    const result=step(20e6);
    assert.equal(result.frames,750);assert.equal(result.elapsedMs,15000);
    assert.equal(result.restarts,1);assert.equal(result.interactions,1);
    assert.equal(result.late,0);
    assert.equal(logs.filter(l=>l.includes('discarded 120 intervals')).length,1);
});
test('Backwards or non-finite clocks, invalid durations and interrupted runs cannot issue results',()=>{
    for(const v of [-1,0,14,3601,30.5,NaN])assert.throws(()=>record(v),/duration/);
    for(const v of [0,NaN,-5,Infinity]){
        const {step,logs}=record(15);
        step(v);step(90e9);
        assert.match(logs.at(-1),/invalid clock/);
    }
    const {meter,step,logs}=record(15);
    meter.interrupt();step(18e9);
    assert.equal(logs.at(-1),'Frame test interrupted');
});
test('Only the optional standalone component needs a high precision clock',()=>{
    const view={setRenderOrder(){}};
    const child=()=>({getTransform:()=>({setLocalPosition(){}}),createComponent:()=>view});
    const overlay=runInNewContext(source+'\npolyFrameOverlay',{vec3:function(){}});
    const logs=[];
    assert.equal(overlay(600,null,child,v=>logs.push(v)),null);
    assert.match(view.text,/clock unavailable/);
    assert.equal(logs.length,1);
});

import {readFrameWindow,verifyFrameWindow} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

test('Window logs support a single session across restarts and never echo field contents',()=>{
    const {meter,logs,many,step}=record(600);
    many(500,20e6);meter.pause(true);meter.pause(false);step(20e9);
    many(30000,20e6);
    const messages=logs.map(s=>'[Simulator 2] [PolySpecs] '+s);
    const view=readFrameWindow(['private sample',...messages],{seconds:600});
    assert.equal(view.source,'Simulator 2');
    assert.equal(view.restarts,1);
    assert.equal(view.fps,50);
    assert.equal(view.p95UpperMs,20);
    assert(view.meetsRate&&view.meetsP95);
    assert(!JSON.stringify(view).includes('private'));
    assert.throws(()=>readFrameWindow(logs.slice(2)));
    assert.throws(()=>readFrameWindow(logs,{seconds:15}));
    assert.throws(()=>readFrameWindow(logs.slice(0,-1)));
    assert.throws(()=>readFrameWindow(logs.concat(logs)));
    assert.throws(()=>readFrameWindow([messages[0],...logs.slice(1)]));
    assert.throws(()=>readFrameWindow(['Frame test start 600','Frame test invalid clock']));
    for(const [name,value] of Object.entries({seconds:5,frames:3,late:34000,elapsedMs:4,p95:1800,p99:1,restarts:0,maxMs:0})){
        const parts=logs.slice(0,-1);
        const row=JSON.parse(logs.at(-1).split('complete ')[1]);
        parts.push('Frame test complete '+JSON.stringify({...row,[name]:value}));
        assert.throws(()=>readFrameWindow(parts),name);
    }
});
test('The console summary and nearest-rank calculation agree for uneven frames and overflows',()=>{
    for(const dt of [31e6,34e6,40e6,331e6]){
        const {many,logs}=record(15);
        const rows=Math.ceil(15e9/dt);
        many(rows,dt);
        const view=readFrameWindow(logs.join('\n'));
        assert.equal(view.p95UpperMs,dt>300e6?null:dt/1e6);
        assert.equal(view.missed,dt>1e9/30?rows:0);
        assert.equal(view.meetsP95,!view.missed);
    }
});

test('The display uses captured end times and repeats warmup after suspension',()=>{
    const log=[],view={setRenderOrder(){}};
    const draw=runInNewContext(source+'\npolyFrameOverlay',{
        vec3:class {},getRealTimeNanos(){throw Error('second clock read')},
        isNull:()=>false
    });
    const overlay=draw(15,null,()=>({
        getTransform:()=>({setLocalPosition(){}}),createComponent:()=>view
    }),line=>log.push(line));
    let t=0;
    const pump=count=>{let completed;for(let i=0;i<count;i++)completed=overlay.update(t+=25e6);return completed};
    pump(60);assert.equal(log.length,0);
    pump(7);assert.equal(log.length,1);
    overlay.pause(true);
    t+=550e9;
    overlay.pause(false);
    pump(60);assert.equal(log.length,2);
    const out=pump(601);
    assert.equal(out.restarts,1);
    assert.equal(out.frames,600);
    assert.equal(out.elapsedMs,15000);
    assert.equal(out.late,0);
    assert.equal(out.p95,750);
    assert.match(view.text,/40.0 fps/);
});

test('An independent raw record must substantiate a displayed result across the same boundary',()=>{
    const {step,logs}=record(15);
    const rows=Array(60).fill(18123456);
    for(let i=0;i<800;i++){
        const dt=i===40?320000000:i%20===0?35000000:25123456;
        rows.push(dt);
        if(step(dt))break;
    }
    const lines=['Frame intervals | begin ns'];
    for(let i=0;i<rows.length;i+=24){
        const batch=rows.slice(i,i+24);
        lines.push('Frame intervals | '+(i+1)+' '+batch.length+' '+batch.map(ns=>ns+':1').join(' '));
    }
    const combined=[logs[0],...lines,logs.at(-1)].map(x=>'[Simulator 3] '+x);
    const result=verifyFrameWindow(combined.values());
    assert(result.verifiedWindow);
    assert.equal(result.frameMs.peak,320);
    assert.equal(result.count,rows.length-60);
    assert.equal(result.elapsedNs,rows.slice(60).reduce((a,b)=>a+b,0));
    for(const mutation of [
        a=>a[5]=a[5].replace('25123456','25123457'),
        a=>a[2]=a[2].replace('Simulator 3','Simulator 4'),
        a=>a[1]=a[1].replace('begin ns','begin ms'),
        a=>a.splice(-2,1),
        a=>a.push(a.at(-1))
    ]){
        const changed=combined.slice();mutation(changed);
        assert.throws(()=>verifyFrameWindow(changed));
    }
});
