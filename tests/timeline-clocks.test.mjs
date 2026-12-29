import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function scene(rows){
    const s=polyScene({v:1,nodes:[],types:{},playables:true,directors:true,curves:true,animation:true,clipPlayables:true},[]);
    const a={$timeline:true,tracks:[]},track={$track:true,kind:'script',parent:a,markers:[],start:0,end:0};
    a.tracks.push(track);
    const clips=track.clips=rows.map(([start,duration,pre='None',post='None',fields={}])=>({
        $type:'Timeline.TimelineClip',asset:{},name:'Beat',start,duration,end:start+duration,pre,post,
        caps:30,timeScale:1,clipIn:0,...fields
    }));
    s.directors.trackFields(track);
    const api=(type,k,t,...args)=>s.directors.call('Timeline.'+type,k,t,args);
    return {s,a,track,clips,api};
}
test('Clip fields written by compiled Timeline methods are shared with the graph and invalidate duration',()=>{
    const {api,a,track,clips:[l,r]}=scene([[1,2],[5,4]]);
    assert.equal(r.m_ParentTrack,track);
    assert.equal(api('TimelineClip','get_clipCaps',l),30);
    r.m_Start=4;
    r.m_Duration=2.75;
    assert.equal(r.end,6.75);
    assert.equal(api('TrackAsset','get_duration',track),5.75);
    assert.equal(track.start,1);
    assert.equal(track.end,6.75);
    assert.ok(Math.abs(a.duration-6.75+1e-12)<1e-14);
    l.m_ClipIn=.5;
    l.m_TimeScale=2;
    assert.equal(api('TimelineClip','ToLocalTime',l,2),2.5);
    a.fixedDuration=true;
    const before=a.duration;
    l.m_Start=10;
    assert.equal(api('TrackAsset','get_end',track),12);
    assert.equal(a.duration,before);
    assert.equal(track.clips[0],l);
    assert.equal(track.clips[1],r);
});
test('Custom fade windows use the opposite active blend as a limit and update on curve replacement',()=>{
    const {api,clips:[c]}=scene([[1,2,'None','None',{easeIn:1.75,blendOut:1}]]);
    assert.equal(c.mixInDuration,1);
    assert.equal(c.mixOutDuration,1);
    c.m_BlendInDuration=1.5;
    c.m_BlendOutDuration=-1;
    c.m_EaseOutDuration=1.25;
    assert.equal(c.mixOutDuration,.5);
    c.m_MixInCurve=[0,.125,1];
    assert.equal(api('TimelineClip','EvaluateMixIn',c,1.75),.125);
    c.m_MixInCurve=[0,1];
    assert.equal(api('TimelineClip','EvaluateMixIn',c,1.75),.5);
});
test('Extrapolation uses sorted time ranges, independently of port order, nested clips and overlap',()=>{
    const {api,track,clips:[last,first,inside,middle]}=scene([
        [10,1,'Hold','Hold'],[1,5,'Loop','None'],[2,2,'Hold','Hold'],[7,2,'Hold','Hold']
    ]);
    assert.equal(first.m_PreExtrapolationTime,1);
    assert.equal(first.m_PostExtrapolationTime,1);
    assert.equal(inside.m_PreExtrapolationTime,0);
    assert.equal(inside.m_PostExtrapolationTime,0);
    assert.equal(middle.m_PreExtrapolationTime,1);
    assert.equal(middle.m_PostExtrapolationTime,1);
    assert.equal(last.m_PreExtrapolationTime,0);
    assert.equal(last.m_PostExtrapolationTime,Infinity);
    assert.equal(api('TimelineClip','ToLocalTime',middle,6),0);
    assert.equal(api('TimelineClip','ToLocalTime',middle,5),-2);
    assert.equal(api('TimelineClip','ToLocalTime',middle,9.5),2);
    assert.equal(api('TimelineClip','ToLocalTime',middle,10),3);
    last.m_Start=8;
    api('TrackAsset','get_duration',track);
    assert.equal(middle.m_PostExtrapolationTime,Infinity);
    last.m_Duration=2;
    api('TrackAsset','get_duration',track);
    assert.equal(middle.m_PostExtrapolationTime,0);
    assert.equal(track.clips[0],last);
});

test('Equal starts and nested clips lose their extension only while covered',()=>{
    const {api,clips:[outer,early,inner],track}=scene([
        [.5,1.5,'Hold','Hold'],[.5,.5,'Hold','Hold'],[.75,.5,'Hold','Hold']
    ]);
    for(const c of [early,inner]){
        assert.equal(c.m_PreExtrapolationTime,0);
        assert.equal(c.m_PostExtrapolationTime,0);
    }
    assert.equal(outer.m_PostExtrapolationTime,Infinity);
    inner.m_Start=2.5;
    api('TrackAsset','get_duration',track);
    assert.equal(outer.m_PostExtrapolationTime,.5);
    assert.equal(early.m_PostExtrapolationTime,0);
    assert.equal(inner.m_PostExtrapolationTime,Infinity);
});
