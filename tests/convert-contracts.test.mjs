import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function trial(){
    const state=polyScene({v:1,nodes:[],scheduling:true,numbers:true,managedText:true,decimal:true,valueContracts:true,i64:true,
        civilTime:{cultures:{'':{name:'',numbers:{}}},current:''},
        types:{
            $enums:{Heat:{'-1':'Cold',0:'Normal',1:'Hot'}},$enumStorage:{Heat:'System.SByte'},
            $typeFacts:{Heat:{IsValueType:true}},
            $dispatch:[{Thermometer:0},{Thermometer:1},{Thermometer:2},{Thermometer:3},{Thermometer:4,Label:4},{Caption:5}],
            $convertSlots:{GetTypeCode:0,ToInt32:1,ToString:2,ToType:3,Format:4},$objectSlots:{ToString:5}
        }},[
            ()=>7,
            (s,[self,p])=>s.get(self).temperature+++(p==null?0:100),
            (s,[self,p])=>(p==null?'raw:':'provider:')+s.get(self).temperature,
            (s,[self,t,p])=>[s.boxes.typeKey(t),p,s.get(self).temperature],
            (s,[self,f,p])=>[f,p].join('/'),()=>'caption'
        ]);
    const convert=(name,...args)=>state.numbers.convert(name,args,'System.Object','System.Object');
    const change=(v,t,...provider)=>convert('ChangeType',v,typeof t==='string'?state.boxes.typeObject(t):t,...provider);
    const box=(k,v)=>state.boxes.wrap(k,v);
    return {state,convert,change,box};
}

test('boxed enum uses its signed storage for conversions, its name for text and its own identity for Enum',()=>{
    const {box,convert,change,state}=trial(),x=box('Heat',-1);
    assert.equal(convert('GetTypeCode',x),5);
    assert.equal(convert('ToString',x),'Cold');
    assert.equal(convert('ToString',box('Heat',-40)),'-40');
    assert.equal(convert('ToInt32',x),-1);
    assert.equal(change(x,'System.String'),'Cold');
    assert.equal(change(x,'System.Enum'),x);
    const result=change(x,'System.SByte');
    assert.equal(state.boxes.name(result),'System.SByte');
    assert.equal(result.value,-1);
    assert.notEqual(change(result,5),result);
    assert.throws(()=>change(result,'Heat'),e=>e.$type==='System.InvalidCastException');
    assert.throws(()=>change(null,'Heat'),e=>e.$type==='System.InvalidCastException');
});

test('managed conversions preserve mutable boxes, providers, explicit interfaces and ToType',()=>{
    const {box,convert,change}=trial();
    const x=box('Thermometer',{$struct:true,$type:'Thermometer',temperature:23}),provider='units';
    assert.equal(convert('ToInt32',x),23);
    assert.equal(convert('ToString',x),'raw:24');
    assert.equal(convert('GetTypeCode',x),7);
    assert.equal(change(x,'System.Int32',provider).value,124);
    assert.equal(change(x,18,provider),'provider:25');
    assert.deepEqual(Array.from(change(x,'Sample',provider)),['Sample','units',25]);
    assert.equal(convert('ToString',{$type:'Label'},provider),'/units');
    assert.equal(convert('ToString',{$type:'Caption'}),'caption');
});

test('null, DBNull, and plain objects keep their distinct conversion rules',()=>{
    const {convert,change}=trial(),x={$type:'Example'},db={$type:'System.DBNull'};
    assert.equal(convert('GetTypeCode',x),1);
    assert.equal(convert('GetTypeCode',null),0);
    assert.equal(convert('GetTypeCode',db),2);
    assert.equal(convert('IsDBNull',db),1);
    assert.equal(convert('ToString',db),'');
    assert.equal(change(null,'Example'),null);
    assert.equal(change(x,'Example'),x);
    assert.throws(()=>change(x,'System.String'),e=>e.$type==='System.InvalidCastException');
    assert.throws(()=>convert('ToBoolean',x),e=>e.$type==='System.InvalidCastException');
    assert.throws(()=>change(db,2),e=>e.$type==='System.InvalidCastException');
});

test('the conversion fallback never re-enters a managed IConvertible.ToType',()=>{
    const {box,state}=trial();
    const x=box('Thermometer',{$type:'Thermometer',$struct:true,temperature:5});
    const fallback=t=>state.call('System.Convert','DefaultToType',null,[x,t,null],
        '','System.IConvertible','System.IConvertible|System.Type|System.IFormatProvider');
    assert.equal(fallback('Thermometer'),x);
    assert.equal(fallback('System.Object'),x);
    assert.equal(fallback('System.Int32').value,5);
    assert.throws(()=>fallback('Caption'),e=>e.$type==='System.InvalidCastException');
});

test('System.Object text and high unsigned values use the managed type',()=>{
    const {box,state,convert,change}=trial(),max=box('System.UInt32',-1);
    const text=obj=>state.call('System.Object','ToString',obj,[]);
    assert.equal(text({$type:'System.Object'}),'System.Object');
    assert.equal(text({$type:'Game.Widget'}),'Game.Widget');
    assert.equal(text(max),'4294967295');
    assert.equal(convert('ToUInt32',max),4294967295);
    assert.equal(text(change(max,'System.UInt32')),'4294967295');
    assert.throws(()=>convert('ToInt32',max),e=>e.$type==='System.OverflowException');
});
