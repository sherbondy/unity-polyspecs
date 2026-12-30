import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const root='System.Type',field='System.Reflection.FieldInfo',method='System.Reflection.MethodBase',
    runtime='System.RuntimeTypeHandle',module='System.Reflection.Module',handle='System.ModuleHandle';
const T=0x2000002,F=0x4000001,M=0x6000001,C=M+1;
function world(){
    const types={$modules:{},$members:{},$typeFacts:{},$reflection:{}};
    for(const key of ['West','East']){
        const assembly=key+'Kit';
        types.$modules[assembly]={token:1,scope:assembly+'.dll',stream:65537,version:'fb3d4132-d2fb-4c0a-b95d-f53984430bb0'};
        types.$typeFacts[key]={token:T,assembly};
        types.$members[key]={token:T,module:assembly,fields:[{owner:key,token:F,name:'slot',flags:20,attributes:6,
            fieldType:key,slot:'slot',shape:[key,0]}],ctors:[{token:C,args:[],public:true}]};
        types.$reflection[key]={name:key,full:key,assembly,methods:[{token:M,name:'Adjust',flags:20,args:[key],returns:key}]};
    }
    const s=polyScene({v:1,nodes:[],types,valueContracts:true,guids:true},[],{});
    const call=(type,name,x,...args)=>s.call(type,name,x,args);
    const mod=key=>call(root,'get_Module',key);
    const id=key=>call(module,'get_ModuleHandle',mod(key));
    return {s,call,mod,id,types};
}

test('token lookup is scoped by module and returns canonical retained descriptors and opaque values',()=>{
    const {call,id,mod}=world();
    const seen=new Set([0]);
    for(const k of ['East','West']){
        const from=mod(k),h=id(k),type=call(root,'get_TypeHandle',k);
        assert.equal(call(handle,'op_Equality',null,h,call(runtime,'GetModuleHandle',type)),1);
        assert.equal(call(handle,'get_MDStreamVersion',h),65537);
        assert.equal(call(module,'get_MetadataToken',from),1);
        assert.equal(call(module,'get_ScopeName',from),k+'Kit.dll');
        const v=call(module,'get_ModuleVersionId',from);
        assert.equal(call('System.Guid','ToString',v,'D'),'fb3d4132-d2fb-4c0a-b95d-f53984430bb0');
        assert.equal(call(module,'ResolveType',from,T),k);
        for(const [kind,t] of [['Type',T],['Method',M],['Method',C],['Field',F]]){
            const x=call(handle,'GetRuntime'+kind+'HandleFromMetadataToken',h,t);
            const y=call(handle,'Resolve'+kind+'Handle',h,t);
            assert.equal(call(x.$type,'Equals',x,y),1);
            const a=call(x.$type,'get_Value',x),b=call(x.$type,'get_Value',y);
            assert.equal(a,b);
            assert.equal(seen.has(a),false);seen.add(a);
            const result=call(module,'Resolve'+kind,from,t);
            if(t===T){assert.equal(result,call(root,'GetTypeFromHandle',null,x));continue;}
            assert.equal(result.owner,k);
            assert.equal(result,call(module,'ResolveMember',from,t));
            assert.equal(result,call(t===F?field:method,'Get'+kind+'FromHandle',null,x,type));
        }
    }
});

test('wrong tables, nil handles, forged module names and unretained tokens fail as managed errors',()=>{
    const {call,mod,id}=world(),west=mod('West');
    for(const [family,fn,self,token,error] of [
        [module,'ResolveType',west,M,'ArgumentException'],[module,'ResolveMember',west,0,'ArgumentException'],
        [module,'ResolveMethod',west,M+8,'ArgumentOutOfRangeException'],
        [handle,'ResolveTypeHandle',id('East'),F,'TypeLoadException'],
        [handle,'ResolveFieldHandle',id('East'),M,'Exception'],
        [handle,'ResolveMethodHandle',{owner:null},M,'ArgumentNullException'],
        [handle,'ResolveMethodHandle',{owner:'constructor'},M,'NotSupportedException']]){
        assert.throws(()=>call(family,fn,self,token),e=>e.$type==='System.'+error);
    }
});

test('generic type instantiations share the definition token without aliasing the closed handles',()=>{
    const {call,id,mod,types}=world();
    types.$typeFacts.West.open=true;
    types.$typeFacts.Closed={assembly:'WestKit',token:T,definition:'West',arguments:['East']};
    const h=id('West'),arg=call(root,'get_TypeHandle','East');
    assert.equal(call(module,'ResolveType',mod('West'),T,['East'],null),'Closed');
    assert.equal(call(handle,'ResolveTypeHandle',h,T,[arg],null).owner,'Closed');
    assert.equal(call(handle,'ResolveTypeHandle',h,T).owner,'West');
    assert.throws(()=>call(module,'ResolveType',mod('West'),T,['Missing'],null),e=>e.$type==='System.NotSupportedException');
});
