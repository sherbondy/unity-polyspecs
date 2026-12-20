import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.';
function view(root,flags={},adapter={},program=[]){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],
        ui:true,panelSurfaces:true,styleSheets:true,clip:true,toolkit:{graphic:{mesh:'unit'},styleVersion:67},
        aspect:1.5,ortho:1,valueContracts:true,...flags,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:360,height:240,root}}}]},program,adapter);
    const panel=s.map[1].document.root;
    const set=(e,k,value)=>s.call(api+'IStyle','set_'+k,e.style,[value]);
    const get=(e,k)=>s.call(api+'IResolvedStyle','get_'+k,e.resolved,[]);
    const tick=()=>s.tick(1/60);
    tick();return {s,panel,set,get,tick};
}

const red=[1,0,0,1],green=[0,1,0,1],blue=[0,0,1,1],zero=[0,0,0,0];
const stop=(color,position,positionIsPercent=true)=>({color,position,positionIsPercent});
const gradient={angle:Math.PI/2,stops:[stop(red,0),stop(green,26,false),stop(blue,1)]};
const each=(b,f)=>{
    assert.equal(b.stride,12);
    assert.ok(b.indices.length>0&&b.indices.length%3===0);
    assert.ok(b.vertices.every(Number.isFinite));
    const v=b.vertices;
    const p=i=>v.slice(12*i,12*(i+1));
    let total=0;
    for(let t=0;t<b.indices.length;t+=3){
        const [a,c,d]=b.indices.slice(t,t+3).map(p);
        const area=(a[0]-c[0])*(d[1]-c[1])-(a[1]-c[1])*(d[0]-c[0]);
        assert.ok(area>0,'inconsistent or missing face');
        total+=area/2;
        f?.(a,c,d);
    }
    return total;
};
function close(a,b,tol=1e-4){assert.ok(Math.abs(a-b)<tol,a+' != '+b)}
const swatch=(extra={},flags={})=>view({rect:[0,0,100,50],...extra},flags);

test('Linear stops follow panel pixels through reflow without an atlas or extra draw per stop',()=>{
    const {panel:e,tick,set,get}=view({rect:[0,0,360,240],children:[{rect:[0,0,100,50],gradient}]});
    const child=e.children[0],part=child.node.parts[0];
    const verify=(w,h)=>{
        assert.equal(child.node.parts.length,1);
        const area=each(part.picture,(...points)=>{
            for(const p of points){
                const x=p[0]+w/2;
                if(x<26){close(p[8],1-x/26);close(p[9],x/26);close(p[10],0)}
                else{close(p[8],0);close(p[9],(w-x)/(w-26));close(p[10],(x-26)/(w-26))}
            }
        });
        close(area,w*h);
    };
    verify(100,50);
    const prior=part.picture;
    set(child,'opacity',.4);tick();
    assert.equal(part.picture,prior);
    close(part.color.a,.4);
    set(child,'width',220);tick();
    assert.notEqual(part.picture,prior);verify(220,50);
    const current=get(child,'backgroundImage');
    assert.equal(current.gradient.stops[1].position,26);
    assert.equal(current.gradient.stops[1].positionIsPercent,0);
    set(child,'backgroundImage',{$type:api+'Background',$struct:true});
    tick();
    assert.equal(part.picture,null);
    set(child,'backgroundImage',{$style:true,keyword:1});tick();
    verify(220,50);
});

test('A gradient has sharp joins, rounded corners, tint, and a distinct border',()=>{
    const {panel}=swatch({gradient:{angle:0,stops:[stop(red,.4),stop(green,.4)]},
        tint:[.5,.25,1,1],borderTopLeftRadius:18,borderLeftWidth:3,borderLeftColor:blue});
    const [part,rim]=panel.node.parts;
    const colors=new Set();
    const area=each(part.picture,(...ps)=>{
        assert.ok(ps.every(p=>p[8]===ps[0][8]&&p[9]===ps[0][9]));
        colors.add(ps[0].slice(8).join(','));
    });
    assert.ok(area<360*240&&area>360*240-100);
    assert.deepEqual([...colors].sort(),['0,0.25,0,1','0.5,0,0,1']);
    assert.ok(each(rim.picture)>0);
});
test('Radial geometry covers the panel once, including an off-panel focus and clipped outer stops',()=>{
    for(const position of [[.5,.5],[.25,.67],[1,1],[-.4,.5],[.15,1.15]])for(const shape of [0,1])for(let size=0;size<4;size++){
        const {panel}=swatch({gradient:{type:1,position,shape,size,stops:[stop(red,0),stop(green,.32),stop(blue,.32),stop(red,1)]}});
        const area=each(panel.node.parts[0].picture,(...points)=>{
            for(const p of points){
                assert.ok(Math.abs(p[0])<180.001&&Math.abs(p[1])<120.001);
                close(p[8]+p[9]+p[10],1);
            }
        });
        close(area,360*240,.001);
    }
});
test('Opaque box shadows exclude the element or its inset hole, including negative offsets',()=>{
    for(const inset of [false,true])for(const dx of [-12,0,6])for(const dy of [-7,9]){
        const {panel}=swatch({boxShadow:{color:blue,offset:[dx,dy],inset}});
        const area=each(panel.node.parts[1].picture,(...points)=>{
            const mid=[0,1].map(i=>points.reduce((n,p)=>n+p[i],0)/3);
            assert.equal(Math.abs(mid[0])<180&&Math.abs(mid[1])<120,inset);
        });
        close(area,360*240-(360-Math.abs(dx))*(240-Math.abs(dy)));
    }
});
test('A blurred inset follows the rounded inner border and remains finite on narrow elements',()=>{
    const {panel,s,set,tick}=view({rect:[0,0,360,240],children:[{rect:[0,0,21,48],borderTopLeftRadius:10,borderTopWidth:3,
        boxShadow:{color:blue,inset:true,offset:[-3,7],spreadRadius:2,blurRadius:14}}]});
    const e=panel.children[0],shadow=e.node.parts[1];
    let soft=false;
    const area=each(shadow.picture,(...points)=>{
        for(const p of points){
            if(p[11]>0&&p[11]<1)soft=true;
            assert.ok(p[1]<=21.0001);
        }
    });
    assert.ok(soft&&area<21*45);
    set(e,'boxShadow',s.toolkit.surfaces.shadow());
    tick();assert.equal(e.node.parts.length,1);
});

test('Explicit zero traps descendants in a stacking context while auto lets them cross siblings',()=>{
    const high={name:'tip',zIndex:8,rect:[0,0,100,50]};
    const {panel,set,get,tick}=view({rect:[0,0,360,240],children:[
        {name:'parent',rect:[0,0,100,50],children:[high]},
        {name:'front',rect:[0,0,100,50],zIndex:2},
        {name:'back',rect:[0,0,100,50],zIndex:-2}]});
    const [parent,front,back]=panel.children,[tip]=parent.children;
    const order=()=>[parent,front,back,tip].sort((a,b)=>a.node.ui.order-b.node.ui.order).map(e=>e.name);
    assert.deepEqual(order(),['back','parent','front','tip']);
    assert.equal(get(parent,'zIndex').keyword,2);
    set(parent,'zIndex',0);tick();
    assert.deepEqual(order(),['back','parent','tip','front']);
    assert.equal(get(parent,'zIndex').keyword,0);
    set(parent,'zIndex',{$style:true,keyword:2});tick();
    assert.deepEqual(order(),['back','parent','front','tip']);
});

test('Variable tokens inside a gradient inherit from a parent and class removal clears the cascade',()=>{
    const degrees=x=>[3,x,5],pct=x=>[3,x,2],px=x=>[3,x,1];
    const comma=[11],value={name:'Theme',type:api+'StyleSheet',fields:{
        rules:[{parts:[[0,':root']],specificity:1,index:0},{parts:[[0,'.banner']],specificity:10,index:1}],
        declarations:[{$vars:{'--start':[[4,blue]],'--end':[[4,green]]}},
            {$plan:[
                ['backgroundImage',[[10,3,[degrees(90),comma,[8,'--start'],px(15),comma,
                    [4,red],comma,[8,'--end'],pct(100)]]]],
                ['boxShadow',[px(2),px(1),px(7),px(0),[4,[0,0,0,.4]]]],
                ['zIndex',[[2,5]]],['letterSpacing',[px(3)]]
            ]}]
    }};
    const {s,get,panel,tick}=view({name:'Board',rect:[0,0,360,240],sheets:[{$asset:0}],children:[
        {rect:[0,0,90,50],name:'header',classes:['banner'],gradient,styleBase:{backgroundImage:{}}}
    ]},{assets:[value]});
    const e=panel.children[0];
    const g=get(e,'backgroundImage').gradient;
    close(g.angle,Math.PI/2);
    const list=s.toolkit.surfaces.resolve(g,90);
    close(list[0].t,1/6);close(list[1].t,7/12);
    assert.deepEqual([...list[0].c],blue);assert.deepEqual([...list[2].c],green);
    assert.equal(get(e,'boxShadow').blurRadius,7);
    assert.equal(get(e,'letterSpacing'),3);assert.equal(get(e,'zIndex').value,5);
    s.call(api+'VisualElement','RemoveFromClassList',e,['banner']);tick();
    assert.equal(get(e,'zIndex').keyword,2);
    assert.equal(e.node.parts[0].picture,null);
    assert.equal(e.node.parts.length,1);
});
test('Shadow animation channels write individual axes without mutating the source declaration',()=>{
    const shadow={color:green,offset:[-3,7],blurRadius:5};
    const {panel,s,tick,get}=view({rect:[0,0,360,240],children:[{rect:[0,0,90,50],name:'status',boxShadow:shadow}]},
        {panelClips:[],curves:true});
    const e=panel.children[0],before=e.node.parts[1].picture;
    const drive=k=>s.toolkit.clips.channel(s.map[1],'#status/BoxShadow.'+k);
    assert.equal(drive('offset.y')(),7);
    drive('color.r')(.5);drive('offset.y')(2);drive('blurRadius')(8);drive('spreadRadius')(1);
    tick();
    assert.notEqual(e.node.parts[1].picture,before);
    const x=get(e,'boxShadow');
    assert.deepEqual([x.offset.x,x.offset.y,x.color.r,x.color.g,x.blurRadius,x.spreadRadius],[-3,2,.5,1,8,1]);
    assert.deepEqual(shadow.offset,[-3,7]);assert.deepEqual(shadow.color,[0,1,0,1]);
});
test('Panel captions use the declared face and re-space the signed glyphs before falling back on missing characters',()=>{
    const characters=' ?ATo',metrics=[10,12,String.fromCharCode(...[5,7,9,10,7].map(v=>v+48)),{To:-1}];
    const glyphs=Array.from(characters,(c,i)=>c===' '?[0,0,0,0,0,0,0,0,0,0]:[0,7,5,8,i/5,0,(i+1)/5,0,i/5,1]);
    const face=name=>({name,fontSize:10,lineHeight:12,ascent:8,dynamic:true,rows:{10:[metrics]},world:{
        glyphs:[glyphs],names:[name],line:[10,10,12,8],pixels:10,
        material:{name:'Font '+name,materialId:name==='Round'?1:0,texture:name,transparent:true,color:[1,1,1,1]}}});
    const {panel,s,set,get,tick}=view({rect:[0,0,360,240],children:[{name:'Title',type:api+'Label',rect:[0,0,120,28],
        text:'To',panelFont:1,fontSize:10,align:3}]},{fonts:[face('Regular'),face('Round')],characters,
        typography:true,worldText:true,mutableMeshes:[],legacyFont:0,painter:true});
    const [label]=panel.children;
    const glyph=()=>label.paint.nodes[0].parts[0];
    assert.equal(label.node.ui.inkText,true);
    assert.equal(get(label,'unityFontDefinition').font.name,'Round');
    assert.equal(glyph().texture,'Round');
    const distance=()=>glyph().picture.vertices[48]-glyph().picture.vertices[0];
    const start=distance();set(label,'letterSpacing',4);tick();close(distance(),start+4);
    set(label,'unityFontDefinition',s.toolkit.surfaces.font(s.typography.fonts[0]));tick();
    assert.equal(glyph().texture,'Regular');
    s.call(api+'TextElement','set_text',label,['To…']);tick();
    assert.equal(label.node.ui.inkText,false);assert.equal(label.paint.nodes.length,0);
});
test('TextCore panel assets keep their identity when the public source file is absent',()=>{
    const {s,panel,get,set,tick}=view({rect:[0,0,360,240],children:[
        {name:'Static',type:api+'Label',rect:[0,0,120,28],text:'To',panelFontAsset:{$asset:0}},
        {name:'Theme',type:api+'Label',rect:[0,30,120,28],text:'To',panelFontAsset:{$asset:0}}
    ]},{assets:[{type:'TextCore.Text.FontAsset',name:'Display',fields:{}}]});
    const [a,b]=panel.children;
    const value=()=>get(a,'unityFontDefinition');
    assert.equal(value().font,null);
    assert.equal(value().fontAsset?.name,'Display');
    assert.equal(value().fontAsset.$type,'TextCore.Text.FontAsset');
    assert.equal(value().fontAsset,get(b,'unityFontDefinition').fontAsset);
    assert.equal(value().fontAsset.sourceFontFile??null,null);
    const face=value().fontAsset;
    set(b,'unityFontDefinition',s.toolkit.surfaces.font(null,face));tick();
    assert.equal(get(b,'unityFontDefinition').fontAsset,face);
});
