import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function canvasPair(kind='UI.Image',authored=true){
    const quad=i=>({id:i,name:'Canvas '+i,ui:{canvas:true},rect:[-50,-50,100,100]});
    const image={id:3,name:'Panel',parent:1,kind,visible:true,rect:[0,0,80,40],
        ui:{ray:true},parts:[{mesh:'quad',texture:'Icon',color:[.8,.3,.2,1],transparent:true}]};
    if(authored)Object.assign(image,{paint:1,shader:'panelA'});
    const paint=i=>({materialId:i,name:'Ink '+i,shader:'Canvas'+i,color:[1,1,1,1],values:{'@Amount':.125*i}});
    const doc={v:1,mathVersion:67,graphicMeshes:true,mutableMeshes:[],canvasApi:true,ui:true,layout:true,
        nodes:[quad(1),quad(2),image],types:{},paints:{1:paint(1),2:paint(2)},
        spriteShaders:{Canvas1:{sprite:{shader:'panelA'}},Canvas2:{sprite:{shader:'panelB'}}},
        panelShaders:{panelA:{parameters:[]},panelB:{parameters:[]}}};
    const s=polyScene(doc,[],{}),node=s.map[3],ink=s.component(node,'UI.Graphic');
    const graphic=(name,...args)=>s.call('UI.Graphic',name,ink,args);
    const renderer=(name,...args)=>s.call('CanvasRenderer',name,s.component(node,'CanvasRenderer'),args);
    return {s,node,ink,graphic,renderer,other:s.visual.asset(doc.paints[2])};
}

for(const type of ['UI.Image','UI.RawImage'])test(type+' keeps graph, graphic tint and sprite texture independent',()=>{
    const {s,node,graphic,renderer,other}=canvasPair(type);
    const original=graphic('get_material');
    assert.equal(original.name,'Ink 1');
    assert.equal(renderer('GetMaterial',0),original);
    assert.equal(s.visual.property(node.paint,'Amount'),.125);
    graphic('set_material',other);
    assert.equal(graphic('get_materialForRendering'),other);
    s.tick(.016);
    assert.equal(renderer('GetMaterial',0),other);
    assert.equal(node.paint.view.shader,'panelB');
    assert.equal(s.visual.property(node.paint,'Amount'),.25);
    s.call('Material','SetFloat',other,['Amount',.45]);
    assert.equal(s.visual.property(node.paint,'Amount'),.45);
    assert(!original.users.has(node.paint));
    assert(other.users.has(node.paint));
    assert.equal(node.parts[0].texture,'Icon');
    assert.equal(node.parts[0].color.r,.8);
    renderer('SetMaterial',original,0);
    assert.equal(node.paint.view.shader,'panelA');
    assert.equal(graphic('get_material'),other);
    graphic('set_material',null);s.tick(.016);
    assert.equal(graphic('get_material'),graphic('get_defaultMaterial'));
    assert.equal(node.paint.view.shader,undefined);
    assert.equal(node.parts[0].texture,'Icon');
});

test('A graphic can acquire a graph after being instantiated without a material',()=>{
    const {s,node,graphic,other}=canvasPair('UI.Image',false);
    assert(!node.paint);
    graphic('set_material',other);s.tick(.016);
    assert.equal(node.paint.view.shader,'panelB');
    const instance=s.call('Object','Instantiate',null,[node.components.GameObject]);
    const copy=instance.$node;
    assert(copy.paint!==node.paint);
    assert(copy.ui.materials!==node.ui.materials);
    assert.equal(copy.paint.material,other);
    s.call('UI.Graphic','set_material',s.component(copy,'UI.Graphic'),[null]);s.tick(.016);
    assert.equal(node.paint.view.shader,'panelB');
    assert.equal(copy.paint.view.shader,undefined);
});
