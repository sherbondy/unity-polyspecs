import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyMath,loadExample} from '../tools/runtime.mjs';

const M=polyMath(),{v,v2,sub,len,rotate}=M;
const fixture='../Validation/Fixtures/motion';
function create(){
    const app=play(fixture),s=app.state;
    app.tick(2);
    const probe=app.script('MotionProbe'),n=probe.$node;
    return {app,s,n,probe,eye:()=>s.world(s.map[s.doc.camera]),
        find:role=>[...s.locomotion.providers].find(c=>c.role===role)};
}

test('Same trace as the Simulator validates native C# override hooks, climb, snap pivot and jump at six rates',()=>{
    const code=readFileSync('Validation/Interop/MotionTrace.js','utf8');
    for(const rate of [15,24,30,60,90,120]){
        const app=play(fixture),s=app.state,lines=[];
        const before=runInNewContext(code+'\n;polyExtension.beforeTick',{polyMath,print:value=>lines.push(value)});
        for(let i=0;i<320&&!lines.length;i++){
            before(s,frame=>s.spatial.update(frame));
            app.tick(1,1/rate);
        }
        assert.equal(lines.length,1,String(rate));
        assert.match(lines[0],/Grab override, climb, move, snap and jump PASS/);
        assert.equal(app.script('TravelLock').grabs,1);
    }
});
test('Travel hits a rail, movement state releases once, and continuous turn leaves eye position fixed',()=>{
    const {app,probe,n,eye,find}=create();
    probe.step.leftHandMoveInput.manualValue=v2(0,1);
    app.tick(100);
    assert.equal(probe.starts,1);assert.equal(probe.ends,0);
    assert.ok(n.p.z>1.7&&n.p.z<1.9,String(n.p.z));
    probe.step.leftHandMoveInput.manualValue=v2();
    app.tick(3);
    assert.equal(probe.ends,1);
    const start=eye().p;
    find('turn').rightHandTurnInput.manualValue=v2(-1,0);
    app.tick(45);
    assert.ok(len(sub(start,eye().p))<.0001);
    assert.ok(Math.abs(rotate(eye().q,v(0,0,1)).x+Math.SQRT1_2)<.0001);
});

test('Pulling one hand translates once, two hands take over scaling without movement feedback',()=>{
    const {app,n,s,find}=create(),pair=find('pair');
    const left=pair.leftGrabMoveProvider,right=pair.rightGrabMoveProvider;
    left.grabMoveInput.manualPerformed=true;
    app.tick(2);
    s.find('Left').p=v(-.4,1.3,.35);app.tick(5);
    assert.ok(Math.abs(n.p.x-.2)<1e-6);
    right.grabMoveInput.manualPerformed=true;app.tick();
    s.find('Right').p=v(.8,1.3,.35);app.tick(2);
    assert.ok(Math.abs(n.s.x-.5)<1e-6);
    const pose=M.copy(n.p);
    app.tick(30);
    assert.ok(len(sub(pose,n.p))<1e-6);
    left.grabMoveInput.manualPerformed=right.grabMoveInput.manualPerformed=false;
    app.tick(4);
    assert.equal(find('gravity').blocked,false);
    assert.equal(pair.locomotionState,0);
});

test('climb assist owns a teleport volume only during the climb and cancels safely on loss for every trigger',()=>{
    for(const trigger of [0,1,2,3])for(const end of ['release','lost','disable']){
        const {s,app}=create();
        const p=s.find('Climb assist').pointer,zone=s.find('Climb volume').target;
        zone.teleportTrigger=trigger;zone.delay=5;zone.poll=.27;
        s.call('Behaviour','set_enabled',p,[true]);
        const ray=held=>{s.spatial.update({slot:2,x:.5,y:.5,held,ray:[-.4,1.36,-.35,0,0,1]});app.tick()};
        ray(false);assert(!p.hovered);ray(true);ray(true);
        assert.equal(p.hovered,zone);assert.equal(zone.delay,0);
        assert.equal(zone.destinationAnchor.$node.name,'Climb landing');
        if(end==='lost'){s.spatial.update({slot:2,cancel:true});app.tick()}
        else{
            if(end==='disable')s.call('Behaviour','set_enabled',p,[false]);
            ray(false);
        }
        assert(!p.hovered);assert.equal(zone.poll,.27);assert.equal(zone.delay,5);
        assert.equal(!!zone.teleportationProvider.request,end==='release',trigger+' '+end);
        app.tick(8);
        const dst=v(1,0,1);
        assert.equal(len(sub(s.locomotion.ground(),dst))<1e-6,end==='release');
    }
});

test('Destination filters are read at runtime with one dwell per change and an independent poll clock',()=>{
    const {doc,program}=loadExample(fixture);
    const xr='XR.Interaction.Toolkit.Locomotion.Teleportation.';
    const volume=xr+'TeleportationMultiAnchorVolume';
    const spec=doc.nodes.find(n=>n.name==='Climb volume').interactable.teleport;
    const put=fn=>program.push(fn)-1;
    const calls=[];
    const slot=put((_,[rule,zone])=>{
        calls.push(rule.$type);
        assert.equal(zone.anchorTransforms.length,2);
        return rule.choice;
    });
    (doc.types.$services??={})[xr+'ITeleportationVolumeAnchorFilter']={Policy:{GetDestinationAnchorIndex:slot}};
    const fields={};
    for(const key of ['enableDestinationEvaluationDelay','destinationEvaluationDelayTime','pollForDestinationChange',
        'destinationPollFrequency','destinationEvaluationFilter'])fields[key]=put((_,[settings])=>settings[key]);
    spec.profile={read:put((_,[asset])=>asset.values),fields,value:{values:{
        enableDestinationEvaluationDelay:true,destinationEvaluationDelayTime:.06,
        pollForDestinationChange:true,destinationPollFrequency:.25}}};
    spec.defaultFilter={$type:'Policy',choice:0};
    spec.anchorTransforms.push({$id:6,kind:'Transform'});
    const s=play(fixture,new Map(),{},{doc,program}).state;
    const zone=s.find('Climb volume').target,events=[];
    const call=(k,...args)=>s.call(volume,k,zone,args);
    const settings=call('get_destinationEvaluationSettings').values;
    call('add_destinationAnchorChanged',{$nativeDelegate:z=>events.push(z.destinationAnchor?.$node.id||0)});
    const time=t=>{s.time.time=t;s.locomotion.tick()};
    zone.hovers.push({});
    time(0);time(.03);
    assert.equal(zone.destinationEvaluationProgress,.5);
    assert.deepEqual(events,[0]);
    time(.061);assert.deepEqual(events,[0,15]);
    assert.equal(zone.destinationAnchor.$node.id,15);
    const swap={$type:'Policy',choice:1};
    settings.destinationEvaluationFilter=swap;
    assert.ok(call('get_destinationEvaluationFilter')===swap);
    time(.17);assert.equal(calls.length,1);
    time(.32);assert.deepEqual(events,[0,15,0]);
    assert.equal(zone.destinationEvaluationProgress,0);
    time(.39);assert.deepEqual(events,[0,15,0,6]);
    swap.choice=-1;settings.enableDestinationEvaluationDelay=false;
    time(.65);assert.equal(zone.destinationAnchor,null);assert.equal(zone.destinationEvaluationProgress,1);
    settings.pollForDestinationChange=false;
    swap.choice=0;time(1);assert.equal(zone.destinationAnchor,null);
    zone.hovers.length=0;time(2);assert.equal(zone.destinationEvaluationProgress,0);
    call('set_destinationEvaluationSettings',{values:{...settings,destinationEvaluationFilter:swap}});
    zone.hovers.push({});time(3);
    assert.deepEqual(events,[0,15,0,6,0,0,0,15]);
    assert.equal(calls.length,5);
});
