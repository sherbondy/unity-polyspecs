import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {polyScene} from '../tools/runtime.mjs';

const source=readFileSync('tools/bundle-physics.mjs','utf8');
const begin=source.indexOf('function compareFixture('),end=source.indexOf('function broadPhase(',begin);
assert(begin>=0&&end>begin);
const {orderCompoundPairs,firstCompoundContact}=runInNewContext(
    source.slice(begin,end)+'\n;({orderCompoundPairs,firstCompoundContact})');

function fixture(order,cell,body={m_type:2,polyCompound:true},serial=order){
    const f={m_body:body,m_userData:{source:{shape:{source:{proxyOrder:order}}},cell},
        m_proxies:[{treeNode:{id:serial}}]};
    return {userData:{fixture:f}};
}
const hit=(a,b)=>({m_fixtureA:a.userData.fixture,m_fixtureB:b.userData.fixture});

test('compound candidate order is independent of BVH traversal, including the two fixture orientations',()=>{
    const a=fixture(6,1),b=fixture(3),c=fixture(9);
    const x=fixture(5,0),y=fixture(5,1),p=fixture(20,0,{m_type:0});
    const input=[[a,b],[b,c],[c,p],[y,b],[x,c],[x,p]];
    const sorted=[[p,x],[p,c],[x,c],[y,b],[a,b],[b,c]];
    for(const reverse of [true,false]){
        const pairs=input.map(([a,b])=>reverse?[b,a]:[a,b]);
        if(!reverse)pairs.reverse();
        orderCompoundPairs(pairs,pairs.length);
        assert.deepEqual(pairs,sorted);
        // Independent islands with these same ranks break ties strictly by
        // fixture rank. A competing contact on a shared body is tested below.
        for(let i=1;i<sorted.length;i++){
            const prev=hit(...sorted[i-1]),next=hit(...structuredClone(sorted[i]));
            assert(firstCompoundContact(prev,next));
            assert(!firstCompoundContact(next,prev));
            assert(firstCompoundContact(hit(...[...sorted[i-1]].reverse()),next));
            assert(!firstCompoundContact(prev,prev));
        }
    }
});

test('a simultaneous impact sharing a body favors the older contacted fixture',()=>{
    // World processing visits newer contacts first. When two cells collide
    // at the same instant, reversing the ranks cannot override contact age.
    const shared=fixture(8,0),low=fixture(1),high=fixture(200);
    for(const [a,b] of [[low,high],[high,low]]){
        for(const first of [hit(shared,a),hit(a,shared)]){
            assert(firstCompoundContact(hit(shared,b),first));
            assert(firstCompoundContact(hit(b,shared),first));
        }
    }
    assert(!firstCompoundContact(hit(high,fixture(201)),hit(low,fixture(3))));
});

test('multi-cell polygons use component order only when both ranks are known',()=>{
    function cell(order,kind=2) {
        const proxy=fixture(order,0,{m_type:2});
        proxy.userData.fixture.m_shape={m_type:kind};
        return proxy;
    }
    const late=cell(9),early=cell(7),edge=cell(3,1),unknown=cell(undefined);
    const pairs=[[late,early],[late,edge],[late,unknown],[early,late],[late,early]];
    const identity=[...pairs];
    orderCompoundPairs(pairs,4);
    assert.deepEqual(pairs,[[early,late],[late,edge],[late,unknown],[early,late],[late,early]]);
    assert(pairs.every((pair,i)=>pair===identity[i]));
});

test('simple pairs and unused pair-buffer capacity retain their exact slots and orientation',()=>{
    const a=fixture(11,2),b=fixture(11,1),c=fixture(3);
    const q=fixture(30,null,{m_type:2}),p=fixture(12,null,{m_type:2});
    const unconnected=[q,p],tail=[c,b];
    const batch=[[c,a],unconnected,[b,c],tail];
    orderCompoundPairs(batch,3);
    assert.deepEqual(batch,[[b,c],[q,p],[a,c],[c,b]]);
    assert.equal(batch[1],unconnected);
    assert.equal(batch[3],tail);
    assert(!firstCompoundContact(hit(a,c),hit(q,p)));
    assert(!firstCompoundContact(hit(p,q),hit(b,c)));
    assert(!firstCompoundContact(hit(p,q),hit(q,p)));
    orderCompoundPairs([],0);
});

test('cloned colliders with identical serialized ranks use their independent proxy registrations',()=>{
    const a=fixture(3,2,undefined,12),b=fixture(3,2,undefined,11),c=fixture(1,null);
    const pairs=[[a,c],[c,b]];
    orderCompoundPairs(pairs,2);
    assert.deepEqual(pairs,[[b,c],[a,c]]);
});

// Exercise the actual bundled solver. The two loads have six separate
// convex strips and a pair of overlapping rigid rails each. Keep ranks
// identical while independently changing construction order.
function rack(flip=false,order=0){
    const nodes=[];
    const emit=(name,x,y,shapes,body)=>nodes.push({id:nodes.length+1,name,active:true,parent:0,layer:0,
        p:[x,y,0],q:[0,0,0,1],s:[1,1,1],shapes,body});
    const box=(x,width,height,id)=>({kind:'BoxCollider2D',d2:true,enabled:true,center:[x,0,0],size:[width,height,1],
        friction:.4,proxyOrder:id});
    emit('floor',0,-1,[box(0,20,.5)]);
    for(let i=0;i<2;i++){
        const parts=[];
        for(let k=0;k<6;k++){
            const x=k*.5-1.5;
            parts.push([x,-.25,x+.46,-.25,x+.46,.25,x,.25]);
        }
        const shape={kind:'PolygonCollider2D',d2:true,enabled:true,center:[0,0,0],size:[0,0,1],friction:.4,
            paths:parts,pieces:parts,proxyOrder:i*4+1};
        const source=[shape,box(-.8,.9,.5,i*4+2),box(.8,.9,.5,i*4+3)];
        if(flip)source.reverse();
        if(order&&i===1)source.push(source.shift());
        emit('load'+i,i*.011,1+.58*i,source,{bodyType:0,simulated:true,continuous:true,d2:true,mass:1,
            gravity:1,drag:0,angularDrag:.05,inertia:1,com:[0,0],solverOrder:i+1});
    }
    const s=polyScene({v:1,nodes,dt:.02,types:{},skin2D:.01,gravity2D:[0,-9.81],world2D:{}},[]);
    const steps=[];
    for(let i=0;i<45;i++){
        s.physics.step(.02);
        steps.push([2,3].flatMap(id=>{
            const n=s.map[id],w=s.world(n);
            return [w.p.x,w.p.y,w.q.z,n.body.velocity.y];
        }));
    }
    return steps;
}

test('two compound bodies have the same continuous impact and settling trajectory after reordering components',()=>{
    const trace=rack();
    for(const row of trace)assert(row.every(Number.isFinite));
    const [x,y,angle,vy,u,v,tilt,speed]=trace.at(-1);
    assert(Math.abs(x)<.05&&Math.abs(u)<.05&&Math.abs(y+.485)<.015&&Math.abs(v-.03)<.015);
    for(const value of [angle,tilt,vy,speed])assert(Math.abs(value)<.01);
    for(const changed of [rack(true),rack(false,1)])
        trace.forEach((row,i)=>row.forEach((value,j)=>assert(Math.abs(value-changed[i][j])<1e-7,
            'frame '+i+' value '+j)));
});
