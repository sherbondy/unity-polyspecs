import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';

const {v2,euler}=polyMath();
const near=(a,b,t=.00012)=>assert.ok(Math.abs(a-b)<t,a+' vs '+b);

function course(x=0,y=2,angle=24){
    const q=euler(0,0,angle);
    const s=polyScene({v:1,physicsVersion:67,skin2D:.01,world2D:{},queries2D:true,nodes:[
        {id:1,p:[x,y,0],body:{d2:true,gravity:0,mass:1,kinematic:true,bodyType:1},
            shapes:[{d2:true,sphere:true,size:[1,1,1],kind:'CircleCollider2D'}]},
        {id:2,p:[0,0,0],q:[q.x,q.y,q.z,q.w],
            shapes:[{d2:true,size:[8,.5,1],kind:'BoxCollider2D'}]},
    ]},[]);
    const node=s.map[1],body=s.component(node,'Rigidbody2D');
    const call=(method,...args)=>s.call('Rigidbody2D',method,body,args);
    const slide=(speed,extra)=>call('Slide',speed,.02,{...s.queries2D.movement(),...extra});
    return {s,node,body,call,slide};
}

test('Slide distinguishes immediate, simulated and query-only movement from the body pose',()=>{
    const {s,node,call,slide}=course(0,4);
    const options={gravity:v2(),surfaceAnchor:v2()};
    const check=x=>{
        near(s.world(node).p.x,x);
        near(call('get_position').x,x);
    };
    const speed=v2(2,0);
    near(slide(speed,{...options,useNoMove:1}).position.x,.04);
    check(0);
    call('set_position',v2(1,4));
    near(slide(speed,options).position.x,1.04);
    check(1.04);
    near(slide(speed,{...options,useSimulationMove:1}).position.x,1.08);
    check(1.04);
    near(node.body.moveTo.x,1.08);
    slide(v2(-2,0),options);
    check(1);
    assert.equal(node.body.moveTo,null);
});

test('gravity slippage spends contact distance while a shallower incline holds the body',()=>{
    const gravity=v2(0,-3);
    for(const slip of [12,40]){
        const {slide}=course();
        let r;
        for(let i=0;i<60;i++)r=slide(v2(),{gravity,gravitySlipAngle:slip,surfaceAnchor:v2()});
        assert.ok(r.surfaceHit.collider);
        if(slip===40)near(r.position.x,0);
        else near(r.position.x,-.005764-40*.0185785);
    }
});

test('surface anchoring precedes gravity and only climbs a permitted slope',()=>{
    for(const angle of [15,55]){
        const {slide}=course(-1,2,30);
        let r;
        for(let i=0;i<8;i++){
            r=slide(v2(2.6,0),{surfaceSlideAngle:angle});
            if(i===3)near(r.position.y,1.2152);
            if(i===4)near(r.position.y,.443013);
        }
        near(r.position.x,angle===15?-.732677:-.62117);
    }
});
