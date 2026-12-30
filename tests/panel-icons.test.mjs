import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const api='UIElements.',M=polyMath();
function scene(){
    const table=[];
    const assets=[{type:api+'StyleSheet',name:'Icons',fields:{
        declarations:[{$vars:{'--unity-image':[[6,{$asset:1},{$asset:2}]]}}],
        rules:[{index:0,specificity:11,parts:[[0,'.map']]}]
    }},{type:'Texture2D',name:'Map',fields:{width:24,height:16}},{type:'Sprite',name:'Pin',fields:{}}];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelIcons:true,
        panelSurfaces:true,styleSheets:true,assets,xr:{hands:true},toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],sheets:[{$asset:0}],children:[{
                type:api+'Button',name:'Saved',text:'Saved',classes:['unity-button','unity-button--with-icon'],
                rect:[300,20,110,40],buttonIcon:{$asset:1},children:[
                    {type:api+'Image',classes:['unity-button__image'],sourceImage:{$asset:1},rect:[0,0,24,16]},
                    {type:api+'TextElement',text:'Saved',rect:[24,0,80,40]}
                ]}]}}}}]},table);
    const root=s.map[1].document.panel.root;
    const call=(kind,key,receiver,...args)=>s.call(api+kind,key,receiver,args);
    const button=(e,key,...args)=>call('Button',key,e,...args);
    const tick=()=>s.tick(1/60);
    const map=s.decode({$asset:1}),pin=s.decode({$asset:2});
    const bg=call('Background','FromTexture2D',null,map);
    const fn=f=>({id:table.push(f)-1});
    const hit=(e,held)=>{
        const w=s.world(e.node),p=s.project(e.node,M.v(0,0),false);
        const dir=M.rotate(w.q,M.v(0,0,1)),origin=M.sub(p,M.scale(dir,.4));
        s.spatial.update({slot:2,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(dir)]});
        tick();
    };
    tick();
    return {s,root,saved:root.children[0],call,button,tick,map,pin,bg,fn,hit};
}

test('Button(Background, Action) keeps its Clickable and targets child content through a tracked pointer',()=>{
    const {root,call,button,tick,map,bg,fn,hit}=scene();
    let clicks=0;
    const e=button(null,'.ctor',bg,fn(()=>clicks++));
    Object.assign(e.style,{width:125,height:64,position:1,left:10,top:15});
    call('VisualElement','Add',root,e);
    tick();
    const [image,title]=e.children;
    assert.equal(image.image,map);
    assert.ok(e.classes.has('unity-button--with-icon-only'));
    assert.equal(button(e,'get_iconImage').texture,map);
    const clone=button(e,'get_iconImage');
    clone.texture=null;
    assert.equal(button(e,'get_iconImage').texture,map);
    hit(e,true);hit(e,false);
    button(e,'set_text','Next');
    assert.equal(e.text,'');
    assert.equal(title.text,'Next');
    assert.ok(!e.classes.has('unity-button--with-icon-only'));
    tick();hit(e,true);hit(e,false);
    assert.equal(clicks,2);
});

test('A measured button reuses its image and title and removes just those children on clear',()=>{
    const {saved:e,call,button,map,pin,bg,tick}=scene();
    const [image,title]=e.children;
    const extra=call('VisualElement','.ctor',null);
    call('VisualElement','Insert',e,0,extra);
    assert.equal(button(e,'get_iconImage').texture,map);
    assert.equal(e.text,'');
    button(e,'set_iconImage',call('Background','FromSprite',null,pin));
    assert.equal(call('Image','get_sprite',image),pin);
    assert.equal(e.children[2]===title,true);
    button(e,'set_text','Map');
    call('TextElement','set_text',title,'Resume');
    assert.equal(button(e,'get_text'),'Map');
    const empty=call('Background','FromTexture2D',null,null);
    button(e,'set_iconImage',empty);
    button(e,'set_iconImage',empty);
    tick();
    assert.equal(image.parent===null,true);
    assert.equal(title.parent===null,true);
    assert.equal(e.children.length,1);
    assert.equal(e.children[0]===extra,true);
    assert.equal(button(e,'get_text'),'Resume');
    assert.equal(e.text,'Resume');
    button(e,'set_iconImage',bg);
    assert.equal(e.children.length,3);
    assert.equal(e.children[1]===image,false);
});

test('Inline icons take precedence over --unity-image until cleared and follow sheet changes afterwards',()=>{
    const {root,call,button,map,pin,tick}=scene();
    const e=button(null,'.ctor');
    button(e,'set_text','Map');
    call('VisualElement','AddToClassList',e,'map');
    call('VisualElement','Add',root,e);
    tick();
    const image=e.children[0];
    assert.equal(e.children.length,2);
    assert.equal(image.image,map);
    assert.equal(call('Background','IsEmpty',button(e,'get_iconImage')),1);
    button(e,'set_iconImage',call('Background','FromSprite',null,pin));
    tick();
    assert.equal(image.image,pin);
    button(e,'set_iconImage',call('Background','FromTexture2D',null,null));
    assert.equal(image.image,map);
    call('VisualElement','RemoveFromClassList',e,'map');
    tick();
    assert.equal(e.children.length,0);
    assert.equal(button(e,'get_text'),'Map');
    assert.equal(e.text,'Map');
});
