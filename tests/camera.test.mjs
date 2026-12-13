import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyScene} from '../tools/runtime.mjs';
const M=polyMath();

test('Position Composer follows Cinemachine through variable damping and a confined viewport',()=>{
    const trace=JSON.parse(readFileSync('Validation/Fixtures/camera/reference.json'));
    const {state:s,tick}=play('../Validation/Fixtures/camera');
    assert.equal(trace.length,180);
    const n=s.map[s.doc.camera],follow=s.find('Tracking target');
    for(const row of trace){
        follow.p=M.vec(row.target);tick();
        assert(M.len(M.sub(s.world(n).p,M.vec(row.position)))<.00001);
        assert.equal(n.projection.size,row.size);
    }
    const rig=s.find('Follow camera').cameraRig.virtual;
    assert.equal(s.component(rig.$node,'Unity.Cinemachine.CinemachineVirtualCameraBase'),rig);
    const replacement=s.makeNode({name:'New target',p:[1,1,0]});
    s.call(rig.$type,'set_Follow',rig,[s.component(replacement,'Transform')]);tick();
    assert.deepEqual(Array.from(M.ar(s.world(n).p)),[1,1,-10]);
    replacement.p.x+=2;
    s.call(rig.$type,'OnTargetObjectWarped',rig,[rig.Follow,M.v(2,0,0)]);tick();
    assert.equal(s.world(n).p.x,3);
    s.dispose(replacement);tick();
    assert.equal(s.call(rig.$type,'get_Follow',rig,[]),null);
});

test('Script execution order applies to components across hierarchy and load batches',()=>{
    const log=[],types={},scripts=[],program=[];
    const names=['Awake','OnEnable','Start','FixedUpdate','Update','LateUpdate'];
    for(const [type,order] of [['Late',300],['Early',-300],['Default',0]]){
        types[type]={};scripts.push({type,order,enabled:true,fields:{}});
        for(const event of names)types[type][event]=program.push(()=>log.push(event+type))-1;
    }
    const s=polyScene({v:1,types,nodes:[{id:1,scripts:[scripts[0],scripts[1]]},{id:2,scripts:[scripts[2]]}]},program);
    s.tick(1/60);
    for(const event of names)assert.deepEqual(log.filter(v=>v.startsWith(event)),['Early','Default','Late'].map(t=>event+t));
    s.dispose(s.map[1]);log.length=0;s.tick(1/60);
    assert.deepEqual(log,['FixedUpdateDefault','UpdateDefault','LateUpdateDefault']);
});
