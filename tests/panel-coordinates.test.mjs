import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),api='UIElements.';
const length=(value,unit=0)=>({value,unit});
function close(got,expected){
    for(const k in expected)assert(Math.abs(got[k]-expected[k])<.0001,k+' '+got[k]+' vs '+expected[k]);
}
function setup(extra={},plan){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,xr:{hands:true},
        styleSheets:true,toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,valueContracts:true,
        assets:[{name:'sample',type:api+'StyleSheet',fields:{imports:[],declarations:[{$plan:plan}],
            rules:[{index:0,specificity:101,parts:[[0,'#Key']]}]}}],
        nodes:[{id:1,name:'Board',document:{enabled:true,layout:{width:600,height:400,
            root:{name:'Root',rect:[0,0,600,400],children:[{name:'Card',rect:[100,70,360,260],children:[
                {name:'Key',type:api+'Button',rect:[120,60,100,50],...extra}
            ]}]}}}}]},[]);
    const root=s.map[1].document.root,parent=root.children[0],key=parent.children[0];
    const call=(t,m,x,...args)=>s.call(api+t,m,x,args);
    if(plan)call('VisualElementStyleSheetSet','Add',call('VisualElement','get_styleSheets',root),s.decode({$asset:0}));
    const tick=(dt=1/60)=>s.tick(dt),set=(k,v,e=key)=>call('IStyle','set_'+k,e.style,v);
    const project=(p,element=key)=>call('VisualElementExtensions','LocalToWorld',null,element,p);
    const unproject=(p,element=key)=>call('VisualElementExtensions','WorldToLocal',null,element,p);
    const pick=(x,y)=>call('IPanel','Pick',root.panel,{x,y});
    const origin=(x,y,z=0)=>call('TransformOrigin','.ctor',null,x,y,z);
    const resolved=(e=key)=>call('IResolvedStyle','get_transformOrigin',e.resolved);
    tick();return {s,root,key,parent,call,tick,set,project,unproject,pick,origin,resolved};
}

test('TransformOrigin has Unity value semantics for Length, keyword, hashing and reset',()=>{
    const {call,s,key,origin,set,tick,resolved}=setup();
    const value=call('TransformOrigin','Initial',null),o='TransformOrigin',st='StyleTransformOrigin';
    assert.equal(call(o,'ToString',value),'50% 50% 0');
    assert.equal(call(o,'GetHashCode',value),-1083178994);
    const style=call(st,'op_Implicit',null,value);
    assert.equal(call(st,'GetHashCode',style),-525331018);
    const read=()=>call('IStyle','get_transformOrigin',key.style);
    assert.equal(read().keyword,1);
    close(resolved(),{x:50,y:25,z:0});
    const copy=call(o,'get_y',value);
    copy.value=15;
    assert.equal(call(o,'get_y',value).value,50);
    const a=origin(length(18),length(10,1),-1);
    assert.equal(call(o,'ToString',a),'18px 10% -1');
    assert.equal(call(o,'op_Inequality',null,value,a),1);
    call(st,'set_value',style,a);set('transformOrigin',style);tick();
    close(resolved(),{x:18,y:5,z:-1});
    assert.equal(call(st,'Equals',read(),style),1);
    const clear=s.call(api+st,'op_Implicit',null,[1],null,api+'StyleKeyword');
    assert.equal(call(st,'ToString',clear),'Null');
    assert.equal(call(o,'Equals',call(st,'get_value',clear),value),1);
    set('transformOrigin',clear);tick();
    close(resolved(),{x:50,y:25,z:0});
    assert.equal(call(st,'Equals',read(),clear),1);
});

test('Clockwise rotation about an edge moves both the drawn button and its pick region',()=>{
    const {call,key,tick,set,project,unproject,pick,origin,s}=setup();
    set('transformOrigin',origin(length(0),length(0)));
    set('rotate',90);
    tick();
    const layout=call('VisualElement','get_layout',key);
    close(layout,{x:120,y:60,width:100,height:50});
    close(project({x:0,y:0}),{x:220,y:130});
    close(project({x:100,y:50}),{x:170,y:230});
    close(unproject({x:195,y:180}),{x:50,y:25});
    close(call('VisualElement','get_worldBound',key),{x:170,y:130,width:50,height:100});
    close(call('VisualElement','get_localBound',key),{x:70,y:60,width:50,height:100});
    close(project({x:10,y:5,width:5,height:15}),{x:200,y:140,width:15,height:5});
    assert.equal(pick(195,180)===key,true);
    assert.equal(pick(280,142)===key,false);
    const p=s.world(key.node).p;
    s.spatial.update({slot:2,mode:1,ray:[p.x,p.y,p.z-1,0,0,1],x:.5,y:.5,held:false});
    tick();
    assert.equal(s.ui.slots[2].hover===key.node.control,true);
    set('rotate',45);tick();
    const box=call('VisualElement','get_worldBound',key);
    assert.equal(pick(box.x+1,box.y+1)===key,false);
    set('scale',M.v(0,2,1));tick();
    assert.equal(pick(220,130)===key,false);
});

test('Mixed ancestor scales, mirrors and rotation keep panel, parent and ray coordinates consistent',()=>{
    const {call,s,key,parent,tick,set,project,unproject,pick}=setup();
    set('rotate',40,parent);
    set('scale',M.v(-1.3,1.7,1),parent);
    set('rotate',-28);
    set('scale',M.v(.64,1.55,1));
    set('translate',{x:length(10,1),y:length(-17),z:0});
    tick();
    for(const local of [{x:8,y:12},{x:25,y:25},{x:63,y:32},{x:90,y:42}]){
        const p=project(local);
        close(unproject(p),local);
        close(call('VisualElementExtensions','ChangeCoordinatesTo',null,key,parent,local),unproject(p,parent));
        const pixel=s.project(key.node,M.v(local.x-50,25-local.y));
        const plane=s.project(key.panel.draw,pixel,true);
        close(p,{x:300+plane.x,y:200-plane.y});
        assert.equal(pick(p.x,p.y)===key,true);
    }
});

test('USS transform-origin keywords and percentages respond to resizing and transitions',()=>{
    const {key,tick,set,origin,resolved}=setup({transition:{keys:['transform-origin'],times:[1],delays:[0],easing:['Linear']}},
        [['transformOrigin',[[7,'bottom'],[7,'right']]]]);
    close(resolved(),{x:100,y:50,z:0});
    set('width',160);tick();
    close(resolved(),{x:160,y:50,z:0});
    tick();tick();
    set('transformOrigin',origin(length(0,1),length(50,1),16));
    tick(.5);
    close(resolved(),{x:80,y:37.5,z:8});
    tick(.5);
    close(resolved(),{x:0,y:25,z:16});
    assert.equal(key.bounds.width,160);
});


test('Length and StyleLength preserve unit, keyword, boxed hash and resolved pixel measurements',()=>{
    const {s,key,call,set,tick}=setup(),l='Length',st='StyleLength';
    const make=(name,...args)=>call(l,name,null,...args),wrap=x=>call(st,'op_Implicit',null,x);
    const auto=make('Auto'),none=make('None'),half=make('Percent',50);
    assert.equal(call(l,'IsAuto',auto),1);
    assert.equal(call(l,'IsNone',auto),0);
    assert.equal(call(l,'IsNone',none),1);
    assert.equal(call(l,'Equals',none,make('op_Implicit',NaN)),1);
    assert.equal(call(l,'GetHashCode',half),-911736831);
    assert.equal(call(st,'GetHashCode',wrap(half)),-1182269043);
    assert.equal(call(st,'GetHashCode',wrap(auto)),792);
    assert.equal(call(st,'GetHashCode',wrap(none)),1188);
    assert.equal(call(l,'get_value',make('Pixels',9e7)),8388608);
    for(const [v,str] of [[make('Pixels',0),'0'],[make('Percent',0),'0%'],[make('Pixels',1.1),'1.1px'],
        [make('Pixels',.00000251),'2.51E-06px'],[half,'50%'],[auto,'auto'],[none,'none']])
        assert.equal(call(l,'ToString',v),str);
    const w=wrap(half);
    assert.equal(call(st,'get_keyword',w),0);
    call(st,'set_keyword',w,4);
    assert.equal(call(st,'ToString',w),'Initial');
    assert.equal(call(st,'get_value',w).value,0);
    call(st,'set_value',w,half);
    set('width',w);set('height',wrap(make('Pixels',77)));set('left',wrap(make('Percent',10)));tick();
    const style=(k,resolved)=>call(resolved?'IResolvedStyle':'IStyle','get_'+k,resolved?key.resolved:key.style);
    assert.equal(style('width',true),180);
    assert.equal(style('height',true),77);
    assert.equal(style('left',true),36);
    assert.equal(style('width',false).value.unit,1);
    assert.equal(style('width',false).value.value,50);
    call(l,'set_unit',half,0);
    assert.equal(style('width',false).value.unit,1);
    assert.equal(call(l,'op_Equality',null,half,make('Pixels',50)),1);
    const clear=s.call(api+st,'op_Implicit',null,[1],null,api+'StyleKeyword');
    set('width',clear);tick();
    assert.equal(style('width',false).keyword,1);
    assert.equal(style('width',true),100);
});
