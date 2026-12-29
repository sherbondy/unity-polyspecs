import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const {v2}=polyMath();
const close=(actual,want,tolerance=1e-6)=>assert(Math.abs(actual-want)<tolerance,actual+' vs '+want);
function trial(line,edge,scale=1){
    const shape=line?{kind:'EdgeCollider2D',lines:true,paths:[[-1,0,1,0]],pieces:[[-1,0,1,0]]}:
        {kind:'BoxCollider2D',size:[2,1,0],center:[0,-.5,0]};
    const s=polyScene({v:1,world2D:{},queries2D:true,polygons:true,nodes:[
        {id:1,p:[0,0,3],s:[scale,scale,1],shapes:[{d2:true,edge,...shape}]},
        {id:2,p:[0,1,0],layer:3,body:{d2:true,gravity:1},shapes:[{d2:true,sphere:true,size:[.5,.5,1]}]}
    ]},[]);
    const plate=s.component(s.map[1],'Collider2D'),ball=s.component(s.map[2],'Collider2D');
    const query=(name,...args)=>s.call('Physics2D',name,null,args);
    return {s,plate,ball,query};
}

test('Box and edge geometry separate unpadded bounds, authored ray outline and physical margin',()=>{
    for(const line of [false,true])for(const scale of [1,2])for(const edge of [0,.005,.1]){
        const {s,plate,ball,query}=trial(line,edge,scale);
        const bounds=s.call('Collider2D','get_bounds',plate,[]);
        close(bounds.max.y,0);
        close(bounds.min.y,line?0:-scale);
        close(bounds.center.z,3);close(bounds.size.z,0);close(bounds.size.x,2*scale);
        const origin=v2(0,.62),down=v2(0,-1);
        close(query('Raycast',origin,down,1).point.y,edge);
        close(query('ClosestPoint',origin,plate).y,edge+.01);
        close(query('Distance',plate,ball).distance,.74-edge);
        const hit=query('CircleCast',origin,.1,down,1);
        close(hit.point.y,edge+.0025);close(hit.centroid.y,edge+.095);
        assert.equal(query('OverlapCircle',v2(0,edge+.209),.2,1),plate);
        assert.equal(query('OverlapCircle',v2(0,edge+.211),.2,1),null);
        assert.equal(query('OverlapBox',v2(0,edge+.219),v2(.4,.4),0,1),plate);
        assert.equal(query('OverlapBox',v2(0,edge+.221),v2(.4,.4),0,1),null);
        const f=s.zero('ContactFilter2D');
        f.useLayerMask=1;f.layerMask=1;
        for(const inside of [true,false]){
            const p=v2(0,edge+(inside?(line&&edge===0?0:-.001):.004));
            assert.equal(query('OverlapPoint',p),inside?plate:null);
            const buffer=[null];
            assert.equal(query('OverlapPoint',p,f,buffer),Number(inside));
            if(inside)assert.equal(buffer[0],plate);
        }
        for(let i=0;i<70;i++)s.physics.step(.02);
        close(s.map[2].p.y,.255+edge,.0001);
    }
});
test('Rounded corners retain radial normals and ray origins after a radius edit',()=>{
    for(const line of [false,true]){
        const {s,plate,query}=trial(line,.1,2);
        const dir=v2(0,-1),p=v2(2.06,.5);
        const r=query('Raycast',p,dir,1,1);
        close(r.point.y,.08);close(r.normal.x,.6);close(r.normal.y,.8);
        assert.equal(query('OverlapPoint',v2(2.08,.08)),null);
        assert.equal(query('OverlapPoint',v2(2.07,.07)),plate);
        s.call(line?'EdgeCollider2D':'BoxCollider2D','set_edgeRadius',plate,[.03]);
        assert.equal(query('Raycast',p,dir,1,1).collider,null);
        assert.equal(query('OverlapPoint',v2(2.07,.07)),null);
        close(query('Raycast',v2(0,.6),dir,1,1).point.y,.03);
    }
});

test('Finite shape casts accept the contact tolerance on either side of the final centre and stop there',()=>{
    const s=polyScene({v:1,queries2D:true,world2D:{},skin2D:.01,nodes:[
        {id:1,p:[4,0,0],shapes:[{d2:true,kind:'BoxCollider2D',size:[1,2,1]}]}
    ]},[]);
    try{
        for(const [command,...args] of [
            ['CircleCast',.5],['BoxCast',v2(1,1),0],['CapsuleCast',v2(1,1.2),0,0]
        ]){
            const sweep=length=>s.call('Physics2D',command,null,[v2(),...args,v2(1,0),length]);
            const full=sweep(7);
            assert(full.collider);
            for(const cut of [.003,.0014])assert(!sweep(full.distance-cut).collider);
            for(const cut of [.00122,.0007,.0002,0,-.0002]){
                const hit=sweep(full.distance-cut);
                assert.equal(hit.collider,full.collider);
                close(hit.fraction,1);
                close(hit.distance,full.distance-cut);
                close(hit.centroid.x,hit.distance);
            }
        }
    }finally{s.physics.close()}
});

test('Parallel faces return the midpoint of the clipped manifold, including capsule spines and initial overlaps',()=>{
    const s=polyScene({v:1,queries2D:true,world2D:{},skin2D:.01,nodes:[
        {id:1,p:[3,0,0],shapes:[{d2:true,kind:'BoxCollider2D',size:[.5,2,1]}]}
    ]},[]);
    try{
        const run=(p,capsule=false)=>s.call('Physics2D',capsule?'CapsuleCast':'BoxCast',null,
            [p,v2(.36,.5),...(capsule?[0]:[]),0,v2(3,0),8.5]);
        for(const [y,box,cap] of [[-.85,-.79,-.85],[.1,.1,.1],[.93,.83,.93],[1.05,.89,.99]]){
            close(run(v2(0,y)).point.y,box);
            close(run(v2(0,y),true).point.y,cap);
        }
        const start=run(v2(3,.1));
        close(start.distance,0);
        close(start.normal.x,-1);
        close(start.point.x,2.965);
        close(start.point.y,.1);
    }finally{s.physics.close()}
});

test('Rotated multi-path sweeps match the same disjoint polygons queried separately',()=>{
    const {euler,ar}=polyMath(),pieces=[];
    for(let i=0;i<36;i++){
        const x=i%6-3,y=Math.floor(i/6)-3;
        pieces.push([x,y,x+.38,y,x+.38,y+.58,x,y+.58]);
    }
    function make(groups){
        return polyScene({v:1,queries2D:true,polygons:true,world2D:{},skin2D:.01,nodes:groups.map((cells,i)=>({
            id:i+1,s:[.93,1.32,1],p:[.23,.29,0],q:ar(euler(0,0,33)),
            shapes:[{d2:true,kind:'PolygonCollider2D',paths:cells,pieces:cells,edge:.018}]}))},[]);
    }
    const grid=make([pieces]),loose=make(pieces.map(p=>[p]));
    try{
        const run=(s,args)=>s.call('Physics2D','CircleCast',null,args);
        let seed=139;
        const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        let hits=0;
        for(let i=0;i<200;i++){
            const angle=random()*6.28,dist=i%7===0?Infinity:random()*2;
            const args=[v2(random()*9-4.5,random()*9-4.5),random()*.15+.025,v2(Math.cos(angle),Math.sin(angle)),dist];
            const a=run(grid,args),b=run(loose,args);
            assert.equal(!!a.collider,!!b.collider);
            if(a.collider){
                hits++;close(a.distance,b.distance);
                if(a.distance>0){
                    close(a.normal.x,b.normal.x);close(a.normal.y,b.normal.y);
                    close(a.point.x,b.point.x);close(a.point.y,b.point.y);
                }
            }
        }
        assert(hits>40&&hits<180,hits);
    }finally{grid.physics.close();loose.physics.close()}
});
