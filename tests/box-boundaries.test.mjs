import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';

const data=JSON.parse(readFileSync(new URL('../Validation/box-boundaries.json',import.meta.url)));
function simulate(cases,above,horizontal,flip){
    const nodes=[],actors=[];
    function box(x,y,height,dynamic){
        const b={id:nodes.length+1,parent:0,active:true,name:'box'+nodes.length,p:horizontal?[y,x,0]:[x,y,0],q:[0,0,0,1],s:[1,1,1],layer:0,
          shapes:[{center:[0,0,0],size:horizontal?[height,.45,1]:[.45,height,1],kind:'BoxCollider2D',enabled:true,d2:true,friction:.4}]};
        if(dynamic){
            b.body={mass:1,bodyType:0,simulated:true,gravity:0,
                initialVelocity:horizontal?[above?-.2:.2,0]:[0,above?-.2:.2],d2:true,constraints:4,drag:0,angularDrag:.05};
            actors.push(b.id);
        }
        nodes.push(b);
    }
    for(const [i,[lo,hi,a,b]] of cases.entries()){
        const x=i*.75;
        if(!flip)box(x,lo,a,!above);
        box(x,hi,b,above);
        if(flip)box(x,lo,a,!above);
    }
    const s=polyScene({v:1,nodes,dt:.02,types:{},skin2D:.01,gravity2D:[0,-9.81],world2D:{}},[]);
    s.tick(.0001);
    return actors.map(id=>s.map[id].body.velocity[horizontal?'x':'y']);
}

test('Axis-aligned BoxCollider2D face contacts at single-precision boundaries in both fixture orders',()=>{
    assert.equal(data.inputs.length,480);
    for(const [name,upper,horizontal] of [['up',true,false],['down',false,false],['right',true,true],['left',false,true]]){
        assert.equal(data[name].length,data.inputs.length);
        assert.equal([...data[name]].filter(v=>v==='1').length,upper?238:241);
        for(const flip of [false,true]){
            const actual=simulate(data.inputs,upper,horizontal,flip);
            actual.forEach((v,i)=>{
                const expected=data[name][i]==='1'?0:upper?-.2:.2;
                assert(Math.abs(v-expected)<1e-6,[name,i,flip,v,expected,data.inputs[i]].join(' '));
            });
        }
    }
});
