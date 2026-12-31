import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
const renderer='UIElements.PanelRenderer',el='UIElements.VisualElement',asset='UIElements.VisualTreeAsset';
const reference='UIElements.VisualElementReference',path='UIElements.AuthoringIdPath',table='UIElements.VisualElementAssetReferenceTable';
const rendererSettings='UIElements.PanelSettings',panelType='UIElements.IPanel';
const theme=n=>({$type:'UIElements.ThemeStyleSheet',rules:[],name:n});
function components(titled='Go'){
    return [21,31].map((n,i)=>({name:'card',rect:[160*i,20,150,100],authoringPath:[n],children:[
        {name:titled,type:'UIElements.Button',rect:[5,5,80,60],authoringPath:[n,87]}
    ]}));
}
function scene(active=true){
    const methods=[],root={name:'window',rect:[0,0,360,240],authoringPath:[0],children:components()};
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,
        toolkit:{graphic:{mesh:'unit'},authoring:true},xr:{hands:true},aspect:1.5,ortho:1,styleSheets:true,
        nodes:[{id:1,name:'Window',active,kind:renderer,document:{renderer:true,enabled:true,settings:{$type:rendererSettings,
            extraVertexChannels:32,themeStyleSheet:theme('Light')},asset:{$type:asset,layout:{width:360,height:240,root}}}}]},methods);
    const c=s.map[1].document,call=s.call,doit=(name,...args)=>call(renderer,name,c,args);
    const tick=()=>s.tick(1/60);
    const fn=f=>({id:methods.push((r,args)=>f(...args))-1,args:1});
    const id=(...ids)=>call(path,'.ctor',null,[ids]);
    const next=()=>({$type:asset,layout:{width:420,height:280,root:{...root,name:'second',children:components('Play')}}});
    const ref=(...ids)=>call(reference,'.ctor',null,[c,id(...ids)]);
    const run=(v,k,...args)=>call(reference,k,v,args);
    return {s,c,call,doit,tick,fn,id,next,ref,run};
}
test('PanelRenderer is the Renderer, reload callbacks retain version and root on enable',()=>{
    const {s,c,call,doit,fn,tick}=scene();
    const changes=[],handle=fn((object,root,version)=>changes.push([object===c,root===c.root,version]));
    assert.equal(call('Component','GetComponent',c,[],renderer),c);
    assert.equal(call('Component','GetComponent',c,[],'Renderer'),c);
    assert.equal(doit('FindPanelRenderer',c.root.children[1].children[0]),c);
    doit('RegisterUIReloadCallback',handle);
    const first=c.root;
    assert.deepEqual(changes,[[true,true,2]]);
    call('Renderer','set_enabled',c,[0]);tick();
    assert.equal(call(el,'get_panel',first,[]),null);
    assert(!c.panel.shown);
    call('Renderer','set_enabled',c,[1]);tick();
    assert.equal(first,c.root);
    assert.deepEqual(changes,[[true,true,2],[true,true,2]]);
    doit('UnregisterUIReloadCallback',handle);
    s.enable(c.$node,false);s.enable(c.$node,true);tick();
    assert.equal(changes.length,2);
});
test('inactive authored panels delay callbacks and unsubscribe the last matching delegate',()=>{
    const {s,c,call,fn,tick}=scene(false);
    const callbacks=[],handle=fn((...a)=>callbacks.push(a.length));
    const listen=name=>call(renderer,name,c,[handle],null,renderer+'+UIReloadCallback');
    listen('RegisterUIReloadCallback');listen('RegisterUIReloadCallback');listen('UnregisterUIReloadCallback');
    assert.deepEqual(callbacks,[]);
    s.enable(c.$node,true);tick();
    assert.deepEqual(callbacks,[2]);
    assert.throws(()=>call(renderer,'RegisterUIReloadCallback',c,[null]),/callback/);
});
test('UXML references distinguish sibling templates with identical child IDs and unload before reload',()=>{
    const {c,doit,run,ref,id,call,fn,next,tick}=scene();
    const a=ref(21,87),b=ref(31,87),seen=[],root=c.root;
    const resolve=fn(e=>seen.push('+'+e.parent.raw.authoringPath+' '+e.name));
    const unload=fn(e=>seen.push('-'+e.parent.raw.authoringPath+' '+e.name));
    run(a,'RegisterReferenceResolvedCallback',resolve);
    run(a,'RegisterReferenceUnloadedCallback',unload);
    run(b,'RegisterReferenceResolvedCallback',resolve);
    const version=fn((c,element,n)=>seen.push('v'+n));
    doit('RegisterUIReloadCallback',version);
    assert.deepEqual(seen,['+21 Go','+31 Go','v2']);
    run(b,'UnregisterReferenceResolvedCallback',resolve);
    const old=c.asset;
    doit('set_visualTreeAsset',old);tick();
    assert.equal(seen.length,3);
    doit('set_visualTreeAsset',next());tick();
    assert.deepEqual(seen.slice(3),['-21 Go','+21 Play','v3']);
    assert.equal(doit('FindPanelRenderer',root),null);
    assert.equal(call(el,'get_resourcesReleased',root,[]),1);
    assert.equal(c.panel.width,420);
    run(a,'SetReference',c,id(31,87));
    assert.deepEqual(seen.slice(-2),['-21 Play','+31 Play']);
    run(a,'Dispose');doit('set_visualTreeAsset',null);tick();
    assert.deepEqual(seen.slice(-2),['-31 Play','v4']);
    assert.equal(c.root.children.length,0);
});
test('VisualTreeAsset clones have independent out tables with typed lookup and root-relative paths',()=>{
    const {s,c,call,id}=scene(),a=call(el,'.ctor',null,[]),b=call(el,'.ctor',null,[]);
    const out=[],write=i=>s.ref(out,i);
    call(asset,'CloneTree',c.asset,[a,write(0)]);
    call(asset,'CloneTree',c.asset,[b,write(1)]);
    assert.notEqual(out[0],out[1]);
    for(let i=0;i<2;i++){
        const get=(p,t=el)=>call(table,'TryGetReference',out[i],[p,write(2)],t);
        assert.equal(get(id(0)),1);assert.equal(out[2],i===0?a:b);
        assert.equal(get(id(31,87),'UIElements.Button'),1);assert.equal(out[2],(i===0?a:b).children[1].children[0]);
        assert.equal(get(id(31,87),'UIElements.Toggle'),0);assert.equal(out[2],null);
        assert.equal(get(id(31,42)),0);
        const parent=call(table,'get_root',out[i],[]);
        assert.equal(call(table+'+DocumentNode','TryGetChild',parent,[21,write(3)]),1);
        assert.equal(call(table,'TryGetReference',out[i],[out[3],id(87),write(4)],el),1);
        assert.equal(out[4],(i===0?a:b).children[0].children[0]);
    }
    call(table,'Dispose',out[0],[]);
    assert.equal(call(table,'TryGetReference',out[0],[id(0),write(2)],el),0);
});
test('AuthoringIdPath handles empty, root and repeated IDs, spans and boxed equality',()=>{
    const {call,id}=scene();
    const pathValue=id(3,-12,4),same=id(3,-12,4);
    assert.equal(call(path,'Equals',pathValue,[same]),1);
    assert.equal(call(path,'Equals',pathValue,[id(3,-12)]),0);
    assert.equal(call(path,'Equals',id(0),[id()]),0);
    assert.equal(call(path,'ToString',pathValue,[]),'AuthoringIdPath [3,-12,4]');
    assert.equal(call(path,'GetHashCode',pathValue,[]),call(path,'GetHashCode',same,[]));
    assert.equal(call(path,'Equals',pathValue,[{$box:true,value:same}]),1);
    assert.deepEqual(Array.from(call(path,'get_path',pathValue,[]).values),[3,-12,4]);
    assert.throws(()=>call(path,'.ctor',null,[null]),/pathIds/);
});
test('pick order, theme replacement and per-panel vertex channel overrides',()=>{
    const {c,doit,call,tick}=scene(),settings=doit('get_panelSettings');
    const api=(n,...args)=>call(panelType,n,c.panel,args);
    assert.equal(api('get_extraVertexChannels'),32);
    api('set_extraVertexChannels',0);assert.equal(api('get_extraVertexChannels'),0);
    const alternate=theme('Dusk');
    call(rendererSettings,'set_themeStyleSheet',settings,[alternate]);tick();
    assert.equal(c.root.sheets[0],alternate);assert(!c.root.sheets.some(i=>i.name==='Light'));
    assert.equal(api('get_contextType'),0);
    const all=['stale'],leaf=c.root.children[0].children[0];
    const top=api('PickAll',{x:24,y:40},all);
    assert.equal(top,leaf);assert.equal(all[0],leaf);assert(!all.includes('stale'));
    assert.equal(api('Pick',{x:24,y:40}),top);
    assert.equal(api('Pick',{x:-50,y:0}),null);
    const x=c.root;
    call(el,'ReleaseResources',x,[]);tick();
    assert.notEqual(x,c.root);assert.equal(c.version,3);
});

// Use the emitted triangles for coverage tests. Getters alone cannot
// detect a square background sticking out through a rounded outline.
function styleLab(){
    const calls=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,styleSheets:true,
        toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1,ortho:1,spans:true,scheduling:true,numbers:true,
        i64:true,managedText:true,textConversion:true,valueContracts:true,
        civilTime:{cultures:{'':{name:'',numbers:{}}},current:''},
        nodes:[{id:1,document:{enabled:true,layout:{width:144,height:144,root:{rect:[0,0,144,144]}}}}]},calls);
    const root=s.map[1].document.root;
    const add=(kind=el,parent=root)=>{
        const e=s.call(kind,'.ctor',null,[]);
        s.call(el,'Add',parent,[e]);return e;
    };
    const css=(e,k,a)=>s.call('UIElements.IStyle','set_'+k,e.style,[a]);
    const resolved=(e,k)=>s.call('UIElements.IResolvedStyle','get_'+k,e.resolved,[]);
    const frame=()=>s.tick(1/60);
    return {s,root,add,css,resolved,frame};
}
function meshSample(batch,x,y){
    if(!batch)return null;
    const {vertices:v,indices:d,stride:k}=batch;
    const cross=(i,j,u,z)=>(v[j]-v[i])*(z-v[i+1])-(v[j+1]-v[i+1])*(u-v[i]);
    for(let a=0;a<d.length;a+=3){
        const i=d[a]*k,j=d[a+1]*k,p=d[a+2]*k;
        assert(cross(i,j,v[p],v[p+1])<0);
        if(cross(i,j,x,y)<=1e-6&&cross(j,p,x,y)<=1e-6&&cross(p,i,x,y)<=1e-6)
            return k===12?Array.from(v.slice(i+8,i+12)):true;
    }
    return null;
}
test('rounded edges preserve four side colors, widths, transparent corners and tint through a resize',()=>{
    const {add,css,resolved,frame}=styleLab(),e=add();
    const sides=['Top','Right','Bottom','Left'],corners=['TopLeft','TopRight','BottomRight','BottomLeft'];
    const colors=[[1,0,0,1],[0,1,0,.5],[0,0,1,1],[1,1,0,1]];
    css(e,'width',120);css(e,'height',80);
    for(let i=0;i<4;i++){
        const [r,g,b,a]=colors[i];
        css(e,'border'+sides[i]+'Width',3+i);
        css(e,'border'+sides[i]+'Color',{r,g,b,a});
        css(e,'border'+corners[i]+'Radius',{unit:1,value:10});
    }
    frame();
    const [base,outline]=e.node.parts;
    // Unity 6.7 returns the numeric USS value in IResolvedStyle. Its
    // renderer still applies the percentage to the current box.
    assert.equal(resolved(e,'borderTopRightRadius'),10);
    assert.equal(resolved(e,'borderLeftWidth'),6);
    assert.equal(resolved(e,'borderRightColor').a,.5);
    assert.equal(meshSample(base.picture,-59,39),null);
    assert.equal(meshSample(base.picture,0,0),true);
    const edge=(x,y)=>meshSample(outline.picture,x,y);
    assert.deepEqual(edge(0,38),colors[0]);assert.deepEqual(edge(57,0),colors[1]);
    assert.deepEqual(edge(0,-36),colors[2]);assert.deepEqual(edge(-55,0),colors[3]);
    assert.equal(edge(0,36),null);assert.equal(edge(55,0),null);
    assert.equal(edge(0,-34),null);assert.equal(edge(-53,0),null);
    assert.equal(edge(59,39),null);
    const mesh=base.picture;
    css(e,'opacity',.75);frame();
    assert.equal(base.picture,mesh);assert.equal(e.node.parts[1].color.a,.75);
    css(e,'width',80);frame();
    assert.notEqual(base.picture,mesh);assert.equal(resolved(e,'borderTopRightRadius'),10);
    for(const field of [...corners.map(k=>'border'+k+'Radius'),...sides.map(k=>'border'+k+'Width')])
        css(e,field,{$style:true,keyword:1});
    frame();assert.equal(e.node.parts.length,1);assert.equal(e.node.parts[0].picture,null);
});
test('flex basis takes precedence over width and can wrap rows in either direction',()=>{
    const {add,root,css,resolved,frame}=styleLab();
    css(root,'flexDirection',2);css(root,'flexWrap',1);css(root,'alignItems',1);
    const a=add(),b=add(),c=add();
    for(const e of [a,b,c]){
        css(e,'width',10);css(e,'flexBasis',{unit:1,value:50});css(e,'height',18);
    }
    frame();
    assert.equal(resolved(a,'width'),72);assert.equal(resolved(a,'flexBasis').value,72);
    assert.equal(b.bounds.x,72);assert.equal(c.bounds.y,18);
    css(root,'flexWrap',2);frame();
    assert(c.bounds.y<a.bounds.y);
    css(root,'flexWrap',0);frame();
    assert.equal(b.bounds.y,c.bounds.y);
});
test('TextElement accepts spans, UTF-8 slices, arrays, builders, culture-aware numbers and buffer reservations',()=>{
    const {s,add,frame}=styleLab(),e=add('UIElements.Label');
    const call=(name,param,...args)=>s.call('UIElements.TextElement',name,e,args,null,'System.'+param);
    call('EnsureTextCapacity','Int32',66);
    const buffer=e.scratch;
    assert.equal(buffer.length,66);
    call('SetText','Char[]',[60,65,0xd83e,0xdd6f,62],1,3);assert.equal(e.text,'A🥯');
    call('SetText','ReadOnlySpan`1',{$struct:true,first:1,length:2,values:[21,86,87,88]});assert.equal(e.text,'VW');
    call('SetText','ReadOnlySpan`1',{$struct:true,source:'return',first:1,length:4});assert.equal(e.text,'etur');
    const bytes=Array.from(new TextEncoder().encode('!春 🥯?'));
    call('SetTextUtf8','ReadOnlySpan`1',{$struct:true,values:bytes,first:1,length:bytes.length-2});
    assert.equal(e.text,'春 🥯');
    call('SetText','Text.StringBuilder',{text:'Counter'});assert.equal(e.text,'Counter');
    call('SetText','Int32',-342);assert.equal(e.text,'-342');
    call('SetText','Single',1234.5,'N2');assert.equal(e.text,'1,234.50');
    frame();assert.equal(e.node.label.text,'1,234.50');assert.equal(e.scratch,buffer);
    assert.throws(()=>call('SetText','Char[]',[65],0,2),/range/);
    assert.throws(()=>call('EnsureTextCapacity','Int32',-1),/capacity/);
    call('SetText','Text.StringBuilder',null);assert.equal(e.text,'');
});
test('shadows are value types and outline, opacity, wrap and shadow offset reach Lens text independently',()=>{
    const {s,add,css,frame,resolved}=styleLab(),e=add('UIElements.Label');
    const type='UIElements.TextShadow',v=s.call(type,'.ctor',null,[]);
    v.offset={x:3,y:-4};v.blurRadius=1.2;v.color={r:.9,g:.25,b:0,a:.5};
    const boxed=s.call('UIElements.StyleTextShadow','op_Implicit',null,[v],null,type);
    css(e,'whiteSpace',1);css(e,'textShadow',boxed);css(e,'opacity',.5);
    css(e,'unityTextOutlineColor',{r:0,g:0,b:1,a:.75});css(e,'unityTextOutlineWidth',3);
    v.blurRadius=0;frame();
    const actual=resolved(e,'textShadow');
    assert.equal(actual.blurRadius,1.2);
    assert.equal(s.call(type,'op_Equality',null,[v,actual]),0);
    assert.deepEqual(Array.from(e.node.label.appearance),[1,3,0,0,1,.375,3,-4,.9,.25,0,.25,1.2]);
});

test('USS resolves inherited shadows and outlines after variable substitution and respects local overrides',()=>{
    const {s,root,add,css,frame,resolved}=styleLab(),parent=add(),child=add('UIElements.Label',parent);
    parent.classes.add('heading');
    const shade=[.75,.5,.25,.5],vars={'--ink':[[4,shade]],'--depth':[[3,-3,1]]};
    const plan=[['textShadow',[[8,'--ink'],[2,0],[8,'--depth'],[3,2,1]]],
        ['unityTextOutline',[[3,1.5,1],[8,'--ink']]],['whiteSpace',[[7,'no-wrap']],{nowrap:1}]];
    const sheet={rules:[{index:0,specificity:11,parts:[[0,'.heading']]}],declarations:[{$vars:vars,$plan:plan}]};
    const change=(op)=>s.call('UIElements.VisualElementStyleSheetSet',op,root.styleSet,[sheet]);
    change('Add');frame();
    const expected=[1,1.5,...shade,0,-3,...shade,2];
    assert.deepEqual(Array.from(child.node.label.appearance),expected);
    assert.equal(resolved(child,'textShadow').offset.y,-3);
    assert.equal(resolved(child,'textShadow').$struct,true);
    assert.equal(resolved(child,'unityTextOutlineWidth'),1.5);
    css(child,'unityTextOutlineColor',{r:0,g:0,b:.75,a:1});
    plan[0]=['textShadow',[[3,2,1],[2,3],[7,'red',[1,0,0,1]]]];
    change('Remove');change('Add');frame();
    assert.deepEqual(Array.from(child.node.label.appearance),[1,1.5,0,0,.75,1,2,3,1,0,0,1,0]);
    change('Remove');frame();
    assert.equal(resolved(child,'textShadow').color.a,0);
    assert.equal(resolved(child,'unityTextOutlineWidth'),0);
});

test('layout-only invalidations reuse selector matches, while hierarchy, theme and classes invalidate descendants',()=>{
    const {s,root,add,css,frame,resolved}=styleLab(),first=add(),second=add(),parent=add(el,first),child=add('UIElements.Label',parent);
    first.classes.add('record');second.classes.add('other');child.classes.add('title');
    let reads=0;
    const base={rules:[{parts:[[0,'.record'],[2,'.title']],index:0,specificity:20},
            {parts:[[0,'.card'],[2,'.title']],index:1,specificity:20},
            {parts:[[0,'.title',':disabled']],index:2,specificity:21}],
        get declarations(){reads++;return [{fontSize:23},{fontSize:18},{fontSize:28}]}};
    const toggle=(op)=>s.call('UIElements.VisualElementStyleSheetSet',op,root.styleSet,[base]);
    const visual=(n,op,...args)=>s.call(el,op,n,args);
    toggle('Add');css(first,'color',{r:.25,g:.25,b:.25,a:1});
    frame();assert.equal(resolved(child,'fontSize'),23);assert.equal(resolved(child,'color').r,.25);
    const n=reads;
    for(let i=0;i<12;i++){
        css(parent,'width',40+i);visual(child,'MarkDirtyRepaint');frame();
        assert.equal(resolved(child,'fontSize'),23);
    }
    assert.equal(reads,n);
    css(first,'color',{r:.75,g:0,b:0,a:1});frame();assert.equal(resolved(child,'color').r,.75);
    visual(first,'RemoveFromClassList','record');visual(first,'AddToClassList','card');
    frame();assert.equal(resolved(child,'fontSize'),18);
    visual(parent,'SetEnabled',0);frame();assert.equal(resolved(child,'fontSize'),28);
    visual(parent,'SetEnabled',1);frame();assert.equal(resolved(child,'fontSize'),18);
    visual(second,'Add',parent);frame();assert.notEqual(resolved(child,'fontSize'),18);
    visual(second,'AddToClassList','record');frame();assert.equal(resolved(child,'fontSize'),23);
    toggle('Remove');frame();assert.notEqual(resolved(child,'fontSize'),23);
    toggle('Add');frame();assert.equal(resolved(child,'fontSize'),23);
    visual(child,'ClearClassList');frame();assert.notEqual(resolved(child,'fontSize'),23);
});
