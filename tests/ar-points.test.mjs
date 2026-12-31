import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene,polyMath} from '../tools/runtime.mjs';
const {v,q}=polyMath(),ar='XR.ARFoundation.',sub='XR.ARSubsystems.';
const cloud=(extra={})=>({positions:[v(0,0,2),v(.05,0,1),v(1,0,3),v(0,0,-1)],ids:[97,123,111,898],
    confidence:[.6,.7,.8,.9],...extra});
const call=(s,x,key,...args)=>s.call(x.$type,key,x,args);
function fixture({pose={},confidence=true,supported=true}={}){
    const raw=[],actions=[],legacy=[],events=[];
    const provider={confidence,available:supported,configure:on=>actions.push(on),scan:()=>raw.shift(),
        close:()=>actions.push('close')};
    let tracking=true;
    const s=polyScene({v:1,types:{},collections:true,buffers:true,guids:true,int64:true,
        ar:{points:true,planes:true,records:true},valueContracts:true,
        nodes:[{id:1,name:'Origin',ar:[{type:ar+'ARPointCloudManager'},{type:ar+'ARRaycastManager'}],...pose}]},
        [],{environment:{points:provider,tracking:()=>({state:tracking?7:6,reason:0})}});
    const run=(x,method,...args)=>call(s,x,method,...args);
    const get=(x,field)=>run(x,'get_'+field);
    const m=s.component(s.map[1],ar+'ARPointCloudManager');
    const ray=s.component(s.map[1],ar+'ARRaycastManager');
    run(m,'add_pointCloudsChanged',{$nativeDelegate:e=>legacy.push(e)});
    s.call('Events.UnityEvent`1','AddListener',get(m,'trackablesChanged'),[
        {$nativeDelegate:e=>events.push(e)}]);
    const api=get(m,'subsystem');
    const step=data=>{raw.push(data);s.tick(.02)};
    return {s,actions,provider,m,ray,api,legacy,events,run,get,step,
        track:on=>{tracking=on;s.tick(.02)},first:()=>m.rows.values().next().value};
}

test('feature observations supply stable IDs and manager-owned slices with update lifetimes',()=>{
    const {s,m,ray,api,get,run,first,step,legacy,events,actions}=fixture();
    const d=get(m,'descriptor');
    assert.equal(get(d,'supportsFeaturePoints'),true);
    assert.equal(get(d,'supportsConfidence'),true);
    assert.equal(get(d,'supportsUniqueIds'),true);
    assert.equal(get(get(ray,'descriptor'),'supportedTrackableTypes'),16);
    step(cloud());
    const c=first(),id=get(c,'trackableId');
    assert.ok(c&&id.subId1);
    assert.equal(get(c,'trackingState'),2);
    assert.equal(legacy[0].$type,ar+'ARPointCloudChangedEventArgs');
    assert.equal(legacy[0].added[0],c);
    assert.equal(events[0].added.source[0],c);
    const a=get(c,'positions'),b=get(c,'identifiers'),f=get(c,'confidenceValues');
    assert.equal(a.$type,'Unity.Collections.NativeSlice`1');
    assert.equal(s.buffers.count(a),4);
    assert.equal(s.buffers.get(a,1).x,Math.fround(.05));
    assert.equal(s.buffers.get(b,1),123);
    assert.equal(s.buffers.get(f,3),Math.fround(.9));
    const data=run(api,'GetPointCloudData',id,4);
    const snap=data.m_Positions;
    s.buffers.put(snap,0,v(12,13,14));
    assert.equal(s.buffers.get(a,0).x,0);
    const changes=run(api,'GetChanges',4);
    assert.equal(s.buffers.count(changes.added),1);
    assert.equal(changes.added.block.stride,72);
    assert.equal(s.buffers.get(changes.added,0).$type,sub+'XRPointCloud');
    s.ar.records.dispose(changes);
    const notices=[];
    run(c,'add_updated',{$nativeDelegate:e=>notices.push(e.$type)});
    step(cloud({ids:[123,97,898,111]}));
    assert.equal(get(c,'trackableId').subId1,id.subId1);
    assert.equal(legacy[1].updated[0],c);
    assert.deepEqual(notices,[ar+'ARPointCloudUpdatedEventArgs']);
    assert.throws(()=>s.buffers.get(a,0));
    assert.throws(()=>s.buffers.get(b,1));
    assert.throws(()=>s.buffers.get(f,2));
    assert.equal(s.buffers.get(snap,0).x,12);
    for(const a of Object.values(data))if(a?.block)s.buffers.dispose(a);
    const next=run(api,'GetChanges',4);
    assert.equal(s.buffers.count(next.updated),1);
    s.ar.records.dispose(next);
    const last=get(c,'identifiers');
    step(null);
    assert.throws(()=>s.buffers.get(last,0));
    assert.equal(legacy[2].removed[0],c);
    assert.equal(m.rows.size,0);
    const gone=run(api,'GetChanges',4);
    assert.equal(s.buffers.get(gone.removed,0).subId1,id.subId1);
    s.ar.records.dispose(gone);
    const empty=run(api,'GetPointCloudData',id,4);
    assert.ok(!empty.m_Positions?.block);
    s.ar.close();
    assert.deepEqual(actions,[true,false,'close']);
});

test('missing, ambiguous and truncated channels stay absent even when positions are readable',()=>{
    const {s,step,first,get,api,run}=fixture();
    step({positions:[]});
    assert.equal(first(),undefined);
    step(cloud({ids:[1,1,2,3],confidence:[0,1]}));
    assert.equal(get(first(),'identifiers'),null);
    assert.equal(get(first(),'confidenceValues'),null);
    assert.equal(s.buffers.count(get(first(),'positions')),4);
    step(cloud({ids:[1,2,3,2**54],confidence:[1,0,NaN,0]}));
    assert.equal(get(first(),'identifiers'),null);
    assert.equal(get(first(),'confidenceValues'),null);
    assert.throws(()=>run(api,'GetPointCloudData',get(first(),'trackableId'),0));
    step(cloud({positions:[v(1,NaN,1)]}));
    assert.equal(get(first(),'trackingState'),1);
    step(cloud({ids:[2**33+2,2**34+3,4,0]}));
    assert.equal(get(first(),'trackingState'),2);
    assert.equal(s.buffers.get(get(first(),'identifiers'),0),2**33+2);
    step(cloud({positions:[],ids:[],confidence:[]}));
    assert.equal(s.buffers.count(get(first(),'positions')),0);
    const other=fixture({confidence:false});
    other.step(cloud());
    assert.equal(other.get(other.first(),'confidenceValues'),null);
    assert.equal(other.get(other.get(other.m,'descriptor'),'supportsConfidence'),false);
});

test('point raycasts use the session cone, preserve feature poses and merge into sorted world hits',()=>{
    const {s,step,first,get,run,m,ray}=fixture({pose:{p:[1,2,3],s:[2,2,2]}});
    step(cloud({positions:[v(1,2,7),v(1.08,2,5),v(1.1,2,5),v(1,2,1)]}));
    const direct={origin:v(),direction:v(0,0,1)};
    const service=run(m,'Raycast',direct,16,4);
    assert.equal(s.buffers.count(service),2);
    const [far,near]=[s.buffers.get(service,0),s.buffers.get(service,1)];
    assert.equal(far.hitType,16);
    assert.equal(far.distance,2);
    assert.ok(Math.abs(near.pose.position.x-.04)<1e-6);
    s.buffers.dispose(service);
    const beam={origin:v(1,2,3),direction:v(0,0,1)},hits=['stale'];
    assert.equal(run(ray,'Raycast',beam,hits,15),0);
    assert.equal(hits.length,0);
    assert.equal(run(ray,'Raycast',beam,hits,-1),1);
    assert.equal(hits.length,2);
    assert.equal(get(hits[0],'trackable'),null);
    assert.deepEqual(get(hits[0],'trackableId'),get(first(),'trackableId'));
    assert.equal(get(hits[0],'hitType'),16);
    assert.ok(Math.abs(get(hits[0],'pose').position.x-1.08)<1e-6);
    assert.ok(Math.abs(get(hits[0],'distance')-Math.hypot(.08,2))<1e-5);
    assert.equal(get(hits[1],'distance'),4);
    const a=run(get(ray,'subsystem'),'Raycast',direct,16,4,1.3);
    assert.equal(s.buffers.count(a),1);
    s.buffers.dispose(a);
    step(null);
    assert.equal(run(ray,'Raycast',beam,hits,16),0);
});

test('pausing or stopping point tracking suspends the provider without synthesizing hits',()=>{
    const {s,step,first,get,run,provider,track,actions,api,m,ray}=fixture();
    step(cloud());
    const firstId=get(first(),'trackableId');
    track(false);
    assert.equal(get(first(),'trackingState'),1);
    const hits=[];
    assert.equal(run(ray,'Raycast',{origin:v(),direction:v(0,0,1)},hits,16),0);
    track(true);step(cloud());
    assert.equal(get(first(),'trackableId').subId1,firstId.subId1);
    s.pause(true);s.pause(false);step(cloud());
    s.call('ISubsystem','Stop',api,[]);
    s.tick(.02);
    assert.equal(s.call('ISubsystem','get_running',api,[]),0);
    assert.throws(()=>run(api,'GetPointCloudData',firstId,4));
    assert.equal(run(ray,'Raycast',{origin:v(),direction:v(0,0,1)},hits,16),0);
    s.call('ISubsystem','Start',api,[]);step(cloud());
    provider.available=false;
    s.tick(.02);
    assert.deepEqual(actions,[true,false,true,false,true,false]);
    assert.equal(get(first(),'trackingState'),1);
    assert.equal(m.rows.size,1);
});

test('a Lens point provider restores prior tracking settings and skips experimental channels by default',()=>{
    const path=new URL('../Playground/Packages/com.polyspecs.bridge/Runtime~/lensPoints.js',import.meta.url);
    const source=readFileSync(path,'utf8');
    assert.ok(!source.includes('.confidences'));
    const open=new Function(source+';return polyLensPoints;')();
    let reset,calls=0,read=0;
    const options={pointCloudEnabled:false};
    const device={worldOptions:options,worldTrackingCapabilities:{trackedWorldPointsSupported:true},
        getPointCloud(){calls++;return {positions:[v(1,2,3)],ids:[17],get confidences(){read++;return [.7]}}}};
    const script={createEvent:k=>({bind:fn=>{reset=fn}}),removeEvent:()=>{reset=null}};
    const args=[{points:items=>items},script,device,assert.fail];
    const api=open(...args);
    assert.equal(api.scan(),undefined);
    assert.equal(calls,0);
    assert.equal(api.configure(true),true);
    assert.equal(options.pointCloudEnabled,true);
    assert.deepEqual(api.scan().ids,[17]);
    reset();
    assert.equal(api.scan(),null);
    assert.equal(read,0);
    api.close();
    assert.equal(options.pointCloudEnabled,false);
    assert.equal(reset,null);
    options.pointCloudEnabled=true;
    const privateApi=open(...args,p=>p.confidences);
    privateApi.configure(true);
    assert.deepEqual(privateApi.scan().confidence,[.7]);
    privateApi.close();
    assert.equal(read,1);
    assert.equal(options.pointCloudEnabled,true);
});

test('the cone half-angle is 2.5 degrees and point data ignores the visual prefab scale',()=>{
    const {s,step,first,run,m,ray}=fixture({pose:{p:[3,2,1],s:[2,2,2]}});
    const p=a=>v(3+4*Math.tan(a*Math.PI/180),2,5);
    step({positions:[p(2.49),p(2.51),p(-2.51),p(-2.49),p(4.99),v(3,2,1)]});
    const tr=s.component(first().$node,'Transform');
    run(tr,'set_localScale',v(3,5,.2));
    const a=run(m,'Raycast',{origin:v(),direction:v(0,0,1)},16,4);
    assert.equal(s.buffers.count(a),2);
    const firstHit=s.buffers.get(a,0);
    assert.equal(firstHit.pose.position.z,2);
    assert.ok(Math.abs(firstHit.distance-2/Math.cos(2.49*Math.PI/180))<1e-6);
    s.buffers.dispose(a);
    const hits=[];
    assert.equal(run(ray,'Raycast',{origin:v(3,2,1),direction:v(0,0,1)},hits,16),1);
    assert.equal(hits.length,2);
    assert.ok(hits.every(h=>Math.abs(h.distance-4/Math.cos(2.49*Math.PI/180))<1e-6));
});
