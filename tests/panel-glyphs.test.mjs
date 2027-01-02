import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.';
function page(){
    const chars=' Wi?';
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelSelection:true,
        painter:true,panelMeshes:true,buffers:true,panelMetrics:true,worldText:true,typography:true,panelSurfaces:true,styleSheets:true,
        characters:chars,fonts:[{name:'Face',dynamic:true,rows:{},world:{
            material:{materialId:0,texture:'original',transparent:true,color:[1,1,1,1]},
            pixels:20,glyphs:[[null,[0,16,16,20,0,0,.5,0,0,1],[0,16,4,20,.5,0,.75,0,.5,1],null]],
            field:{texture:'field',size:20,padding:5,width:64,height:64,
                rects:[null,[5,5,16,20,0,16],[31,5,4,20,0,16],null]}
        },panelMetrics:{
            sample:20,scale:1,ascent:16,descent:-4,height:24,advances:[5,16.25,4,8,7.5,9]
        }}],toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
        root:{rect:[0,0,480,300],children:[{type:api+'Label',text:'WiW',rect:[0,0,190,75],
            panelFont:0,fontSize:20,padding:[3,4,5,6],align:0,whiteSpace:1}]}}}}]},[],{});
    const root=s.map[1].document.panel.root,e=root.children[0];
    const text=(key,...args)=>s.call(api+'TextElement',key,e,args);
    const selection=(key,...args)=>s.call(api+'ITextSelection',key,e,args);
    const pos=j=>selection('GetCursorPositionFromStringIndex',j);
    const tick=()=>s.tick(1/60);
    tick();
    selection('set_isSelectable',1);
    return {s,root,e,text,selection,pos,tick};
}

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' <> '+b);
const picture=e=>e.paint.nodes[0].parts[0].picture;
function style(s,e,k,v){s.call(api+'IStyle','set_'+k,e.style,[v])}
function shadow(offset=[4,-2],blurRadius=3){
    return {$type:api+'TextShadow',$struct:true,color:{r:.2,g:.4,b:.6,a:.75},
        offset:{x:offset[0],y:offset[1]},blurRadius};
}
test('panel glyphs keep their measured baselines and apply shadow offset before face coverage in a single draw',()=>{
    const {s,e,tick,pos}=page();
    const before=picture(e),cursor=pos(1);
    assert.equal(before.texture,'original');
    style(s,e,'textShadow',shadow());tick();
    const p=picture(e);
    assert.equal(p.texture,'field');assert.equal(p.glyphField,true);
    assert.equal(e.paint.nodes.length,1);
    assert.equal(p.stride,14);
    assert.equal(p.indices.length,2*3*6);
    assert.deepEqual({...pos(1)},{...cursor});
    const v=p.vertices,q=12*14;
    close(v[0]-v[q],4);close(v[1]-v[q+1],2);
    close(v[8],.2);close(v[9],.4);close(v[10],.6);close(v[11],.75);
    close(v[12],0);close(v[13],3/12);
    close(v[q+12],0);close(v[q+13],0);
    close(v[q]+5,before.vertices[0]);close(v[q+1]+5,before.vertices[1]);
    close(v[q+6],0);close(v[q+7],0);
    assert.ok(v.every(Number.isFinite));
    tick();assert.equal(picture(e),p);
    style(s,e,'textShadow',shadow([-8,16],1));tick();
    assert.notEqual(picture(e),p);const after=picture(e).vertices;
    close(after[0]-after[q],-8);close(after[1]-after[q+1],-16);close(after[13],1/12);
    style(s,e,'textShadow',shadow([0,0],0));tick();
    assert.equal(picture(e).indices.length,36);
    style(s,e,'textShadow',{...shadow(),color:{r:1,g:0,b:0,a:0}});tick();
    assert.equal(picture(e).texture,'original');
});

test('outlines follow animated font size, opacity and missing glyph fallback',()=>{
    const {s,e,tick,text}=page();
    style(s,e,'unityTextOutlineWidth',2);style(s,e,'unityTextOutlineColor',{r:.5,g:0,b:1,a:.6});
    style(s,e,'opacity',.5);tick();
    let p=picture(e);
    assert.equal(p.texture,'field');close(p.vertices[11],.6);
    close(p.vertices[12],2/12);close(p.vertices[13],0);
    close(e.paint.nodes[0].parts[0].color.a,.5);
    style(s,e,'fontSize',40);tick();p=picture(e);
    close(p.vertices[12],1/12);
    style(s,e,'textShadow',shadow([8,2],4));tick();
    p=picture(e);
    assert.equal(p.indices.length,54);close(p.vertices[13],2/12);
    text('set_text','W?');tick();
    assert.equal(e.node.ui.inkText,false);assert.equal(e.paint.nodes.length,0);
    text('set_text','W');tick();
    assert.equal(e.node.ui.inkText,true);assert.equal(picture(e).texture,'field');
});

test('glyph field parameters survive a custom mesh modifier without occupying public UV slots',()=>{
    const {s,e,tick}=page(),runs=[];
    style(s,e,'textShadow',shadow([7,3],2));
    const observe=({ctx})=>{
        for(const entry of ctx.entries){
            if(entry.renderType!==3)continue;
            runs.push([entry.vertices.size,entry.indices.size,entry.uv1.size]);
            for(let i=0;i<entry.vertices.size;i++){
                const v=s.buffers.get(entry.vertices,i);
                v.position.x+=10;
                s.buffers.put(entry.vertices,i,v);
            }
        }
    };
    tick();
    const before=picture(e);
    s.call(api+'VisualElement','AddMeshModifier',e,[{$nativeDelegate:observe},false,5]);
    tick();
    assert.deepEqual(runs,[[12,18,0],[12,18,0]]);
    const p=e.paint.nodes.map(n=>n.parts[0].picture).find(v=>v.glyphField);
    assert.ok(p);
    assert.equal(p.stride,14);
    assert.equal(p.indices.length,36);
    assert.equal(p.texture,'field');
    close(p.vertices[0],before.vertices[0]+10);
    close(p.vertices[13],2/12);
    close(p.vertices[12*14+13],0);
    assert.ok(p.indices.every(i=>i>=0&&i<24));
});

test('outlines and soft shadows stop within their glyph cell even on very small text',()=>{
    const {s,e,tick}=page();
    style(s,e,'unityTextOutlineWidth',40);
    style(s,e,'unityTextOutlineColor',{r:.5,g:0,b:1,a:.6});
    style(s,e,'textShadow',shadow([7,3],48));
    tick();
    const p=picture(e);
    assert.ok(p.glyphField);
    for(let i=12;i<p.vertices.length;i+=p.stride){
        const edge=p.vertices[i],blur=p.vertices[i+1];
        assert.ok(edge>=0&&blur>=0);
        // A 5-texel guard band and a 12-texel signed distance span.
        assert.ok(edge+blur/2<=(5-1)/12+1e-6);
    }
    assert.ok(p.vertices[13]>0);
    assert.ok(p.vertices[12*14+12]>0);
});
