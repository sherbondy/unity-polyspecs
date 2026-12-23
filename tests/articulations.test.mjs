import test from 'node:test';
import assert from 'node:assert/strict';
import {available,openDriver} from '../tools/compare-native.mjs';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const native={skip:!available&&'Build the host PhysX module with the Node driver'};
const {v,q}=polyMath();
const near=(value,expected,e=1e-5)=>assert(Math.abs(value-expected)<e,`${value} expected ${expected} ± ${e}`);
const scene={index:0,name:'Lift',path:'Assets/Lift.unity',scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40};
const call=(s,c,key,...args)=>s.call(c.$type,key,c,args);

function lift(dynamic=false,fixed=true){
    // One branch with a slider and hinge and a second with a ball joint.
    // Body indices are depth-first, including the zero-DOF mount.
    const link={gravity:false,mass:2,drag:0,angularDrag:0,jointFriction:0,anchorRotation:[0,0,0,1]};
    const raw=[{...link,immovable:fixed},
        {...link,jointType:1,linearLockX:2,linearLockY:0,linearLockZ:0},
        {...link,jointType:2},{...link,jointType:3},{...link,jointType:0}];
    const nodes=raw.map((r,i)=>({id:i+1,name:['Rail','Cart','Hinge','Ball','Mount'][i],
        parent:[0,1,2,1,4][i],scene:0,p:[[0,2,0],[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]][i],
        shapes:[{size:[.2,.2,.2]}],articulation:dynamic?null:r}));
    const s=polyScene({...scene,v:1,articulations:true,world3D:{simulationMode:2},scenePhysics:true,scenes:[scene],nodes},[],{},openDriver());
    const run=(c,k,...args)=>call(s,c,k,...args);
    const bodies=nodes.map(({id},i)=>{
        const node=s.map[id];
        if(!dynamic)return s.component(node,'ArticulationBody');
        const c=s.call('GameObject','AddComponent',s.component(node,'GameObject'),[],'ArticulationBody');
        run(c,'set_useGravity',false);
        run(c,'set_mass',2);
        run(c,'set_jointFriction',0);
        run(c,'set_anchorRotation',q());
        if(i===0)run(c,'set_immovable',fixed);
        for(const k of ['jointType','linearLockX','linearLockY','linearLockZ'])
            if(raw[i][k]!==undefined)run(c,'set_'+k,raw[i][k]);
        return c;
    });
    const sync=()=>s.call('Physics','SyncTransforms',null,[]);
    const step=(n=1)=>{for(let i=0;i<n;i++)s.call('Physics','Simulate',null,[.02])};
    sync();
    return {s,run,bodies,sync,step};
}
for(const dynamic of [false,true])test((dynamic?'Runtime':'Authored')+' articulations expose links, owned shapes and axis counts in a branching tree',native,()=>{
    const {s,run,bodies}=lift(dynamic);
    try{
        assert.deepEqual(bodies.map(b=>+run(b,'get_isRoot')),[1,0,0,0,0]);
        assert.deepEqual(bodies.map(b=>run(b,'get_index')),[0,1,2,3,4]);
        assert.deepEqual(bodies.map(b=>run(b,'get_dofCount')),[0,1,1,3,0]);
        const indices=[99];
        assert.equal(run(bodies[4],'GetDofStartIndices',indices),5);
        assert.deepEqual([...indices],[0,0,1,2,5]);
        for(const b of bodies){
            const shape=s.component(b.$node,'BoxCollider');
            assert.equal(run(shape,'get_attachedArticulationBody'),b);
            assert(!run(shape,'get_attachedRigidbody'));
        }
    }finally{s.physics.close()}
});

for(const fixed of [true,false])test((fixed?'Fixed':'Moving')+' base reduced coordinates, angular drives and dense Jacobian preserve the same DOF order',native,()=>{
    const {s,run,bodies:[root,cart,hinge,ball]}=lift(false,fixed);
    const base=fixed?0:6,cols=base+5,rows=base+24;
    const values=[...Array(base).fill(0),.125,.25,.375,-.5,.625];
    try{
        const offsets=[];
        assert.equal(run(root,'GetDofStartIndices',offsets),cols);
        assert.deepEqual([...offsets],[0,base,base+1,base+2,base+5]);
        for(const field of ['DriveTargets','DriveTargetVelocities','JointPositions','JointVelocities','JointForces']){
            const target=[501];
            run(hinge,'Set'+field,values);
            assert.equal(run(ball,'Get'+field,target),cols);
            if(fixed&&field.startsWith('Drive'))assert.equal(target.shift(),501);
            assert.equal(target.length,cols);
            target.forEach((x,i)=>near(x,values[i]));
        }
        near(run(cart,'get_xDrive').target,.125);
        near(run(hinge,'get_xDrive').target,.25*180/Math.PI);
        near(run(ball,'get_yDrive').targetVelocity,-.5*180/Math.PI);
        const r=run(ball,'get_jointPosition');
        assert.equal(r.dofCount,3);
        run(r,'set_Item',1,.25);
        near(run(ball,'get_jointPosition')[1],-.5);
        run(ball,'set_jointPosition',r);
        near(run(ball,'get_jointPosition')[1],.25);
        const ref={$ref:true,key:'J',owner:{}};
        assert.equal(run(root,'GetDenseJacobian',ref),rows*cols);
        const j=ref.owner.J;
        assert.equal(j.rows,rows);
        assert.equal(j.columns,cols);
        assert(j.elements.every(Number.isFinite));
        near(run(j,'get_Item',base,base),1);
        run(j,'set_Item',rows-1,cols-1,9);
        near(j.elements.at(-1),9);
        assert.throws(()=>run(j,'get_Item',0,cols));
        assert.throws(()=>run(j,'set_Item',rows,0,1));
        assert.throws(()=>run(r,'get_Item',-1));
        assert.throws(()=>run(r,'set_Item',3,1));
        assert.throws(()=>run(root,'SetJointPositions',values.slice(1)));
        assert.throws(()=>run(cart,'set_jointPosition',r));
    }finally{s.physics.close()}
});

test('A drive update wakes the chain and follows the new target without changing the anchor or other drives',native,()=>{
    const {s,run,bodies:[root,cart,hinge],step}=lift();
    try{
        const initial=run(cart,'get_xDrive');
        initial.stiffness=360;initial.damping=60;initial.forceLimit=180;
        assert.equal(run(cart,'get_xDrive').stiffness,0);
        run(cart,'set_xDrive',initial);
        initial.stiffness=0;
        assert.equal(run(cart,'get_xDrive').stiffness,360);
        run(cart,'SetDriveLimits',0,-1,1);
        run(cart,'set_linearLockX',1);
        step(20);
        run(root,'Sleep');
        step();
        assert(run(hinge,'IsSleeping'));
        run(cart,'SetDriveTarget',0,.6);
        step();
        assert(!run(root,'IsSleeping'));
        assert(run(cart,'get_jointVelocity')[0]>0);
        assert(run(cart,'get_driveForce')[0]>0);
        step(120);
        near(run(cart,'get_jointPosition')[0],.6,.003);
        near(s.world(cart.$node).p.x,1.6,.003);
        near(run(cart,'get_parentAnchorPosition').x,1);
        near(run(hinge,'get_xDrive').target,0);
        run(cart,'SetDriveTarget',0,-1.5);
        step(160);
        near(run(cart,'get_jointPosition')[0],-1,.02);
        run(root,'TeleportRoot',v(1,4,2),q());
        step();
        near(s.world(root.$node).p.y,4);
        near(s.world(hinge.$node).p.z,2);
    }finally{s.physics.close()}
});

test('Detaching and restoring a branch updates link indices, collision ownership and active degree counts',native,()=>{
    const {s,run,bodies:[root,cart,hinge,ball,tip],sync,step}=lift();
    const shape=s.component(cart.$node,'BoxCollider');
    const ids=()=>[cart,hinge,ball,tip].map(c=>run(c,'get_index'));
    const count=()=>run(root,'GetDofStartIndices',[]);
    try{
        step();
        s.call('Behaviour','set_enabled',cart,[false]);
        sync();step();
        assert.equal(run(shape,'get_attachedArticulationBody'),root);
        assert.equal(count(),4);
        assert.equal(ids()[0],-1);
        assert.equal(run(cart,'get_dofCount'),0);
        assert.deepEqual(ids().slice(1).sort(),[1,2,3]);
        s.call('Behaviour','set_enabled',cart,[true]);
        sync();step();
        assert.equal(count(),5);
        assert.equal(run(shape,'get_attachedArticulationBody'),cart);
        assert.deepEqual(ids().sort(),[1,2,3,4]);
        run(s.component(ball.$node,'GameObject'),'SetActive',false);
        sync();step();
        assert.equal(count(),2);
        assert.equal(run(tip,'get_index'),-1);
        run(s.component(ball.$node,'GameObject'),'SetActive',true);
        sync();step();
        assert.equal(count(),5);
        assert.equal(run(tip,'get_dofCount'),0);
    }finally{s.physics.close()}
});
