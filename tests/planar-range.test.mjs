import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';

const {v,v2}=polyMath();
const shape=(trigger=false)=>({kind:'BoxCollider2D',d2:true,enabled:true,trigger,size:[.8,.8,1],center:[0,0,0]});
const body=()=>({d2:true,kinematic:true,bodyType:1,gravity:0,mass:1});
function field(extra=[],methods=[],auto=true){
    const nodes=Array.from({length:96},(_,i)=>({id:i+1,p:[i%12*2,(i/12|0)*2,(i%3)-1],layer:i%3,
        shapes:[shape(i%5===0)]}));
    nodes.push({id:97,p:[-2,0,0],body:body(),shapes:[shape()]},
        {id:98,parent:97,p:[0,2,0],shapes:[shape()]},...extra);
    return polyScene({v:1,queries2D:true,world2D:{simulationMode:2,autoSyncTransforms:auto},
        types:{Pilot:{Update:0,LateUpdate:2}},spatialReads:[0,2],nodes},methods);
}
function cast(s,d,limit=6,layers=-1,triggers=true){
    const filter=s.call('ContactFilter2D','get_noFilter',null,[]);
    Object.assign(filter,{useLayerMask:true,layerMask:layers,useTriggers:triggers});
    const buffer=new Array(256),r=s.component(s.map[97],'Rigidbody2D');
    const count=s.call('Rigidbody2D','Cast',r,[d,filter,buffer,limit]);
    return buffer.slice(0,count).map(h=>[h.collider.$node.id,h.distance,h.normal.x,h.normal.y,h.point.x,h.point.y]);
}
function pose(s,id,x,y){
    s.call('Rigidbody2D','set_position',s.component(s.map[id],'Rigidbody2D'),[v2(x,y)]);
}
test('a compound cast sees a single published scene, even outside a classified method',()=>{
    const s=field();
    try{
        const read=s.readSpace;
        let scans=0;
        s.readSpace=fn=>{scans++;return read(fn)};
        const rows=cast(s,v2(1,0));
        assert.equal(scans,1);
        assert.deepEqual(rows.map(a=>a[0]),[1,13,2,14,3,15]);
        assert.equal(cast(s,v2(1,0),6,1,false).length,1);
        pose(s,97,-2,4);
        assert.equal(cast(s,v2(1,0),1.9)[0][0],25);
    }finally{s.physics.close()}
});

test('planar casts preserve ordered hits, filters and both attached leaves after immediate pose writes',()=>{
    const fast=field(),control=field(),p=fast.physics;
    try{
        fast.spatialRead=true;
        const index=p.planarIndex();
        assert.ok(index.tree);
        assert.equal(p.planarSources(index,fast.map[97]).length,2);
        for(let i=0;i<36;i++){
            const x=i%7*3-2,y=i%5*3;
            const direction=v2(Math.sin(i*.34),Math.cos(i*.34));
            const options=[direction,i%4===0?Infinity:i%6+.5,[1,3,6,-1][i%4],i%3!==0];
            for(const s of [fast,control]){
                pose(s,97,x,y);
                s.call('Rigidbody2D','set_rotation',s.component(s.map[97],'Rigidbody2D'),[i*11]);
                s.call('Transform','set_position',s.component(s.map[20],'Transform'),[v(x+1,y+1,19)]);
            }
            assert.equal(p.planarIndex()===index,true);
            assert.deepEqual(cast(fast,...options),cast(control,...options));
        }
    }finally{fast.physics.close();control.physics.close()}
});

test('ray, overlap and cross-plane tests share geometry while depth, layers and skin stay per call',()=>{
    const s=field(),p=s.physics;
    const run=()=>{
        const rows=[];
        for(let i=0;i<50;i++){
            const l=[1,4,7,-1][i%4],t=i%3,depth=i%4===2?-.5:Infinity;
            const origin=v((i%7)*3,7*(i%3)+.41,-5),direction=v(1,Math.sin(i*.65),1);
            const flat={origin:v2(origin.x,origin.y),direction:v2(i%2,1)};
            rows.push(p.cast(flat,Infinity,l,t,true,-2,depth).map(h=>[h.collider.$node.id,h.distance]));
            for(const r of [0,.03,.8,v(.8,2,1)])
                rows.push(p.overlap(origin,r,l,t,true,-2,depth).map(c=>c.$node.id));
            rows.push(s.call('Physics2D','GetRayIntersectionAll',null,[{origin,direction},50,l])
                .map(h=>[h.collider.$node.id,h.distance]));
        }
        return rows;
    };
    try{
        const control=run();
        assert.ok(control.flat().length>20);
        s.spatialRead=true;
        assert.deepEqual(run(),control);
    }finally{p.close()}
});

test('a nested managed write or exception retires the planar snapshot before the next cast',()=>{
    const events=[];
    const methods=[
        s=>{
            const p=s.physics;
            const snapshot=p.planarIndex();
            events.push(!!s.spatialRead,!!snapshot.tree,cast(s,v2(1,0))[0][0]);
            try{s.run(1,[])}catch(error){events.push(error.message)}
            events.push(snapshot!==p.planarIndex(),cast(s,v2(1,0))[0][0]);
        },
        s=>{
            events.push(!!s.spatialRead);
            s.call('Transform','set_position',s.component(s.map[1],'Transform'),[v(100,10)]);
            throw Error('edited');
        },
        s=>events.push(!!s.spatialRead,cast(s,v2(1,0))[0][0])
    ];
    const s=field([{id:121,scripts:[{type:'Pilot',enabled:true,fields:{}}]}],methods);
    try{
        s.tick(1/60);
        assert.deepEqual(events,[true,true,1,false,'1: edited',true,13,true,13]);
        assert.ok(!s.spatialRead);
        s.move(s.map[1],v());
        assert.equal(cast(s,v2(1,0))[0][0],1);
    }finally{s.physics.close()}
});

test('a delayed transform stays delayed while a staged Rigidbody2D position is immediately queryable',()=>{
    const s=field([],[],false),p=s.physics;
    try{
        p.sync(true);
        s.spatialRead=true;
        assert.equal(cast(s,v2(1,0))[0][0],1);
        s.call('Transform','set_position',s.component(s.map[1],'Transform'),[v(-80)]);
        assert.equal(cast(s,v2(1,0))[0][0],1);
        pose(s,97,-2,4);
        assert.equal(cast(s,v2(1,0))[0][0],25);
        s.spatialRead=false;p.endRead();
        pose(s,97,-2,0);
        s.call('Physics2D','SyncTransforms',null,[]);
        assert.equal(cast(s,v2(1,0))[0][0],13);
    }finally{p.close()}
});
