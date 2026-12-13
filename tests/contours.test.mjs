import test from 'node:test';
import assert from 'node:assert/strict';
import {contours} from '../tools/contours.mjs';
import {play,polyMath,polyScene} from '../tools/runtime.mjs';

const M=polyMath();
test('Exported compound shapes agree with Unity point, circle, box, closest and ray queries',()=>{
    const data=contours();
    assert.equal(data.rows,576);assert.equal(data.assertions,6);
    assert.deepEqual(data.diffs,[]);
    for(const [kind,row] of Object.entries(data.types)){
        assert(row.count>0&&row.minNormal>.9999,kind);
        assert(row.maxPointError<.0001&&row.maxDistanceError<.0001,kind);
    }
});
test('Moving and mirroring a collider or editing a path invalidates its world tree',()=>{
    const {state:s,tick,script}=play('../Validation/Fixtures/contours');
    tick();
    const c=script('ContourProbe').outline,n=c.$node;
    const point=(x,y)=>s.call('Collider2D','OverlapPoint',c,[M.v2(x,y)]);
    const set=(key,...args)=>s.call('PolygonCollider2D',key,c,args);
    s.move(n,M.v(4,3,0));s.turn(n,M.q());n.s=M.v(1,1,1);
    assert.equal(point(3.5,3.5),1);assert.equal(point(4.5,3.5),0);
    n.s.x=-1;
    assert.equal(point(3.5,3.5),0);assert.equal(point(4.5,3.5),1);
    const old=set('GetPath',0);
    set('SetPath',0,[M.v2(-1,0),M.v2(0,0),M.v2(0,.1)]);
    assert.equal(point(4.5,3.5),0);
    set('SetPath',0,old);
    assert.equal(point(4.5,3.5),1);assert.equal(point(3.5,3.5),0);
    set('set_offset',M.v2(2,0));
    assert.equal(point(4.5,3.5),0);assert.equal(point(2.5,3.5),1);
    const merged=script('ContourProbe').merged;
    const child=merged.$node.shapes[1].component;
    s.enabled('Behaviour',child,false);
    assert(!child.shape.enabled&&merged.shape.enabled);
});
test('Crossing a compound seam produces stay without duplicate enters or exits',()=>{
    const log=[];
    const state=polyScene({v:1,polygons:true,types:{Probe:{OnTriggerEnter2D:0,OnTriggerStay2D:1,OnTriggerExit2D:2}},nodes:[
        {id:1,shapes:[{kind:'PolygonCollider2D',d2:true,trigger:true,paths:[],pieces:[
            [-1,-1,0,-1,0,1,-1,1],[0,-1,1,-1,1,1,0,1]]}]},
        {id:2,scripts:[{type:'Probe',enabled:true,fields:{}}],body:{d2:true,kinematic:true},
            shapes:[{kind:'CircleCollider2D',d2:true,sphere:true,size:[.2,.2,1]}]}
    ]},['enter','stay','exit'].map(k=>(s,args)=>log.push([k,args[1]])));
    state.tick(.01);
    for(const x of [-.5,.04,.4,1.5]){state.map[2].p.x=x;state.tick(.02)}
    assert.deepEqual(log.map(x=>x[0]),['enter','stay','stay','stay','exit']);
    assert(log.every(x=>x[1]===state.map[1].shapes[0].component));
});
