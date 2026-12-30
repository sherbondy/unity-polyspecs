import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='Unity.Properties.TypeConversion';
const key=name=>'System.'+name;
const shape=t=>[key(t),['String','Object'].includes(t)?0:1,key(t)];
const pair=(a,b)=>[shape(a),shape(b)];
function model(){
    const s=polyScene({v:1,ui:true,i64:true,numbers:true,valueContracts:true,collections:true,
        panelData:true,toolkit:{graphic:{mesh:'unit'}},types:{},nodes:[]},[]);
    const ref=value=>s.ref([value],0);
    const convert=(a,b,v)=>s.call(api,'Convert',null,[ref(v)],pair(a,b));
    function tryConvert(a,b,v){
        const result=ref(42);
        const ok=s.call(api,'TryConvert',null,[ref(v),result],pair(a,b));
        return [ok,s.get(result)];
    }
    return {s,ref,convert,tryConvert};
}
test('Unity.Properties performs integer narrowing after invariant parsing',()=>{
    const {convert,tryConvert}=model();
    for(const [text,expected] of [['-3',-3],[' 14 ',14],['2.99',2],['-2.99',-2],['.25e2',25],
        ['0x20',0],['bad',0],['',0],[null,0],['32769',-32767]]){
        assert.deepEqual(tryConvert('String','Int16',text),[1,expected],JSON.stringify(text));
    }
    assert.equal(convert('String','Char','abc'),97);
    assert.equal(convert('Char','String',65),'A');
    assert.equal(convert('String','Boolean',' true '),1);
    assert.equal(convert('Boolean','String',1),'true');
    assert.equal(convert('String','Boolean','-.25'),1);
    assert.equal(convert('String','Boolean','yes'),0);
});
test('unsigned primitive casts distinguish integer wrapping from floating truncation',()=>{
    const {convert}=model();
    assert.equal(convert('Int32','UInt32',-7),4294967289);
    assert.equal(convert('Int32','UInt16',-7),65529);
    assert.equal(convert('Int32','Byte',-7),249);
    assert.equal(convert('Double','UInt16',-7.5),0);
    assert.equal(convert('Single','Byte',-1),0);
    assert.equal(convert('Double','Int16',-300.125),-300);
    assert.equal(convert('UInt32','Int32',0xffffffff),-1);
    assert.equal(convert('Int32','SByte',387),-125);
    assert.equal(convert('UInt32','Double',-1),4294967295);
});
test('wide decimal strings never round-trip through a double on the integer path',()=>{
    const {convert,s}=model();
    for(const [name,text] of [['Int64','-9223372036854775808'],['Int64','9223372036854775807'],
        ['UInt64','18446744073709551614'],['UInt64','9007199254740993']]){
        const v=convert('String',name,text);
        assert.equal(s.i64.string(v,name==='UInt64'),text);
        assert.equal(convert(name,'String',v),text);
    }
});
test('object conversions preserve boxes, defaults and throwing versus try semantics',()=>{
    const {convert,tryConvert,s}=model();
    const item=convert('Int32','Object',42);
    assert.equal(s.boxes.name(item),key('Int32'));
    assert.equal(convert('Object','Int32',item),42);
    assert.deepEqual(tryConvert('Object','Single',item),[0,0]);
    assert.deepEqual(tryConvert('Object','Int32','42'),[0,0]);
    assert.deepEqual(tryConvert('Object','Int32',null),[1,0]);
    assert.throws(()=>convert('Object','Single',item),e=>e.$type==='System.InvalidOperationException');
});
test('closed converter lookup uses the original source address before default conversion',()=>{
    const {s,ref,convert}=model(),from=ref(71),result=ref(0);
    const types=pair('Int32','Byte');
    s.call(api,'Register',null,[{$nativeDelegate:r=>{s.write(r,s.get(r)+1);return 12}}],types);
    assert.equal(s.call(api,'Convert',null,[from],types),12);
    assert.equal(s.get(from),72);
    assert.equal(s.call(api,'TryConvert',null,[from,result],types),1);
    assert.equal(s.get(from),73);
    assert.equal(s.get(result),12);
    assert.equal(convert('Int32','SByte',71),71);
});
