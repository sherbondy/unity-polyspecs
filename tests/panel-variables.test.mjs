import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.',ve=api+'VisualElement',id=api+'CustomStyleProperty`1',cs=api+'ICustomStyle';
const keyword=x=>[1,x],n=x=>[2,x],px=x=>[3,x,1],pct=x=>[3,x,2];
const use=(name,...fallback)=>[8,'--'+name,...(fallback.length?[fallback]:[])];
const token=(name,item)=>['--'+name,[item]];
function app(){
    const table=[];
    const vars=(...items)=>({$vars:Object.fromEntries(items)});
    const asset={name:'Palette',type:api+'StyleSheet',fields:{
        declarations:[
            vars(token('size',px(24)),token('tint',[4,[.125,.25,.5,1]]),token('enabled',keyword('true'))),
            vars(token('a',use('b')),token('b',use('a')),token('choice',[7,'row-reverse']),['--sides',[px(12),px(32)]]),
            {...vars(token('counter',n(6)),token('color',use('tint')),token('font',use('absent',use('size',px(19)))),
                token('visible',use('enabled')),token('text',[9,'Bay']),token('pixels',px(17)),
                token('anchor',pct(63)),token('zero',n(0)),token('missing',use('empty'))),
                $plan:[
                    ['fontSize',[use('font')]],['color',[use('color')]],
                    ['margin',[use('sides')]],['flexDirection',[use('choice')],{rowreverse:3}],
                    ['width',[use('a',pct(40))]],['height',[use('unknown',px(26))]],
                    ['transition',[ [7,'margin-left'],use('duration',[3,300,4]),[7,'ease-in'] ],{easein:'EaseIn'}]
                ]},
            vars(token('size',px(32)),token('tint',[4,[1,.75,.5,1]]),token('enabled',keyword('false'))),
            vars(token('counter',n(2)),token('size',px(38))),
        ],
        rules:[':root','.bay','#Dock','.bay.fall','#Dock.hot'].map((p,index)=>({
            index,specificity:[11,11,101,21,111][index],parts:[[0,...p.split(/(?=\.)/)]]
        }))
    }};
    const s=polyScene({v:1,ui:true,managedText:true,valueContracts:true,styleSheets:true,origin:[0,0,0],rotation:[0,0,0,1],scale:100,aspect:1.5,ortho:1,
        toolkit:{graphic:{mesh:'unit'}},assets:[asset],nodes:[{id:1,document:{enabled:true,layout:{
            width:540,height:320,root:{name:'Board',rect:[0,0,540,320],children:[
                {name:'Bay',classes:['bay'],rect:[0,0,400,260],children:[
                    {name:'Dock',type:api+'Label',text:'Hello',rect:[0,0,130,28],children:[
                        {name:'Letter',rect:[0,0,44,26]}
                    ]}
                ]}
            ]}
        }}}]},table);
    const root=s.map[1].document.root,bay=root.children[0],dock=bay.children[0],letter=dock.children[0];
    const invoke=(e,method,...args)=>s.call(ve,method,e,args);
    const attach=()=>s.call(api+'VisualElementStyleSheetSet','Add',invoke(root,'get_styleSheets'),[s.decode({$asset:0})]);
    const detach=()=>s.call(api+'VisualElementStyleSheetSet','Remove',invoke(root,'get_styleSheets'),[s.decode({$asset:0})]);
    const tick=()=>s.tick(1/60);
    const property=(name,type)=>s.call(id,'.ctor',null,[name],type);
    function read(e,key,type,enumValues){
        const x=invoke(e,'get_customStyle'),p=property('--'+key,type),dst={value:'previous'};
        const ok=s.call(cs,'TryGetValue',x,[p,s.ref(dst,'value')],type,id,enumValues);
        return [ok,dst.value];
    }
    function on(e,k,f,trickle=false){
        const handler={id:table.push((r,args)=>f(...args))-1,args:1};
        s.call(api+'CallbackEventHandler','RegisterCallback',e,[handler,+trickle],api+k+'Event',api+'EventCallback`1');
    }
    return {s,root,bay,dock,letter,invoke,attach,detach,tick,read,on,property};
}

test('variables follow matching selectors and imports while custom values stay local',()=>{
    const {s,bay,dock,letter,invoke,attach,detach,tick,read}=app();
    attach();tick();
    assert.equal(dock.skin.fontSize,24);
    assert.equal(dock.skin.flexDirection,3);
    assert.deepEqual([dock.skin.marginLeft,dock.skin.marginTop,dock.skin.marginRight,dock.skin.marginBottom],[32,12,32,12]);
    assert.equal(dock.skin.width.value,40);
    assert.equal(dock.skin.width.unit,1);
    assert.equal(dock.skin.height,26);
    assert.equal(dock.skin.color.r,.125);
    assert.equal(dock.skin.transitionDuration[0].time,300);
    assert.equal(dock.skin.transitionTimingFunction[0],'EaseIn');
    assert.equal(letter.skin.color.r,.125);
    assert.deepEqual(read(dock,'visible','System.Boolean'),[1,1]);
    assert.deepEqual(read(dock,'zero','System.Int32'),[1,0]);
    assert.deepEqual(read(dock,'counter','System.Single'),[1,6]);
    assert.deepEqual(read(dock,'counter','System.Int32'),[1,6]);
    assert.deepEqual(read(dock,'text','System.String'),[1,'Bay']);
    assert.deepEqual(read(letter,'text','System.String'),[0,null]);
    assert.deepEqual(read(dock,'missing','System.Int32'),[0,0]);
    assert.equal(read(dock,'color','Color')[1].b,.5);
    assert.equal(read(dock,'anchor',api+'Length')[1].unit,1);
    assert.equal(read(dock,'pixels',api+'Length')[1].value,17);
    assert.equal(read(bay,'choice',api+'StyleEnum`1',{rowreverse:3})[1].value,3);

    invoke(bay,'AddToClassList','fall');tick();
    assert.equal(dock.skin.fontSize,32);
    assert.equal(dock.skin.color.r,1);
    assert.deepEqual(read(dock,'visible','System.Boolean'),[1,0]);
    invoke(dock,'AddToClassList','hot');tick();
    assert.equal(dock.skin.fontSize,38);
    assert.deepEqual(read(dock,'counter','System.Single'),[1,2]);
    detach();tick();
    assert.equal(dock.skin.fontSize,undefined);
    assert.deepEqual(read(dock,'counter','System.Int32'),[0,0]);
    assert.equal(s.exceptionCount,0);
});

test('a style callback sees its own computed value and can update a direct child',()=>{
    const {s,root,bay,dock,letter,invoke,attach,detach,tick,read,on}=app(),events=[];
    on(root,'CustomStyleResolved',e=>events.push(e.target.name),true);
    on(dock,'CustomStyleResolved',e=>{
        assert.equal(e.target,dock);
        assert.equal(e.currentTarget,dock);
        const view=s.call(api+'CustomStyleResolvedEvent','get_customStyle',e,[]);
        assert.equal(view,invoke(dock,'get_customStyle'));
        const tint=read(dock,'color','Color')[1];
        events.push(tint.r);
        s.call(api+'IStyle','set_color',letter.style,[tint]);
    });
    attach();tick();tick();
    assert.deepEqual(events,['Board',.125]);
    invoke(bay,'AddToClassList','fall');tick();tick();
    assert.equal(letter.style.color.r,1);
    assert.deepEqual(events,['Board',.125,1]);
    invoke(bay,'RemoveFromHierarchy');tick();
    assert.deepEqual(events,['Board',.125,1]);
    invoke(root,'Add',bay);tick();tick();
    assert.deepEqual(events,['Board',.125,1,1]);
    detach();tick();
    assert.deepEqual(events,['Board',.125,1,1,'Board',0]);
    assert.equal(s.exceptionCount,0);
});

test('panel events keep their target and panel identity through subtree moves',()=>{
    const {s,root,bay,dock,letter,on,invoke}=app(),seen=[];
    for(const e of [root,dock,letter]){
        on(e,'AttachToPanel',evt=>{
            assert.equal(evt.target,e);
            assert.equal(evt.destinationPanel,root.panel);
            assert.equal(evt.originPanel,null);
            seen.push('+'+e.name);
        },e===root);
        on(e,'DetachFromPanel',evt=>{
            assert.equal(evt.target,e);
            assert.equal(evt.destinationPanel,null);
            assert.equal(evt.originPanel,root.panel);
            seen.push('-'+e.name);
        },e===root);
    }
    invoke(dock,'RemoveFromHierarchy');
    assert.equal(dock.panel,null);
    invoke(bay,'Add',dock);
    assert.deepEqual(seen,['-Dock','-Letter','+Dock','+Letter']);
    assert.equal(s.exceptionCount,0);
});

test('custom keys compare names and closed generic types independently',()=>{
    const {s,property}=app(),a=property('--a','Color'),b=property('--a','Color'),c=property('--a','System.Int32');
    assert.throws(()=>property('a','Color'));
    assert.equal(s.call(id,'get_name',a,[]),'--a');
    assert.equal(s.call(id,'Equals',a,[b],'Color'),1);
    assert.equal(s.call(id,'Equals',a,[c],'Color'),0);
    assert.equal(s.call(id,'op_Equality',null,[a,b],'Color'),1);
    assert.equal(s.call(id,'op_Inequality',null,[a,property('--b','Color')],'Color'),1);
    assert.equal(s.call(id,'GetHashCode',a,[]),s.call('System.Object','GetHashCode','--a',[]));
});

test('Adding an observer does not reskin the panel, and both listeners see the next change',()=>{
    const {root,bay,dock,letter,invoke,attach,tick,on}=app(),seen=[];
    on(root,'CustomStyleResolved',()=>seen.push('root'));
    on(dock,'CustomStyleResolved',()=>seen.push('A'));
    attach();tick();tick();
    assert.deepEqual(seen,['root','A']);
    const revision=[root,dock,letter].map(e=>e.styleRevision);
    on(root,'CustomStyleResolved',()=>seen.push('newRoot'));
    on(dock,'CustomStyleResolved',()=>seen.push('B'));
    root.panel.dirty=true;
    tick();
    assert.deepEqual(seen,['root','A']);
    assert.deepEqual([root,dock,letter].map(e=>e.styleRevision),revision);
    invoke(bay,'AddToClassList','fall');tick();tick();
    assert.deepEqual(seen,['root','A','A','B']);
});
