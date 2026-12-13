import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {pkg,polyScene} from '../tools/runtime.mjs';
import B from '@box2d/core';

const source=readFileSync(pkg+'/Runtime~/capsules2D.js','utf8');
const make=new Script(source+'\npolyCapsules2D(B)').runInNewContext({B});
const {b2Vec2:Vec,b2Transform:X,b2Manifold,b2WorldManifold}=B;
const v=(x,y)=>new Vec(x,y);
test('Capsule contact regions match 100,000 independent convex distance tests',()=>{
    let seed=132208;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const transform=()=>{
        const x=new X();
        x.p.Set(random()*2-1,random()*2-1);
        x.q.Set(random()*Math.PI*2);
        return x;
    };
    const cap=()=>make(v(-random(),0),v(random(),0),random()*.45+.01);
    const shapes={
        circle:()=>new B.b2CircleShape(random()*.55+.01).Set(v(.041,.022)),
        capsule:cap,
        edge:()=>new B.b2EdgeShape().SetTwoSided(v(-random(),0),v(random(),0)),
        box:()=>new B.b2PolygonShape().SetAsBox(random()*.6+.05,random()*.6+.05),
        polygon:()=>{
            const p=new B.b2PolygonShape();
            p.Set([v(0,-.4),v(.5,-.3),v(.7,.1),v(.4,.3),v(-.2,.12)]);
            return p;
        }
    };
    const m=new b2Manifold(),ws=new b2WorldManifold();
    const input=new B.b2DistanceInput(),out=new B.b2DistanceOutput(),cache=new B.b2SimplexCache();
    for(const [name,shape] of Object.entries(shapes)){
        let hits=0;
        for(let i=0;i<20000;i++){
            let a=shape(),b=cap();
            const x=transform(),y=transform();
            if(name==='circle'&&i%2)[a,b]=[b,a];
            input.proxyA.SetShape(a,0);input.proxyB.SetShape(b,0);
            input.transformA.Copy(x);input.transformB.Copy(y);
            input.useRadii=false;cache.Reset();
            B.b2Distance(out,cache,input);
            (a.polyContact||b.polyContact)(m,a,x,b,y);
            assert.equal(m.pointCount>0,out.distance<=a.m_radius+b.m_radius,name+' '+i);
            if(!m.pointCount)continue;
            hits++;
            ws.Initialize(m,x,a.m_radius,y,b.m_radius);
            assert(Math.abs(ws.normal.Length()-1)<1e-6);
            assert(m.pointCount<=2);
            if(m.pointCount===2)assert.notEqual(m.points[0].id.key,m.points[1].id.key);
            for(let j=0;j<m.pointCount;j++){
                const p=ws.points[j];
                assert(Number.isFinite(p.x+p.y)&&ws.separations[j]<=1e-6);
            }
        }
        assert(hits>5000&&hits<15000,name);
    }
});

test('Capsule mass, centre and inertia agree with Unity after live resizing',()=>{
    const s=polyScene({v:1,world2D:{},nodes:[{id:1,p:[0,0,0],body:{d2:true,gravity:0,autoMass:true},
        shapes:[{kind:'CapsuleCollider2D',capsule:0,center:[.15,.2,0],size:[1,.5,1],d2:true}]}]},[]);
    const n=s.map[1],b=n.body;
    const trials=[[.25,.3213496,.01050597],[.5,.4463496,.02491819],[.75,.5713496,.05327883],
        [1,.6963496,.09949414],[1.25,.8213496,.1674704],[1.5,.9463496,.2611138]];
    for(const [height,mass,inertia] of trials){
        n.shapes[0].size.x=height+.5;s.physics.step(.02);
        assert(Math.abs(b.mass-mass)<1e-6);
        assert(Math.hypot(b.com.x-.15,b.com.y-.2)<1e-6);
        assert(Math.abs(b.inertia-inertia)<1e-6);
    }
});
