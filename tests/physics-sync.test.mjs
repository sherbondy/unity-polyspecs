import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene,polyMath} from '../tools/runtime.mjs';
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
