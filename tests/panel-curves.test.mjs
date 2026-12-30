import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const ui='UIElements.',M=polyMath(),{v,q,scale,sub,add,rotate}=M;
const near=(x,y,tol=1e-5)=>assert.ok(Math.abs(x-y)<=tol,`${x} differs from ${y}`);
const angle=(value,unit=0)=>({$type:ui+'Angle',$struct:true,value,unit});

function board(world=true,methods=[]){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelPointers:true,
        toolkit:{graphic:{mesh:'unit'}},painter:true,panelMeshes:true,panelCurves:true,buffers:true,
        xr:{hands:true},aspect:1.6,ortho:1,
        assets:[{name:'Settings',type:ui+'PanelSettings',fields:{colliderUpdateMode:0,renderMode:+world}}],
        nodes:[{id:1,name:'Board',p:[0,0,1],layer:5,document:{
            enabled:true,settings:{$asset:0},space:world?{mode:1,width:400,height:200,pixels:1000,autoCollider:true}:null,
            layout:{width:400,height:200,root:{name:'Root',rect:[0,0,400,200],children:[
                {name:'Action',type:ui+'Button',rect:[100,40,200,120],background:[.1,.4,.6,1]}
            ]}}}}]},methods);
    const tick=()=>s.tick(1/30);
    tick();
    const doc=s.map[1].document,root=doc.root,e=root.children[0];
    const bend=(el,x,y,u=0)=>s.call(ui+'IStyle','set_unityCurvature',el.style,[{
        m_Keyword:x==null?1:0,m_Value:{$type:ui+'Curvature',$struct:true,m_IsNone:0,m_X:angle(x,u),m_Y:angle(y,u)}}]);
    const pick=(origin,direction=v(0,0,1))=>{
        const out={};
        s.call(ui+'WorldSpaceInput','Pick3D',null,[doc,{origin,direction},s.ref(out,'hit')],null,ui+'IPanelComponent','PickResult');
        return out.hit;
    };
    return {s,doc,root,e,bend,tick,pick,api:s.toolkit.curves};
}
test('world panels intersect the rendered arc and stop accepting the old corners',()=>{
    const {e,bend,tick,pick,api}=board();
    near(pick(v(.097)).distance,1);
    bend(e,0,90);tick();
    const shape=api.shape(e);
    assert.deepEqual([shape.nx,shape.ny],[18,1]);
    const radius=.2/(Math.PI/2),fraction=Math.PI/8,x=radius*Math.sin(fraction),z=1-radius*(1-Math.cos(fraction));
    const hit=pick(v(x));
    assert.equal(hit.pickedElement===e,true);
    near(hit.distance,z);
    near(hit.point.z,z);
    near(hit.localPoint.x,x*1000+100);
    assert.equal(pick(v(.097)).pickedElement===e,false);
    bend(e,0,-.25,3);tick();
    near(pick(v(x)).distance,2-z);
    bend(e,null);tick();
    assert.equal(api.shape(e),null);
    near(pick(v(.097)).distance,1);
});
test('curved hit tests follow transformed documents and keep flat panel coordinates for events',()=>{
    const {s,doc,e,root,bend,tick,pick,api}=board();
    bend(root,0,120);bend(e,33,-40);tick();
    s.turn(doc.$node,M.axisAngle(31,v(0,1,0)));doc.$node.s=v(.75,1.3,1.2);tick();
    const shape=api.shape(e);
    assert.equal(shape.chain.length,2);
    const point=api.grid(shape)[0],p=s.project(e.node,point),dir=rotate(s.world(doc.$node).q,v(0,0,1));
    const origin=sub(p,scale(dir,.9));
    const hit=api.pick(e.node,origin,dir,false);
    assert.ok(hit);
    near(hit.lx,-100);near(hit.ly,60);near(hit.depth,.9);
    near(M.len(sub(hit.point,p)),0);
    const touch=api.pick(e.node,add(p,scale(dir,.003)),dir,true);
    near(touch.signed,-.003);
    assert.equal(api.pick(e.node,add(p,scale(dir,.003)),dir,false),null);
    assert.equal(pick(origin,dir).pickedElement===e,true);
});
test('screen panels preserve the declaration without bending an overlay',()=>{
    const {s,e,bend,tick,api}=board(false);
    bend(e,25,60);tick();
    const r=s.call(ui+'IResolvedStyle','get_unityCurvature',e.style,[]);
    assert.equal(r.m_X.value,25);assert.equal(r.m_Y.value,60);
    assert.equal(api.shape(e),null);
    assert.deepEqual([...api.parse([[3,90,5],[3,-.25,8]]).unityCurvature],[90,0,-.25,3]);
    assert.equal(api.parse([[3,45,1]]),undefined);
});
test('authors see subdivided, reusable world mesh slices before paint',()=>{
    const {s,e,bend,tick}=board();
    const counts=[],depth=[];
    function observe({ctx}){
        for(const draw of ctx.entries){
            const vertices=draw.vertices;
            counts.push([vertices.size,draw.indices.size]);
            let min=0;
            for(let i=0;i<vertices.size;i++){
                const p=s.buffers.get(vertices,i).position;
                assert.ok(Number.isFinite(p.x+p.y+p.z));
                min=Math.min(p.z,min);
            }
            depth.push(min);
        }
    }
    s.call(ui+'VisualElement','AddMeshModifier',e,[{$nativeDelegate:observe},false,5]);
    tick();bend(e,0,90);tick();bend(e,null);tick();
    assert.equal(counts.length,3,JSON.stringify(counts));
    assert.deepEqual(counts[0],[16,30]);
    assert.deepEqual(counts[1],[7680,7680]);
    assert.deepEqual(counts[2],[16,30]);
    near(depth[0],0);near(depth[1],-.2/(Math.PI/2)*(1-Math.cos(1.02*Math.PI/4)));near(depth[2],0);
});
test('tracked device rays hover, capture, release and cancel on a curved button',()=>{
    const {s,e,bend,tick}=board();
    const send=(x,type=1)=>{
        const evt={$struct:true,$type:'InputForUI.PointerEvent',pointerIndex:0,worldPosition:v(x,0,0),
            worldOrientation:q(),maxDistance:2,button:1,type};
        s.call(evt.$type,'set_eventSource',evt,[6]);
        const msg=s.call('InputForUI.Event','From',null,[s.ref({evt},'evt')]);
        s.call('InputForUI.EventProvider','Dispatch',null,[s.ref({msg},'msg')]);
        return s.call(ui+'PointerDeviceState','GetTrackedState',null,[23,false]);
    };
    let clicks=0;
    s.call(ui+'Button','add_clicked',e,[{$nativeDelegate:()=>clicks++}]);
    bend(e,0,90);tick();
    assert.equal(send(.097).hit.element===e,false);
    const hover=send(.074).hit;
    assert.equal(hover.element===e,true);
    assert.ok(hover.distance<.99);
    send(.074,3);send(.074,4);
    assert.equal(clicks,1);
    send(.074,3);send(.097);send(.097,4);
    send(.074,3);send(.074,6);send(.074,4);
    assert.equal(clicks,1);
});
test('one managed hit shape applies to point queries, rays and tips in local coordinates',()=>{
    const methods=[];
    const {s,doc,e,root,pick,bend,tick}=board(true,methods);
    const calls=[];
    s.doc.types??={};
    s.doc.types.$hitShapes={Portal:methods.push((r,[self,p])=>{
        assert.equal(self===e,true);
        calls.push([p.x,p.y]);
        return r.call(ui+'VisualElement','ContainsPoint',self,[p])&&Math.abs(p.x-100)>20?1:0;
    })-1};
    e.$type='Portal';
    const point=(x,all=[])=>s.call(ui+'IPanel','PickAll',root.panel,[M.v2(200+x,100),all]);
    const ray=x=>s.ui.hit({origin:v(x,0,0),direction:v(0,0,1)},null,2,-1)?.n.element;
    const touch=x=>s.ui.hit(null,v(x,0,1),.04,-1)?.n.element;
    const through=[];
    assert.equal(point(0,through)===e,false);
    assert.ok(!through.includes(e));
    assert.equal(point(50)===e,true);
    for(const shape of [null,80]){
        bend(e,0,shape||0);tick();
        for(const query of [ray,touch,x=>pick(v(x,0,0)).pickedElement]){
            assert.equal(query(0)===e,false);
            assert.equal(query(.05)===e,true);
        }
    }
    assert.ok(calls.length>=14);
    for(const [x,y] of calls){
        assert.ok(x>=99.999&&x<=159);
        near(y,60);
    }
});

test('solid modifiers see edge samples while rendering keeps the deformed source boundary, UVs and vertex channels',()=>{
    for(const world of [false,true]){
        const {s,doc,e,tick}=board(world);
        doc.settings.extraVertexChannels=32;
        let invoked=0;
        function offset({ctx}){
            const draw=ctx.entries[0],verts=draw.vertices;
            const channel=s.call(ui+'DrawData','GetUv1',{ctx,entry:draw},[true]);
            invoked++;
            assert.equal(verts.size,16);
            assert.equal(channel.size,verts.size);
            for(let i=0;i<verts.size;i++){
                const v=s.buffers.get(verts,i),p=v.position;
                if(i===8)assert.equal(p.x,-2);
                // Adjust the shape and destroy the original UVs. Coverage
                // belongs to the source geometry, not the sampled texture.
                s.buffers.put(channel,i,q(p.x,p.y,2,3));
                p.x+=10;
                v.uv.x=7;
                s.buffers.put(verts,i,v);
            }
        }
        s.call(ui+'VisualElement','AddMeshModifier',e,[{$nativeDelegate:offset},false,5]);
        tick();
        assert.equal(invoked,1);
        const mesh=e.paint.nodes[0].parts[0].picture;
        const data=mesh.vertices,x=[],y=[];
        for(let i=0;i<data.length;i+=mesh.stride){
            x.push(data[i]);y.push(data[i+1]);
            assert.equal(data[i+6],7);
            const c=mesh.channels.uv1[i/mesh.stride];
            near(c.x,data[i]+90);near(c.y,60-data[i+1]);
            assert.equal(c.w,3);
        }
        near(Math.min(...x),-90);near(Math.max(...x),110);
        near(Math.min(...y),-60);near(Math.max(...y),60);
        let area=0;
        for(let i=0;i<mesh.indices.length;i+=3){
            const [a,b,c]=mesh.indices.slice(i,i+3);
            area+=Math.abs((x[a]-x[c])*(y[b]-y[c])-(x[b]-x[c])*(y[a]-y[c]))/2;
        }
        near(area,24000,1e-2);
    }
});
