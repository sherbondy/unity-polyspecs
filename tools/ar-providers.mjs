// Replay the exported programs with synthetic provider samples. This is a
// separate integration check. It cannot certify hardware support or replace
// the independent macOS and Lens Studio recordings.
import {readFileSync as read} from 'node:fs';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fromProject,polyMath} from './runtime.mjs';

const {v}=polyMath();
const digest=data=>createHash('sha256').update(data).digest('hex');
const root=resolve(process.argv[2]||'.work/Unity67/AtomTrials','Builds');
function start(name,device){
    const folder=read(join(root,'latest-'+name+'.txt'),'utf8').trim();
    assert.equal(folder,resolve(folder));
    assert.equal(resolve(folder,'..'),root);
    assert.ok(new RegExp('^'+name+'-[0-9a-f]{32}$','i').test(folder.slice(root.length+1)));
    const report=JSON.parse(read(join(folder,'report.json')));
    assert.equal(report.packageId,'dev.polyspecs.tests.'+name);
    assert.ok(report.accepted&&report.signatureVerified);
    const spk=read(join(folder,'PolySpecs.spk'));
    assert.equal(spk.length,report.packageBytes);
    assert.equal(digest(spk),report.sha256);
    // Execute the local export from the same directory, without modifying its
    // serialized objects or code. Record the source digests independently.
    const project=join(folder,'Project');
    const script=digest(read(join(project,'Assets/Bridge.js')));
    const {state:s,tick,logs}=fromProject(project,{environment:{tracking:()=>({state:7,reason:0}),...device}});
    const trial=s.find('Client').scripts.find(x=>x.sections);
    const live=type=>s.nodes.filter(k=>!k.prefab&&!k.dead&&k.components[type]&&k!==trial.template.$node&&k!==trial.markers?.$node);
    return {s,trial,tick:()=>tick(1,1/30),live,finish(){
        assert.ok(trial.complete);
        assert.ok(!trial.failure,trial.failure);
        assert.ok(logs.every(x=>!/error|exception|requires a live|no active/i.test(x)),logs.join('\n'));
        return {package:report.sha256,script,checks:trial.checks};
    }};
}
function points(particles){
    let sample=0;
    const commands=[];
    const provider={available:true,configure(on){commands.push(on);return true},scan(){
        const k=sample++;
        if(k===8)return null;
        if(k===0||k===4)return {positions:[v(0,0,2),v(.05+k*.05,0,1),v(1,0,3),v(0,0,-1)],ids:[97,123,111,898]};
    }};
    const {s,trial,tick,live,finish}=start('chert',{points:provider});
    const template=x=>s.call(trial.manager.$type,'set_pointCloudPrefab',trial.manager,[x.$node.components.GameObject]);
    const cloud='XR.ARFoundation.ARPointCloud';
    let original=null;
    for(let frame=0;frame<13;frame++){
        tick();
        if(particles&&frame===0)template(trial.markers);
        if(particles&&frame===10)template(trial.template);
        if(frame===2||frame===6){
            const list=live(cloud);
            assert.equal(list.length,1);
            const n=list[0];
            assert.ok(n.active);
            if(original)assert.equal(n,original);
            original=n;
            const x=frame===2?Math.fround(.05):.25;
            if(particles){
                assert.ok(n.components[cloud+'ParticleVisualizer']);
                assert.equal(n.fx.items.length,4);
                assert.equal(n.fx.items[1].p.x,x);
            }else{
                assert.ok(n.components[cloud+'MeshVisualizer']);
                const mesh=s.call('MeshFilter','get_sharedMesh',n.components.MeshFilter,[]);
                assert.equal(mesh.vertexCount,4);
                assert.equal(mesh.parts[0].mode,5);
                assert.deepEqual([...mesh.parts[0].indices],[0,1,2,3]);
                assert.equal(mesh.vertices[1].x,x);
            }
        }
        if(frame===11)assert.equal(live(cloud).length,0);
    }
    assert.deepEqual(commands,[true,false]);
    return {...finish(),mode:particles?'particles':'points'};
}


function meshes(){
    let sample=0;
    const commands=[];
    const provider={available:true,configure(on){commands.push(on);return true},scan(){
        const k=sample++;
        if(k===12)return null;
        if(k===0||k===6)return {
            positions:new Float32Array([0,0,0,100,0,0,0,100+k,0]),
            normals:new Float32Array([0,0,1,0,0,1,0,0,1]),
            indices:new Uint16Array([0,1,2]),
            basis:{origin:v(1,2,3),x:v(.01),y:v(0,.01),z:v(0,0,-.01)}
        };
    }};
    const {s,tick,live,finish}=start('tuff',{meshes:provider});
    const meshOf=(n,type)=>s.call(type,'get_sharedMesh',s.component(n,type),[]);
    let original=null;
    for(let frame=0;frame<19;frame++){
        tick();
        if(frame===4||frame===10){
            const list=live('MeshFilter');
            assert.equal(list.length,1);
            const n=list[0];
            assert.ok(n.active);
            if(original)assert.equal(n,original);
            original=n;
            const m=meshOf(n,'MeshFilter');
            assert.equal(m.vertexCount,3);
            assert.equal(meshOf(n,'MeshCollider'),m);
            assert.deepEqual([...m.parts[0].indices],[0,2,1]);
            assert.ok(Math.abs(m.vertices[2].y-(frame===4?3:3.06))<1e-6);
            assert.equal(m.normals[1].z,-1);
        }
        if(frame===16)assert.equal(live('MeshFilter').length,0);
    }
    assert.deepEqual(commands,[true,false]);
    return {...finish(),mode:'mesh'};
}
console.log(JSON.stringify({source:'Emulated provider frames, local exported code',runs:[points(false),points(true),meshes()]},null,2));
