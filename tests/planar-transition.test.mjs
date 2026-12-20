import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneFactory as polyScene,polyMath} from '../tools/runtime.mjs';
import {existsSync} from 'node:fs';
import {driverPath,nativePlanar} from '../tools/planar-host.mjs';

const {v}=polyMath();
const box={d2:true,kind:'BoxCollider2D',size:[1,1,1],enabled:true,friction:.2};
const body={d2:true,mass:1,bodyType:0,simulated:true};
const rotation=angle=>[0,0,Math.sin(angle/2),Math.cos(angle/2)];
function levels(native){
    const catalog=[{name:'A',index:0,dt:.02},{name:'B',index:1,dt:.02}];
    const nodes=[];
    for(const scene of [0,1]){
        const delta=scene*20;
        nodes.push({id:1+delta,name:'floor',p:[delta,-.5,0],scene,shapes:[{...box,size:[10,1,1]}]});
        for(let i=0;i<7;i++)nodes.push({
            id:2+delta+i,scene,name:'crate'+i,body:{...body,solverOrder:7-i},
            p:[delta+i%2*.03,.5+i*1.002,0],q:rotation((i%3-1)*.03),
            shapes:[{...box,loadOrder:1+(i*3)%7}]
        });
    }
    const options={v:1,scenePhysics:true,world2D:{nativeStep:native,playerOrder:true},nodes,scenes:catalog,...catalog[0]};
    const s=polyScene(options,[],native?nativePlanar():{});
    const load=(id,add=false)=>{
        s.call('SceneManagement.SceneManager','LoadScene',null,[id,+add]);
        s.tick(0);
    };
    function simulate(steps){
        const trace=[];
        for(let i=0;i<steps;i++){
            s.physics.step(.02);
            if(i%10===0)for(const n of s.physical)if(n.body?.d2){
                const pose=s.world(n);
                trace.push(pose.p.x,pose.p.y,pose.q.z,pose.q.w);
            }
        }
        assert(trace.length&&trace.every(Number.isFinite));
        return trace;
    }
    return {s,load,simulate};
}
for(const native of [false,true]){
    const label=native?'native':'script';
    const config={skip:native&&!existsSync(driverPath)&&'Build the host planar driver'};
    test(label+' restarts a stack from the same contacts on repeated scene loads',config,()=>{
        const {s,load,simulate}=levels(native),steps=s.physics.planar.steps;
        const baseline=simulate(100);
        for(const count of [73,1,28]){
            load(1);simulate(count);
            load(0);assert.deepEqual(simulate(100),baseline);
        }
        assert.equal(s.physics.planar.steps,steps);
        assert.equal(steps[label],502);
        assert.equal(steps[native?'script':'native'],0);
        assert.equal(s.exceptionCount,0);
    });
    test(label+' preserves a live world on additive load and for a persistent body',config,()=>{
        const {s,load,simulate}=levels(native);
        simulate(22);
        const solver=s.physics.planar,actor=s.map[2];
        load(1,true);
        assert.equal(s.physics.planar,solver);
        assert.equal(s.scenes.loaded.length,2);
        simulate(17);
        s.scenes.keep(actor);
        const before=s.world(actor).p;
        load(1);
        assert.equal(s.physics.planar,solver);
        assert.equal(s.scenes.of(actor).name,'DontDestroyOnLoad');
        assert.deepEqual(s.world(actor).p,before);
        simulate(50);
        assert(s.world(actor).p.y<before.y);
        assert.equal(s.exceptionCount,0);
    });
}
test('planar turns preserve baked composite paths while an actual shear or child edit recooks them',()=>{
    const path=[0,0,.75,0,.75,.75,0,.75];
    const s=polyScene({v:1,composites:true,nodes:[
        {id:1,s:[.75,.75,1]},
        {id:2,parent:1,shapes:[{...box,kind:'CompositeCollider2D',bodyPaths:true,
            paths:[path],pieces:[path],offsetDistance:0,vertexDistance:.0005}]},
        {id:3,parent:2,p:[.5,.5,0],shapes:[{...box,merged:true,compositeOperation:1,compositeId:2,compositeOrder:0}]}
    ]},[]);
    const root=s.map[2],shape=root.shapes[0],paths=shape.paths,cells=shape.pieces;
    const turn=a=>{s.turn(root,polyMath().q(...rotation(a)));s.composites.tick()};
    for(const a of [0,.2,.333,-.6,2,3.1,1.2])turn(a);
    assert.equal(shape.paths,paths);
    assert.equal(shape.pieces,cells);
    s.map[1].s=v(.4,.75,1);
    s.composites.tick();
    assert.notEqual(shape.paths,paths);
    assert(shape.paths.length>0);
    const prior=shape.paths;
    turn(-.5);
    assert.notDeepEqual(shape.paths,prior);
    const tilted=shape.paths;
    s.move(root,v(1.5,-.8,0));s.composites.tick();
    assert.equal(shape.paths,tilted);
    s.map[3].p.x=1;s.composites.tick();
    assert.notDeepEqual(shape.paths,tilted);
});
