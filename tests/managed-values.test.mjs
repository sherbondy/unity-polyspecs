import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function setup(extra={}){
    const S=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],nodes:[],decimal:true,i64:true,
        scenes:[{index:0,name:'Values',path:'Assets/Values.unity'}],managedText:true,...extra},[]);
    const dec=(k,...args)=>S.call('System.Decimal',k,null,args);
    const parse=x=>dec('Parse',x);
    const str=(x,f)=>S.call('System.Decimal','ToString',x,f?[f]:[]);
    const cast=(x,type)=>S.call('System.Decimal','op_Explicit',null,[x],'System.'+type,'System.Decimal');
    return {S,dec,parse,str,cast};
}
test('96-bit Decimal constructors, static fields, bit representation and precision at both limits',()=>{
    const {S,dec,parse,str,cast}=setup();
    const max='79228162514264337593543950335';
    assert.equal(str(S.decimal.constant('MaxValue')),max);
    assert.equal(str(S.decimal.constant('MinValue')),'-'+max);
    assert.deepEqual(Array.from(dec('GetBits',parse(max))),[-1,-1,-1,0]);
    assert.equal(str(dec('.ctor',-1,-1,-1,1,28)),'-7.9228162514264337593543950335');
    assert.equal(str(dec('.ctor',[17,0,0,2<<16])),'0.17');
    assert.equal(str(dec('op_Subtraction',parse(max),parse('1'))),String(BigInt(max)-1n));
    assert.equal(str(parse('0.00000000000000000000000000015')),'0.0000000000000000000000000002');
    assert.equal(str(parse('-0.00000000000000000000000000005')),'0.0000000000000000000000000000');
    assert.throws(()=>dec('op_Addition',parse(max),parse('1')),e=>e.$type==='System.OverflowException');
    assert.throws(()=>dec('Divide',parse('1'),parse('0')),e=>e.$type==='System.DivideByZeroException');
    assert.equal(S.i64.string(cast(parse('18446744073709551615'),'UInt64'),true),'18446744073709551615');
    assert.equal(S.i64.string(cast(parse('-9223372036854775808.9'),'Int64'),false),'-9223372036854775808');
    assert.equal(cast(parse('-.999'),'Byte'),0);
    assert.throws(()=>cast(parse('9223372036854775808'),'Int64'),e=>e.$type==='System.OverflowException');
    assert.throws(()=>cast(parse('-1'),'UInt64'),e=>e.$type==='System.OverflowException');
    assert.throws(()=>dec('.ctor',[0,0,0,1]),e=>e.$type==='System.ArgumentException');
});
test('Decimal arithmetic preserves scale and rounds ties to even independently of binary float',()=>{
    const {dec,parse,str}=setup();
    const check=(method,a,b,expected)=>assert.equal(str(dec(method,parse(a),parse(b))),expected);
    check('Add','0.20','0.1','0.30');
    check('Subtract','-.05','1000.999','-1001.049');
    check('Multiply','32.1','200.0','6420.00');
    check('Divide','1','3','0.3333333333333333333333333333');
    check('Divide','2','3','0.6666666666666666666666666667');
    check('Divide','1.00','2','0.50');
    check('Remainder','-101.666','7.3','-6.766');
    assert.equal(str(dec('Floor',parse('-0.2'))),'-1');
    assert.equal(str(dec('Ceiling',parse('0.009'))),'1');
    assert.equal(str(dec('Round',parse('-2.5'))),'-2');
    assert.equal(str(dec('Round',parse('-3.5'))),'-4');
    assert.equal(str(dec('Round',parse('14.895'),2)),'14.90');
    assert.equal(str(parse('1234567890123456789012345.678'),'N2'),'1,234,567,890,123,456,789,012,345.68');
    assert.equal(str(parse('1000000.05'),'E2'),'1.00E+006');
    assert.equal(str(parse('12.999'),'000.00'),'013.00');
    assert.equal(dec('Compare',parse('-10000'),parse('1')),-1);
    assert.equal(dec('op_Equality',parse('4.000'),parse('4')),1);
});
test('integer Decimal operations agree with a separate exact integer oracle',()=>{
    const {dec,parse,str}=setup();
    let seed=527747277;
    function next(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return BigInt(seed-2147483648)}
    for(let i=0;i<120;i++){
        const a=next()*next(),b=next()||1n,x=parse(String(a)),y=parse(String(b));
        for(const [method,expected] of [['Multiply',a*b],['Subtract',a-b],['Add',a+b],['Remainder',a%b]])
            assert.equal(str(dec(method,x,y)),String(expected),method+' '+a+' '+b);
        assert.equal(str(dec('Truncate',dec('Divide',x,y))),String(a/b));
    }
});
test('unsigned words and managed weak references respect clearing and destruction',()=>{
    const {S}=setup();
    const uint=(name,x,args)=>S.call('System.UInt32',name,x,args);
    assert.equal(uint('ToString',-1,['X8']),'FFFFFFFF');
    assert.equal(uint('Parse',null,['4294967295']),4294967295);
    assert.equal(uint('Parse',null,['fffffffe',515]),4294967294);
    assert.throws(()=>uint('Parse',null,['-1']),e=>e.$type==='System.OverflowException');
    const type='System.WeakReference'+String.fromCharCode(96)+'1';
    const obj={name:'clip'},ref=S.call(type,'.ctor',null,[obj]),dst=[];
    const tryGet=()=>S.call(type,'TryGetTarget',ref,[S.ref(dst,0,null)]);
    assert.equal(tryGet(),1);
    assert.equal(dst[0],obj);
    obj.$dead=true;
    assert.equal(tryGet(),0);
    assert.equal(dst[0],null);
    S.call(type,'SetTarget',ref,[{}]);
    assert.equal(tryGet(),1);
    S.call(type,'SetTarget',ref,[null]);
    assert.equal(tryGet(),0);
});
