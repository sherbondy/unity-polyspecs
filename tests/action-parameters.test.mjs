import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const primitive='InputSystem.Utilities.PrimitiveValue';
const extensions='InputSystem.InputActionRebindingExtensions';
function input(doc={}){
    const scene=polyScene({v:1,nodes:[],input:[],inputValues:true,numbers:true,civilTime:true,decimal:true,
        guids:true,valueContracts:true,rebind:true,actionParameters:true,bindingDetails:true,...doc},[]);
    const value=(name,x,arg,param,generic)=>scene.actions.call(primitive,name,x,
        arg===undefined?[]:[arg],generic,null,param);
    return {scene,value,make:(n,type='Single')=>value('op_Implicit',null,n,'System.'+type)};
}

test('Input values preserve the supplied numeric type through boxing, conversion and default values',()=>{
    const {scene,value,make}=input();
    const samples=[['Boolean',0],['Char',65],['SByte',-128],['Byte',255],['Int16',-32768],['UInt16',65535],
        ['Int32',-2147483648],['UInt32',4294967295],['Int64',-1],['UInt64',-1],['Single',-1.25],['Double',9e-11]];
    for(const [i,[t,x]] of samples.entries()){
        const raw=make(x,t),box=value('ToObject',raw);
        assert.equal(value('GetTypeCode',raw),i+3);
        assert.equal(box.$type,'System.'+t);
        assert.equal(value('Equals',raw,box),1);
        assert.equal(value('Equals',raw,value('FromObject',null,box)),1);
        assert.equal(value('Equals',raw,value('From'+t,null,x)),1);
        assert.equal(value('To'+t,raw),x);
        assert.equal(value('get_isEmpty',raw),0);
        assert.equal(value('ConvertTo',raw,0).type,0);
    }
    assert.equal(value('get_isEmpty',value('FromObject',null,null)),1);
    assert.equal(value('ToObject',{$type:primitive}),null);
    assert.equal(value('Equals',make(1),make(1,'Double')),0);
    assert.equal(value('Equals',make(0),make(-0)),0);
    assert.equal(value('ToBoolean',make(-1.5)),1);
    assert.equal(value('ToInt32',make(-1.5)),-1);
    assert.equal(value('ToChar',make(65,'Byte')),0);
    assert.equal(value('ToChar',make(65,'Int16')),65);
    assert.equal(value('ToString',make(65,'Char')),"'A'");
    assert.equal(value('ToString',make(-1,'UInt64')),'18446744073709551615');
    assert.equal(value('ToString',make(0.1)),'0.1');
    assert.equal(value('ToString',make(0,'Boolean')),'false');
    assert.equal(value('ToDecimal',make(-1.5)).$type,'System.Decimal');
    assert.throws(()=>value('ConvertTo',make(1),16),e=>e.$type==='System.ArgumentException');
    assert.throws(()=>value('ToDateTime',make(1)),e=>e.$type==='System.NotSupportedException');
    assert.throws(()=>value('FromObject',null,scene.boxes.wrap('Vector2',{x:0,y:0})),e=>e.$type==='System.ArgumentException');
});

test('Input literals use invariant syntax and preserve all 64 bits without BigInt',()=>{
    const {value}=input();
    const read=s=>value('FromString',null,s);
    for(const [s,k,t] of [['',0,''],['True',3,'true'],['fALsE',3,'false'],['1e2',14,'100'],
        ['.375',14,'0.375'],['-9223372036854775808',11,'-9223372036854775808'],
        ['9223372036854775807',11,'9223372036854775807'],[' +15 ',11,'15'],
        ['0xff',11,'255'],['0x8000000000000009',11,'-9223372036854775799']]){
        const x=read(s);
        assert.equal(value('get_type',x),k);
        assert.equal(value('ToString',x),t);
    }
    for(const s of ['1,02','9223372036854775808','-9223372036854775809','foo','0x1zz','0x10000000000000000'])
        assert.throws(()=>read(s),e=>e.$type==='System.NotImplementedException');
});

const path=(key,groups,n,rest={})=>({path:'<Keyboard>/'+key,groups,action:'Lift',
    id:'f2107422-0120-34a2-aa12-00000000000'+n,...rest});
function lift(extra={}){
    const actions=[
        {type:'asset',maps:[1],name:'Flight'},
        {type:'map',actions:[2,3],name:'Pilot'},
        {type:'action',name:'Lift',kind:0,map:1,bindings:[
            path('w','Desktop;Main',1,{processors:'scale(factor=1.5)',interaction:'hold(duration=0.5)'}),
            path('upArrow','Desktop',2,{processors:'scale(factor=2)',interaction:'hold(duration=0.7)'})
        ]},
        {type:'action',name:'Turn',kind:0,map:1,processors:'scale',interaction:'tap',bindings:[
            path('e','Desktop',3,{action:'Turn'}),path('q','Alternate',4,{action:'Turn'})
        ]}
    ];
    const {scene,make}=input({input:actions,...extra});
    const [asset,map,a,t]=[0,1,2,3].map(i=>scene.actions.at(i));
    const act=(x,name,...args)=>scene.actions.call('InputSystem.InputAction',name,x,args);
    const ext=(name,...a)=>scene.actions.call(extensions,name,null,a);
    const get=(owner,name,index)=>ext('GetParameterValue',owner,name,index);
    const set=(owner,name,x,mask)=>ext('ApplyParameterOverride',owner,name,make(x),mask);
    const keys=names=>{scene.actions.setKeys(names);scene.tick(.04)};
    return {scene,asset,map,a,t,get,set,ext,act,keys};
}
test('Typed selectors preserve field identity, declared return type, masks and null results',()=>{
    const P='InputSystem.Processors.ScaleProcessor',H='InputSystem.Interactions.HoldInteraction';
    const raw=(owner,name)=>({owner,token:2001,attributes:6,flags:20,name,fieldType:'System.Single'});
    const types={$members:{[P]:{fields:[raw(P,'factor')]},[H]:{fields:[raw(H,'duration')]}}};
    const {scene:s,asset,map,a,t,get}=lift({types,expressions:true,collections:true,inputProcessors:true});
    const fields='System.Reflection.FieldInfo',expr='System.Linq.Expressions.Expression';
    const call=(name,...args)=>s.call(expr,name,null,args);
    const handle=owner=>({$type:'System.RuntimeFieldHandle',$struct:true,owner,token:2001});
    const lookup=source=>s.call(fields,'GetFieldFromHandle',null,[handle(source)]);
    const prop=lookup(P);
    assert.equal(lookup(P),prop);
    assert.notEqual(lookup(H),prop);
    assert.equal(s.call('System.Type','GetField',P,['factor']),prop);
    assert.equal(s.call(fields,'get_FieldHandle',prop,[]).token,2001);
    assert.throws(()=>lookup('missing'),e=>e.$type==='System.ArgumentException');
    assert.throws(()=>s.call(fields,'GetFieldFromHandle',null,[handle(P),H]),e=>e.$type==='System.ArgumentException');
    function select(source,result='System.Single'){
        const p=call('Parameter',source,'v');
        const f=call('Field',p,lookup(source));
        assert.equal(call('Field',p,f.member.name).member,f.member);
        assert.equal(f.expression,p);
        const body=result===f.type?f:call('Convert',f,result);
        const signature={delegate:'System.Func`2<'+source+','+result+'>',parameters:[source],result,signature:['','array']};
        const lambda=s.call(expr,'Lambda',null,[body,[p]],signature);
        const spec={kind:source===P?'processor':'interaction',source,registration:source===P?null:'hold',result};
        const apply=(x,...args)=>s.actions.call(extensions,'ApplyParameterOverride',null,[x,lambda,...args],spec);
        const read=(x,mask)=>s.actions.call(extensions,'GetParameterValue',null,[x,lambda,mask],spec);
        return {read,apply,lambda};
    }
    const factor=select(P),duration=select(H);
    assert.equal(factor.read(a),1.5);
    assert.equal(duration.read(a),.5);
    assert.equal(duration.read(t),null);
    assert.equal(select(P,'System.Int32').read(a),2);
    factor.apply(asset,.75,{groups:'Main'});
    assert.equal(factor.read(a),.75);
    assert.equal(factor.read(t),1);
    duration.apply(map,.625,{groups:'Desktop'});
    assert.equal(duration.read(a),.625);
    assert.equal(get(a,'hold:duration',1).value,.625);
    factor.apply(a,-3.125);
    assert.equal(select(P,'System.Double').read(a),-3.125);
    assert.equal(factor.read(a,{path:'<Keyboard>/q'}),null);
    assert.throws(()=>call('Field',call('Parameter',H),prop),e=>e.$type==='System.ArgumentException');
    assert.throws(()=>call('Field',null,prop),e=>e.$type==='System.ArgumentException');
    assert.throws(()=>s.actions.call(extensions,'GetParameterValue',null,[a,call('Parameter',H)],{kind:'processor',source:P}),
        e=>e.$type==='System.ArgumentException');
});

test('Parameter masks resolve processors and interactions by binding, then map and asset without changing the action file',()=>{
    const {a,t,asset,map,get,set,act,ext}=lift();
    const before=JSON.stringify(act(a,'get_bindings'));
    assert.equal(get(a,'factor').value,1.5);
    assert.equal(get(a,'SCALE:FActor',1).value,2);
    assert.equal(get(a,'Hold:duration',{groups:'main'}).value,.5);
    assert.equal(get(a,'hold:pressPoint').value,0);
    assert.equal(get(a,'tap:pressPoint'),null);
    assert.equal(get(a,'scale:unknown'),null);
    assert.equal(get(a,'constructor'),null);
    set(asset,'factor',3);
    assert.equal(get(t,'factor',1).value,3);
    set(map,'Scale:factor',4,{groups:'Desktop'});
    assert.equal(get(t,'factor',1).value,3);
    assert.equal(get(t,'factor',0).value,4);
    set(a,'scale:factor',5,{groups:'Main'});
    set(asset,'scale:factor',8,{path:'<Keyboard>/w'});
    assert.equal(get(a,'factor',0).value,8);
    assert.equal(get(a,'factor',1).value,4);
    set(a,'Scale:factor',-3,{path:'<KEYBOARD>/w'});
    assert.equal(get(a,'factor',0).value,-3);
    set(a,'hold:duration',.25,1);
    assert.equal(get(a,'duration',1).value,.25);
    assert.equal(get(a,'duration',0).value,.5);
    assert.equal(JSON.stringify(act(a,'get_bindings')),before);
    assert.equal(ext('SaveBindingOverridesAsJson',asset),'');
    assert.throws(()=>get(a,'factor',-1),e=>e.$type==='System.ArgumentOutOfRangeException');
    assert.throws(()=>set(a,'factor',1,2),e=>e.$type==='System.ArgumentOutOfRangeException');
    assert.throws(()=>get(a,null,1),e=>e.$type==='System.ArgumentNullException');
    assert.throws(()=>set(null,'factor',1),e=>e.$type==='System.ArgumentNullException');
});
test('Parameter edits preserve an active control and held action. A path rebind keeps processor values',()=>{
    const {a,t,asset,get,set,act,keys,ext}=lift();
    set(asset,'scale:factor',.25);
    act(a,'Enable');act(t,'Enable');
    keys([]);keys(['w']);
    const original=a.activeControl;
    assert.equal(a.phase,2);
    set(a,'scale:factor',-.5,{groups:'Main'});
    assert.equal(a.phase,2);
    assert.equal(a.activeControl,original);
    for(let i=0;i<15;i++)keys(['w']);
    assert.equal(a.value,-.5);
    assert.equal(a.phase,3);
    keys([]);
    act(a,'Disable');
    ext('ApplyBindingOverride',a,0,'<Keyboard>/s');
    act(a,'Enable');
    assert.equal(get(a,'factor',0).value,-.5);
    assert.equal(get(a,'factor',1).value,.25);
    keys(['w']);
    assert.equal(a.value,0);
    keys(['s']);
    for(let i=0;i<15;i++)keys(['s']);
    assert.equal(a.value,-.5);
    set(t,'tap:duration',.5,0);
    assert.equal(get(t,'tap:duration',1).value,0);
    assert.equal(get(t,'duration',0).value,.5);
    ext('RemoveAllBindingOverrides',asset);
    assert.equal(get(a,'factor',0).value,-.5);
});
test('Composite and part parameters preserve separate scalar, boolean and integer defaults',()=>{
    const {a,get,set,keys,act}=lift({input:[{type:'asset',maps:[1]},{type:'map',actions:[2]},
        {type:'action',map:1,name:'Lift',kind:0,bindings:[
            {composite:'2DVector',action:'Lift',processors:'invertVector2(invertX=false)'},
            path('w','Desktop',8,{part:'Up',processors:'scale(factor=.5)'}),
            path('d','Desktop',9,{part:'Right'})
        ]}]});
    assert.equal(get(a,'2dvector:mode').type,9);
    assert.equal(get(a,'dpad:normalize').value,1);
    assert.equal(get(a,'invertVector2:invertX').value,0);
    assert.equal(get(a,'invertVector2:invertY').type,3);
    assert.equal(get(a,'scale:factor',1).value,.5);
    set(a,'InvertVector2:invertY',0);
    set(a,'2DVector:mode',2);
    set(a,'scale:factor',.25,1);
    act(a,'Enable');
    keys([]);keys(['w','d']);
    assert.equal(a.value.x,1);
    assert.equal(a.value.y,.25);
    assert.equal(get(a,'2dvector:mode').value,2);
});
