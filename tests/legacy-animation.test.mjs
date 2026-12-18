import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {character,compareClocks} from '../tools/animation-clocks.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' versus '+b);

test('Animation player clocks agree with Unity on every active state and pose in 47 sequences',()=>{
    const log=JSON.parse(readFileSync(new URL('../Validation/Fixtures/cue-sheet/clocks.json',import.meta.url)));
    const result=compareClocks(log);
    assert.equal(result.frames,654);
    assert(result.maxError<1e-5);
});

test('Clips in a queue have separate clocks and retire without changing the registered clips',()=>{
    const {call,state,tick,s}=character();
    assert.equal(call('Play','A'),1);
    const saved=call('get_Item','B');
    const next=call('PlayQueued','B');
    assert.notEqual(next,saved);
    assert.equal(state(next,'get_clip'),call('GetClip','B'));
    assert.equal(call('GetClipCount'),2);
    assert.equal(call('GetEnumerator').values.length,3);
    state(next,'set_speed',.5);
    state(next,'set_time',.25);
    state('A','set_time',.875);
    near(tick(),1.75);near(tick(),2);near(tick(),2.5);
    assert.equal(state(saved,'get_time'),0);
    assert(!state(saved,'get_enabled'));
    for(let i=0;i<5;i++)tick();
    assert.equal(call('GetEnumerator').values.length,2);
    assert.equal(s.call('TrackedReference','op_Equality',null,[next,null]),1);
    assert.throws(()=>state(next,'get_time'),/Missing/);
    assert.equal(state(saved,'get_speed'),1);
});

test('Animation layers, additive references and mixing transforms resolve separately per property',()=>{
    const {call,set,sample,state,s}=character();
    call('Play','A');set('time',.25);set('weight',.4);
    set('time',.25,'B');set('weight',.2,'B');set('enabled',true,'B');
    const a=sample();
    near(a[0],1);near(a[1],1.5);
    set('layer',1,'B');
    const b=sample();
    near(b[0],(.2*2+.8*.4*.5)/(.2+.8*.4));
    set('blendMode',1,'B');
    near(sample()[0],.9);
    state('B','AddMixingTransform',s.map[2].components.Transform);
    const c=sample();
    near(c[0],.5);near(c[1],1.35);
    state('B','RemoveMixingTransform',s.map[2].components.Transform);
    near(sample()[0],.9);
    call('SyncLayer',0);
    set('layer',0,'B');set('weight',.6,'B');set('time',.2);set('time',.3,'B');
    set('blendMode',0,'B');
    call('Sample');
    const actor=s.map[1].animator;
    s.animation.update(actor,.125);
    near(state('A','get_time'),.44);near(state('B','get_time'),.22);
    s.animation.update(actor,.125);
    near(state('A','get_time'),.64);near(state('B','get_time'),.32);
});

test('A runtime curve is copied, can be replaced and can be removed as a vector',()=>{
    const {call,s}=character();
    const clip=s.call('AnimationClip','.ctor',null,[]);
    const edit=(name,...args)=>s.call('AnimationClip',name,clip,args);
    const curve=s.call('AnimationCurve','Linear',null,[0,0,2,4]);
    edit('set_legacy',true);
    edit('set_frameRate',20);
    edit('SetCurve','','Transform','localPosition.x',curve);
    s.call('AnimationCurve','ClearKeys',curve,[]);
    near(edit('get_length'),2);
    const sample=t=>{edit('SampleAnimation',s.map[1].components.GameObject,t);return s.map[1].p.x};
    near(sample(.75),1.5);
    edit('SetCurve','','Transform','localPosition.x',null);
    near(sample(.75),1.5);
    call('AddClip',clip,'sub',4,15,true);
    const sub=call('GetClip','sub');
    // Unity reports the default one-second clip length for the split.
    // Its trimmed curve still loops to the first selected frame at .6.
    near(sub.length,1);
    edit('SetCurve','','Transform','localPosition',null);
    assert.equal(edit('get_empty'),1);
    s.call('AnimationClip','SampleAnimation',sub,[s.map[1].components.GameObject,.125]);
    near(s.map[1].p.x,.65);
    s.call('AnimationClip','SampleAnimation',sub,[s.map[1].components.GameObject,.75]);
    near(s.map[1].p.x,.4);
});

test('Legacy animation events follow both halves of a ping pong and retain their firing state',()=>{
    const seen=[];
    const events=[0,.25,.75,1].map(time=>({functionName:'Cue',time}));
    const {call,set,tick}=character({events,hooks:{Cue(s,[,e]){
        assert.equal(s.call('AnimationEvent','get_isFiredByLegacy',e,[]),1);
        assert.equal(s.call('AnimationEvent','get_animationState',e,[]),call('get_Item','A'));
        seen.push(e.time);
    }}});
    call('Play','A');set('wrapMode',4);
    tick();tick(2.25);
    assert.deepEqual(seen,[0,.25,.75,1,.75,.25,0,.25]);
});
