import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene,polyMath} from '../tools/runtime.mjs';
import {verifyStepper} from '../tools/stepper-evidence.mjs';
import {available,openDriver} from '../tools/compare-native.mjs';

const M=polyMath(),{v,euler,angles}=M;
const near=(a,b,label)=>assert(Math.abs(a-b)<.0002,label+' '+a+' vs '+b);
function measure(two,native){
    const {samples}=JSON.parse(readFileSync('Validation/'+(two?'planar':'rigid')+'-sync.json'));
    assert.equal(samples.length,80);
    const physics=two?'Physics2D':'Physics',type=two?'Rigidbody2D':'Rigidbody';
    for(let i=0;i<16;i++){
        const world={simulationMode:2,autoSyncTransforms:i>=8};
        const S=polyScene({v:1,joints3D:!two,world3D:two?null:world,world2D:two?world:null,nodes:[{id:1,
            body:{mass:1,d2:two,kinematic:true,bodyType:1,gravity:0},
            shapes:[{size:[1,1,1],center:[0,0,0],enabled:true,d2:two}]}]},[],{},native);
        const n=S.map[1],b=S.component(n,type),p=(name,...args)=>S.call(physics,name,null,args);
        const call=(name,...args)=>S.call(type,name,b,args);
        const turn=deg=>two?euler(0,0,deg):euler(0,deg,0);
        const angle=q=>two?angles(q).z:angles(q).y;
        const pose=()=>{S.move(n,v(1));S.turn(n,turn(30))};
        function check(phase){
            const sample=samples[i*5+phase],label=physics+' case '+i+' phase '+phase;
            assert.equal(sample.phase,phase);assert.equal(sample.scenario,i);
            const shown=S.world(n);
            near(shown.p.x,sample.x,label+' Transform.x');
            near(angle(shown.q),sample.angle,label+' Transform.angle');
            near(call('get_position').x,sample.physicsX,label+' Rigidbody.x');
            const r=call('get_rotation');
            near(two?r:angle(r),sample.physicsAngle,label+' Rigidbody.angle');
            near(S.physics.shape(n,n.shapes[0]).center.x,sample.physicsX,label+' shape.x');
        }
        try{
            const mode=i%8;
            p('SyncTransforms');p('Simulate',.02);
            if([1,2,5,7].includes(mode))pose();
            if(mode===3)call('set_position',v(1));
            if(mode===4)call('set_rotation',two?30:turn(30));
            if(mode===2)p('SyncTransforms');
            if(mode===7)S.call('GameObject','AddComponent',S.component(n,'GameObject'),[],two?'FixedJoint2D':'FixedJoint');
            check(0);
            if(mode!==5)call('MovePosition',v(4));
            call('MoveRotation',two?80:turn(80));
            if(mode===6)pose();
            check(1);
            p('SyncTransforms');check(2);
            p('Simulate',.02);check(3);
            p('Simulate',.02);check(4);
        }finally{S.physics.world3D?.close()}
    }
}
test('PhysX kinematic body and Transform publications match 80 Unity samples',
    {skip:!available&&'Build the native replay driver'},()=>measure(false,openDriver()));
test('Box2D body and Transform publications match 80 Unity samples',()=>measure(true,null));

test('20 motion cases on both planar body types reproduce the Unity reference in the Simulator',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/stepper.json'));
    assert(verifyStepper(proof)<=.0001);
    const data=Buffer.from(proof.comparison.simulator,'base64');
    data.writeFloatLE(2,4*17*24);
    proof.comparison.simulator=data.toString('base64');
    assert.throws(()=>verifyStepper(proof));
});
test('2D direct writes cancel the matching target and retain the velocity after movement',()=>{
    for(const kinematic of [true,false])for(const transform of [false,true])for(const changePosition of [false,true]){
        const S=polyScene({v:1,world2D:{simulationMode:2},nodes:[{id:1,
            body:{mass:1,d2:true,kinematic,bodyType:+kinematic,gravity:0,angularDrag:0}}]},[]);
        const n=S.map[1],b=S.component(n,'Rigidbody2D');
        const step=()=>S.call('Physics2D','Simulate',null,[1/32]);
        const body=(method,...args)=>S.call('Rigidbody2D',method,b,args);
        step();
        body('set_linearVelocity',v(.25,.125));
        body('MovePositionAndRotation',v(.5,.25),15);
        body('set_angularVelocity',32);
        if(changePosition){
            if(transform)S.move(n,v(.25,-.25));
            else body('set_position',v(.25,-.25));
        }else if(transform)S.turn(n,euler(0,0,25));
        else body('SetRotation',25);
        step();
        near(body('get_rotation'),changePosition?15:26,'rotation');
        const x=changePosition ? .25+.25/32 : .5;
        near(body('get_position').x,x,'position');
        near(body('get_linearVelocity').x,.25,'linear velocity');
        near(body('get_angularVelocity'),32,'angular velocity');
        step();
        near(body('get_position').x,x+.25/32,'second position');
    }
});

test('Unity 6.7 actor removal distinguishes pooled 3D motion from a recreated 2D body',()=>{
    for(const two of [false,true]){
        const type=two?'Rigidbody2D':'Rigidbody';
        const s=polyScene({v:1,physicsVersion:67,world2D:{simulationMode:2},sync3D:false,nodes:[
            {id:1,p:[0,2,0]},
            {id:2,parent:1,p:[3,4,0],q:Object.values(euler(0,0,90)),body:{d2:two,gravity:0,mass:6}}
        ]},[]);
        const n=s.map[2],body=s.component(n,type),root=s.map[1].components.GameObject;
        const call=(name,...args)=>s.call(type,name,body,args);
        const enable=on=>s.call('GameObject','SetActive',root,[on]);
        call('set_linearVelocity',v(4,5,6));
        call('set_angularVelocity',two?6:v(.2,4.5,2));
        if(two){
            call('set_simulated',0);
            near(call('get_linearVelocity').x,4,'unsimulated');
            call('set_simulated',1);
        }else{
            call('set_solverIterations',18);
            call('set_maxLinearVelocity',78);
        }
        enable(0);
        call('set_position',v(7,8,9));
        call('set_rotation',two?47:euler(0,0,47));
        call('set_linearVelocity',v(2,3,4));
        call('set_angularVelocity',two?20:v(4,5,6));
        call('set_mass',8);
        near(call('get_position').y,two?6:0,'inactive y');
        near(two?call('get_rotation'):call('get_rotation').w,two?90:1,'inactive rotation');
        near(call('get_worldCenterOfMass').y,0,'inactive centre');
        near(call('get_linearVelocity').x,0,'inactive velocity');
        near(call('get_mass'),8,'inactive mass');
        near(s.world(n).p.y,6,'unchanged Transform');
        if(!two){
            assert.equal(call('get_solverIterations'),0);
            call('set_solverIterations',22);
            call('set_centerOfMass',v(2,3,1));
            near(call('get_centerOfMass').x,0,'inactive local centre');
        }
        enable(1);
        near(call('get_position').x,3,'restored x');near(call('get_position').y,6,'restored y');
        near(call('get_linearVelocity').x,two?0:4,'restored velocity');
        near(two?call('get_angularVelocity'):call('get_angularVelocity').z,two?0:2,'restored angular');
        near(call('get_mass'),8,'restored mass');
        if(!two){
            assert.equal(call('get_solverIterations'),18);
            assert.equal(call('get_maxLinearVelocity'),1e16);
            near(call('get_centerOfMass').x,2,'restored local centre');
        }
    }
});

test('Reactivating a pooled rig publishes moved child shapes before the next query, without a scene-wide sync',()=>{
    for(const two of [false,true]){
        const block=()=>({enabled:true,d2:two,center:[0,0,0],size:[1,1,1]});
        const s=polyScene({v:1,physicsVersion:67,sync3D:false,world2D:{simulationMode:2,autoSyncTransforms:false},nodes:[
            {id:1,p:[1,0,0]},
            {id:2,p:[1,0,0],parent:1,body:{d2:two,gravity:0,kinematic:true,bodyType:1}},
            {id:3,p:[1,0,0],parent:2,shapes:[block()]},
            {id:4,p:[8,0,0],shapes:[block()]}
        ]},[]);
        const x=i=>s.physics.shape(s.map[i],s.map[i].shapes[0]).center.x;
        const active=on=>s.call('GameObject','SetActive',s.map[1].components.GameObject,[on]);
        near(x(3),3,'original position');
        s.move(s.map[4],v(20,0,0));
        active(0);
        s.move(s.map[1],v(-5,0,0));
        active(1);
        near(x(3),-3,'reactivated shape');
        near(x(4),8,'unrelated shape');
        s.move(s.map[1],v(6,0,0));
        active(1);
        near(x(3),-3,'no-op activation');
        s.call(two?'Physics2D':'Physics','SyncTransforms',null,[]);
        near(x(3),8,'explicit synchronization');
        near(x(4),20,'other shape synchronized');
    }
});

test('Two planar actors in one hierarchy publish independent world poses across edits and reparenting',()=>{
    for(const autoSyncTransforms of [false,true]){
        const d2={mass:1,d2:true,gravity:0,angularDrag:0,drag:0};
        const S=polyScene({v:1,world2D:{simulationMode:2,autoSyncTransforms},nodes:[
            {id:1,p:[1,-2,0],body:{...d2,solverOrder:0}},
            {id:2,parent:1,p:[2,4,0]},
            {id:3,parent:2,p:[2,1,6],body:{...d2,solverOrder:5},
                shapes:[{center:[0,0,0],size:[.25,.25,0],d2:true,enabled:true}]},
            {id:4,p:[-2,3,0]}
        ]},[]);
        const parent=S.map[1],child=S.map[3];
        const call=(n,name,...args)=>S.call('Rigidbody2D',name,S.component(n,'Rigidbody2D'),args);
        call(parent,'set_linearVelocity',v(2,-4));
        call(parent,'set_angularVelocity',55);
        call(child,'set_linearVelocity',v(-3,1));
        call(child,'set_angularVelocity',-25);
        const expected=[5,3,0],step=.02;
        for(let i=0;i<75;i++){
            if(i===17){
                child.p.x+=2;
                const w=S.world(child);
                expected[0]=w.p.x;expected[1]=w.p.y;
            }
            if(i===33){
                child.parent=4;
                S.move(child,v(-4,2,6));
                S.turn(child,euler(0,0,170));
                expected.splice(0,3,-4,2,170);
            }
            S.call('Physics2D','Simulate',null,[step]);
            expected[0]-=step*3;expected[1]+=step;expected[2]-=step*25;
            const w=S.world(child),f=S.physics.shape(child,child.shapes[0]);
            const pos=call(child,'get_position');
            for(const [what,p] of [['Transform',w.p],['body',pos],['shape',f.center]]){
                near(p.x,expected[0],what+' x '+i);
                near(p.y,expected[1],what+' y '+i);
            }
            near(w.p.z,6,'presentation z '+i);
            near(Math.sin((angles(w.q).z-expected[2])*Math.PI/360),0,'angle '+i);
        }
    }
});
