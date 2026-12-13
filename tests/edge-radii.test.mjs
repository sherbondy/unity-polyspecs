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
