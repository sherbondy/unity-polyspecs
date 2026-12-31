import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const api='UIElements.',M=polyMath(),t=api+'VisualElement';
const rule=(specificity,parts,props)=>({specificity,parts,props});
function asset(name,list,imports=[]){
    return {name,type:api+'StyleSheet',fields:{imports:imports.map(i=>({$asset:i})),
        declarations:list.map(x=>x.props),
        rules:list.map(({specificity,parts},index)=>({index,specificity,parts}))}};
}
function panel(){
    const assets=[
        asset('common',[rule(11,[[0,'.caption']],{opacity:.75,fontSize:18})]),
        asset('dawn',[
            rule(101,[[0,'#Board']],{backgroundColor:[.1,.2,.3,1],color:[.53,.66,.84,1]}),
            rule(111,[[0,'#Board'],[1,'.rack']],{backgroundColor:[1,.5,.5,1]}),
            rule(112,[[0,'#Board'],[2,'Button','.caption']],{fontSize:35,backgroundColor:[.1,.4,.6,1]}),
            rule(112,[[0,'#Board'],[2,'Button',':hover']],{backgroundColor:[.2,.5,.6,1]}),
            rule(112,[[0,'#Board'],[2,'Button',':active']],{backgroundColor:[.9,.7,.6,1]}),
            rule(122,[[0,'#Board'],[2,'.caption','Button',':disabled']],{opacity:.5}),
            rule(121,[[0,'#Board'],[2,'.caption','.done']],{color:[.2,.75,.5,1]})
        ],[0]),
        asset('day',[
            rule(111,[[0,'#Board'],[2,'.rack']],{backgroundColor:[.72,.82,.8,1]}),
            rule(111,[[0,'#Board'],[2,'.caption']],{backgroundColor:[1,1,1,1]}),
            rule(111,[[0,'#Board'],[2,':focus']],{color:[0,0,0,1]})
        ])
    ];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,styleSheets:true,
        toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1.6,ortho:1,assets,
        nodes:[{id:1,name:'Desk',document:{enabled:true,layout:{width:500,height:220,
            root:{name:'Board',rect:[0,0,500,220],children:[
                {name:'Panel',classes:['rack'],rect:[30,34,330,120],children:[
                    {type:api+'Button',name:'Go',text:'Go',classes:['caption'],fontSize:25,inline:['fontSize'],rect:[12,18,240,75]}
                ]}
            ]}}}}]},[]);
    const root=s.map[1].document.root,target=root.children[0],button=target.children[0];
    const set=s.call(t,'get_styleSheets',root,[]);
    const sheets=(name,...args)=>s.call(api+'VisualElementStyleSheetSet',name,set,args);
    const tick=()=>s.tick(1/60);
    function point(held){
        const p=s.world(button.node).p;
        s.spatial.update({slot:2,mode:1,x:.5,y:.5,held,strength:+held,ray:[p.x,p.y,p.z-1,0,0,1]});
        tick();
    }
    const [base,dawn,day]=assets.map((_,i)=>s.decode({$asset:i}));
    tick();
    return {s,base,dawn,day,root,target,button,set,sheets,tick,point};
}
test('style sets respect names, types, imported rules, combinators, inline values and scope',()=>{
    const {s,dawn,day,root,target,button,set,sheets,tick}=panel();
    sheets('Add',dawn);sheets('Add',dawn);tick();
    assert.equal(sheets('get_count'),1);assert.equal(sheets('get_Item',0),dawn);
    assert.equal(sheets('Equals',s.call(t,'get_styleSheets',root,[])),1);
    assert.equal(sheets('Contains',day),0);
    assert.equal(target.node.parts[0].color.r,1);
    assert.equal(button.node.label.size,25);
    assert.equal(button.node.label.color.r,.53);
    assert.equal(button.node.parts[0].color.a,.75);
    sheets('Insert',0,day);tick();
    assert.equal(target.node.parts[0].color.r,1);
    assert.equal(sheets('Remove',day),1);
    assert.equal(sheets('Remove',day),0);
    sheets('Add',day);tick();
    assert.equal(target.node.parts[0].color.r,.72);
    assert.equal(button.node.parts[0].color.r,.1);
    s.call(t,'EnableInClassList',button,['done',1]);tick();
    assert.equal(button.node.label.color.g,.75);
    s.call(api+'IStyle','set_color',button.style,[M.color(1,.43,.47,1)]);tick();
    assert.equal(button.node.label.color.g,.43);
    sheets('Clear');tick();
    assert.equal(target.node.parts[0].color.a,0);
    assert.equal(button.node.label.color.g,.43);
    assert.equal(button.node.parts[0].color.a,1);
});
test('USS state selectors track real hand entry, press, focus, tracking loss and disable',()=>{
    const {s,dawn,day,button,sheets,tick,point}=panel();
    sheets('Add',dawn);sheets('Add',day);tick();
    const tint=()=>button.node.parts[0].color;
    assert.equal(tint().r,.1);
    point(false);assert.equal(tint().r,.2);
    point(true);assert.equal(tint().r,.9);
    point(false);assert.equal(tint().r,.2);assert.equal(button.node.label.color.r,0);
    s.spatial.update({slot:2,cancel:true});tick();assert.equal(tint().r,.1);
    s.call(t,'SetEnabled',button,[0]);tick();
    assert.equal(tint().a,.5);
    assert.equal(button.node.label.color.r,.53);
});

test('Hover and class selectors interpolate styles, yield to script overrides, and remove temporary overrides',()=>{
    const {s,button,dawn,sheets,point,tick}=panel();
    const props=dawn.declarations[2];
    Object.assign(props,{
        transitionProperty:['background-color'],
        transitionDuration:[{time:200,unit:1}],transitionDelay:[{time:0,unit:0}],
        transitionTimingFunction:['Linear']});
    sheets('Add',dawn);tick();
    const read=()=>s.call(api+'IResolvedStyle','get_backgroundColor',button.resolved,[]);
    const change=(name,...args)=>s.call(t,name,button,args);
    s.tick(.3);
    assert.equal(read().r,.1);
    point(false);s.tick(.1);
    assert(Math.abs(read().r-.15)<.02);
    s.tick(.2);
    assert.equal(read().r,.2);
    assert(!Object.hasOwn(button.style,'backgroundColor'));
    change('AddToClassList','done');
    s.tick(.1);
    assert.equal(button.style.color.g,.75);
    point(true);s.tick(.08);
    const mid=read().r;
    assert(mid>.2&&mid<.9);
    s.call(api+'IStyle','set_backgroundColor',button.style,[M.color(1,0,0,1)]);
    point(false);s.tick(.4);
    assert.equal(read().r,1);
    assert(Object.hasOwn(button.style,'backgroundColor'));
    s.call(api+'IStyle','set_backgroundColor',button.style,[{$style:true,keyword:1}]);
    s.tick(.4);
    assert.equal(read().r,.2);
    assert(!Object.hasOwn(button.style,'backgroundColor'));
});

test('Large cascades preserve rule order across name, class, type, state and import buckets',()=>{
    const {s,base,dawn,day,root,target,button,sheets,tick}=panel();
    // Same rank exercises source order, including multiple rules in the
    // same sheet whose only distinguishing condition is an ancestor.
    const list=[
        [[0,'#Go']],[[0,'.caption']],[[0,'Button']],[[0,':enabled']],
        [[0,'.rack'],[1,'Button','.caption']],[[0,'#Board'],[2,'#Go']],
        [[0,'.untouched']],[[0,':disabled']],[[0,'.dynamic']],
        [[0,'#Go',':disabled']],[[0,'#Go'],[2,'.caption']],[[0,'#Board'],[2,'.other']]
    ];
    function reset(sheet,offset){
        sheet.rules=list.map((parts,index)=>({specificity:11,index,parts}));
        sheet.declarations=list.map((_,i)=>({opacity:(offset+i)/100}));
    }
    reset(base,10);reset(dawn,30);reset(day,60);
    const change=(name,...args)=>{s.call(t,name,button,args);tick()};
    const opacity=n=>assert.equal(button.skin.opacity,n/100);
    sheets('Add',dawn);tick();
    opacity(35);
    change('AddToClassList','dynamic');opacity(38);
    change('SetEnabled',false);opacity(39);
    change('AddToClassList','other');opacity(41);
    sheets('Add',day);tick();opacity(71);
    change('RemoveFromClassList','other');opacity(69);
    change('set_name','Go2');opacity(68);
    change('RemoveFromClassList','dynamic');opacity(67);
    change('SetEnabled',true);opacity(64);
    s.call(t,'RemoveFromClassList',target,['rack']);tick();opacity(63);
    s.call(t,'set_name',root,['Other']);tick();opacity(63);
    sheets('Remove',day);tick();opacity(33);
});

test('Only pseudo states consulted by the branch invalidate its selector cache',()=>{
    const {s,dawn,root,target,button,sheets,point,tick}=panel();
    sheets('Add',dawn);tick();
    const before=[root.styleRevision,target.styleRevision];
    point(false);
    assert.deepEqual([root.styleRevision,target.styleRevision],before);
    assert.equal(button.node.parts[0].color.r,.2);
    point(true);
    assert.equal(button.node.parts[0].color.r,.9);
    assert.deepEqual([root.styleRevision,target.styleRevision],before);
    s.call(t,'SetEnabled',root,[0]);tick();
    assert.equal(button.node.parts[0].color.a,.5);
    s.call(t,'SetEnabled',root,[1]);tick();
    assert.equal(button.node.parts[0].color.a,.75);
});

test('A new descendant selector sees a hovered ancestor and its later exit',()=>{
    const {s,root,dawn,day,button,sheets,tick,point}=panel();
    day.rules[0].parts=[[0,'#Board',':hover'],[2,'.nested-watch']];
    day.rules[0].specificity=220;
    day.declarations[0]={opacity:.25};
    sheets('Add',dawn);sheets('Add',day);tick();
    point(false);
    const before=root.styleRevision;
    s.call(t,'AddToClassList',button,['nested-watch']);tick();
    assert.equal(button.node.parts[0].color.a,.25);
    assert.equal(root.styleRevision,before);
    s.spatial.update({slot:2,cancel:true});tick();
    assert.equal(button.node.parts[0].color.a,.75);
    point(true);
    assert.equal(button.node.parts[0].color.a,.25);
});

test('the concrete 6.7 inline style overrides the editor text mode interface defaults',()=>{
    const {s,button,tick}=panel();
    const inline=s.call(t,'get_style',button,[]);
    const resolved=s.call(t,'get_resolvedStyle',button,[]);
    const key='unityEditorTextRenderingMode';
    const mode=()=>s.call(api+'IStyle','get_'+key,inline,[]);
    const read=()=>s.call(api+'IResolvedStyle','get_'+key,resolved,[]);
    const set=(value,keyword=0)=>s.call(api+'IStyle','set_'+key,inline,[{$style:true,keyword,value}]);
    assert.equal(mode().keyword,1);
    assert.equal(read(),0);
    set(1);tick();
    assert.equal(mode().value,1);
    assert.equal(mode().keyword,0);
    assert.equal(read(),1);
    set(0,1);tick();
    assert.equal(mode().keyword,1);
    assert.equal(read(),0);
});

test('a generated clip has runtime ownership and a bundled style asset stays protected',()=>{
    const {s,tick}=panel();
    const clip=s.call(api+'UIAnimationClip','.ctor',null,[]);
    const destroy=x=>s.call('Object','Destroy',null,[x]);
    assert.throws(()=>destroy({$asset:true,$type:api+'UIAnimationClip'}),/bundled/);
    destroy(clip);tick();
    assert.ok(clip.$dead);
    assert.doesNotThrow(()=>destroy(clip));
});
