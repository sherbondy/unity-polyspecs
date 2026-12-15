import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';

function setup(){
    const state=polyScene({v:1,nodes:[],scheduling:true,numbers:true,managedText:true,decimal:true,valueContracts:true,i64:true,
        civilTime:{cultures:{'':{name:'',numbers:{}},de:{name:'de',numbers:{NumberGroupSeparator:'.',NumberDecimalSeparator:','}}},current:''}},[]);
    const n=state.numbers;
    const call=(type,name,x,...args)=>state.call('System.'+type,name,x,args);
    const convert=(out,input,x,...values)=>state.call('System.Convert','To'+out,null,[x,...values],null,'System.'+input,
        'System.'+input+(values.length?'|System.Int32':''));
    return {state,n,call,convert};
}
const type='Globalization.NumberFormatInfo';
const culture='Globalization.CultureInfo';
test('original Mathematics and new numeric conversion clients keep independent signed evidence',()=>{
    for(const [key,expected] of [['formatting',/54 checks, cultures, conversions and numeric ranges PASS/],['numeric',/178 Unity values.*PASS/]]){
        const p=JSON.parse(readFileSync('Validation/simulator/'+key+'.json'));
        assert(p.signatureVerified&&p.packageBytes<=25000000&&p.errors===0);
        assert(p.checkpoints.some(x=>expected.test(x)));
    }
});
test('the register-pair path agrees with arbitrary-precision integers at boundaries and across 10,000 signed decimal inputs',()=>{
    const {state,n,convert}=setup();
    let t=0x3fbea9bb2f8ad3n;
    for(let i=0;i<10000;i++){
        t=BigInt.asUintN(64,t*6364136223846793005n+1442695040888963407n);
        const signed=BigInt.asIntN(64,t);
        const u=n.parse('UInt64',String(t)),s=n.parse('Int64',String(signed));
        assert.equal(state.i64.string(u,true),String(t));
        assert.equal(state.i64.string(s),String(signed));
        assert.equal(n.format('System.Int64',s,'x16'),t.toString(16).padStart(16,'0'));
        if(i%20===0)for(const radix of [2,8,16]){
            assert.equal(convert('String','Int64',s,radix),t.toString(radix));
            assert.equal(state.i64.string(convert('Int64','String',t.toString(radix),radix)),String(signed));
        }
    }
    for(const input of ['9223372036854775808','-9223372036854775809'])
        assert.throws(()=>n.parse('Int64',input),e=>e.$type==='System.OverflowException');
    assert.throws(()=>n.parse('UInt64','18446744073709551616'),/out of range/);
    assert.throws(()=>convert('UInt64','String','2000000000000000000000',8),/out of range/);
});
test('checked widening, signed hex, double midpoint rules and unsupported conversions',()=>{
    const {convert,n}=setup();
    assert.equal(convert('SByte','String','80',16),-128);
    assert.equal(convert('UInt16','String','ffff',16),65535);
    assert.equal(n.parse('Int16','FF8C',515),-116);
    assert.equal(n.parse('UInt32','4294967295'),4294967295);
    assert.equal(convert('Char','UInt16',0xd800),0xd800);
    assert.throws(()=>convert('Char','Single',42),e=>e.$type==='System.InvalidCastException');
    assert.throws(()=>convert('Byte','Double',255.5),e=>e.$type==='System.OverflowException');
    for(const [v,expected] of [[254.5,254],[-1.5,-2],[-2.5,-2],[1.5,2],[.5,0],[3.6,4]])
        assert.equal(convert('Int16','Double',v),expected);
});
test('formatting groups, culture changes, read-only copies and escaped literals',()=>{
    const {n,call}=setup(),german=call(culture,'GetCultureInfo',null,'de');
    assert.equal(n.parse('Single','1.000,5',231,german),1000.5);
    assert.equal(n.format('System.Single',1000.5,'N1',german),'1.000,5');
    const frozen=call(culture,'get_NumberFormat',german);
    assert.throws(()=>call(type,'set_NumberDecimalDigits',frozen,3),e=>e.$type==='System.InvalidOperationException');
    const custom=call(type,'Clone',frozen);
    const widths=[3,2];
    call(type,'set_NumberGroupSizes',custom,widths);
    widths[0]=4;
    call(type,'get_NumberGroupSizes',custom)[0]=1;
    assert.equal(n.format('System.Double',-12345678.25,'N',custom),'-1.23.45.678,25');
    assert.equal(n.format('System.Double',2500000,'0,,.0 "M"'), '2.5 M');
    assert.equal(n.format('System.Double',0,'0.##;[0.##];"none"'),'none');
    assert.equal(n.format('System.Single',-.1234567,'E2'),'-1.23E-001');
    assert.equal(n.format('System.Decimal',n.parse('Decimal','1.00'),'G'),'1.00');
    call('Threading.Thread','set_CurrentCulture',{},german);
    assert.equal(n.format('System.Single',1000.5,'N1'),'1.000,5');
    assert.throws(()=>n.parse('Int32','9',512|32),e=>e.$type==='System.ArgumentException');
});
test('negative zero and all NaN encodings share Unity equality and hashing semantics',()=>{
    const {call,state}=setup();
    for(const kind of ['Single','Double']){
        assert.equal(call(kind,'CompareTo',NaN,NaN),0);
        assert.equal(call(kind,'Equals',NaN,NaN),1);
        assert.equal(call(kind,'CompareTo',NaN,-Infinity),-1);
        assert.equal(call(kind,'GetHashCode',-0),call(kind,'GetHashCode',0));
        assert.equal(call(kind,'GetHashCode',NaN),call(kind,'GetHashCode',Infinity));
        const boxed=state.boxes.wrap('System.'+kind,NaN);
        assert.equal(state.boxes.hash(boxed),call(kind,'GetHashCode',NaN));
    }
});
