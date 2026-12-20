import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const ui='UIElements.',base=ui+'AbstractProgressBar',M=polyMath();
function example(sheet=false){
    const visual='unity-progress-bar__';
    const raw=(name,properties={})=>({classes:[visual+name],rect:[0,0,360,25],...properties});
    const labels=[{name:'Status',type:ui+'Label',rect:[5,0,80,25],text:'Ready'}];
    if(sheet)labels.unshift(raw('container',{name:'unity-progress-bar',children:[raw('background',{children:[
        raw('progress',{background:[.2,.8,.1,1]}),raw('title-container',{children:[raw('title',{type:ui+'Label'})]})
    ]})]}));
    const s=polyScene({v:1,aspect:1.6,ortho:1,scale:100,ui:true,valueContracts:true,
        toolkit:{graphic:{mesh:'unit'}},origin:[0,0,0],rotation:[0,0,0,1],
        nodes:[{id:1,document:{enabled:true,layout:{width:600,height:320,
            root:{rect:[0,0,600,320],children:[{type:ui+'ProgressBar',name:'Health',rect:[20,30,360,25],title:'10%',
                value:30,low:20,high:120,children:labels}]}}}}]},[]);
    const bar=s.map[1].document.root.children[0],tick=()=>s.tick(1/30);
    const q=(kind,cls,name=null)=>s.call(ui+'UQueryExtensions','Q',null,[bar,name,cls&&visual+cls],ui+kind);
    const field=(name,...args)=>s.call(base,name,bar,args);
    tick();
    return {s,bar,q,field,tick};
}
for(const sheet of [true,false])test('Progress bar keeps authored labels and a single '+(sheet?'captured':'constructed')+' fill hierarchy',()=>{
    const {s,bar,q,field,tick}=example(sheet);
    const label=q('Label',null,'Status'),title=q('Label','title'),fill=q('VisualElement','progress');
    assert.equal(bar.children.length,2);
    assert.equal(bar.children[1],label);assert.equal(label.text,'Ready');
    assert.equal(title.text,'10%');assert.equal(fill.parent,q('VisualElement','background'));
    assert.ok(Math.abs(fill.bounds.width-35.8)<.01);
    field('set_value',70);field('set_title','Halfway');
    s.call(ui+'TextElement','set_text',label,['Steady']);
    s.call(ui+'IStyle','set_backgroundColor',fill.style,[s.call(ui+'StyleColor','.ctor',null,[M.color(.3,.2,.5,1)],null,'Color')]);
    tick();
    assert.equal(field('get_title'),'Halfway');assert.equal(title.text,'Halfway');
    assert.equal(label.text,'Steady');assert.equal(fill.bounds.width,179);
    assert.ok(Math.abs(fill.node.parts[0].color.r-.3)<.001);
    field('SetValueWithoutNotify',-42);tick();
    assert.equal(field('get_value'),-42);assert.equal(fill.bounds.width,0);
    field('set_highValue',20);tick();
    assert.equal(fill.bounds.width,358);
    s.call(ui+'TextElement','set_text',title,['Done']);
    assert.equal(field('get_title'),'Done');
});
