import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const game=()=>polyScene({v:1,nodes:[],comparisons:true,valueContracts:true,types:{$frames:[]}},[]);
const make=(s,kind,args,inner=false)=>s.call('System.'+kind+'Exception','.ctor',null,args,inner?'inner':'detail');
const read=(s,e,name)=>s.call('System.Exception','get_'+name,e,[]);

test('the overload signature distinguishes a missing cause from a missing argument name',()=>{
    const s=game();
    const a=make(s,'ArgumentNull',['port',null]);
    const b=make(s,'ArgumentNull',['port',null],true);
    assert.equal(read(s,a,'ParamName'),'port');
    assert.equal(read(s,b,'ParamName'),null);
    assert.equal(read(s,b,'Message'),'port');
    assert.equal(read(s,b,'InnerException'),null);
    assert.match(read(s,a,'Message'),/\nParameter name: port$/);
    const inner=s.exception('out of credit');
    const invalid=make(s,'Argument',['invalid','price',inner],true);
    assert.equal(read(s,invalid,'InnerException'),inner);
    assert.equal(read(s,invalid,'HResult'),-2147024809);
    assert.match(s.frames.format(invalid),/^System\.ArgumentException: invalid\nParameter name: price/);
    assert.equal(read(s,invalid,'Message'),'invalid\nParameter name: price');
});

test('exception details preserve boxed arguments, empty labels and the original message across frames',()=>{
    const s=game();
    const key=s.boxes.wrap('System.Int32',42);
    const a=make(s,'ArgumentOutOfRange',['index',key,'outside']);
    assert.equal(read(s,a,'ActualValue'),key);
    assert.equal(read(s,a,'Message'),'outside\nParameter name: index\nActual value was 42.');
    assert.equal(read(s,a,'HResult'),-2146233086);
    const b=make(s,'ObjectDisposed',['tracker']);
    assert.equal(read(s,b,'ObjectName'),'tracker');
    assert.equal(read(s,b,'Message'),"Cannot access a disposed object.\nObject name: 'tracker'.");
    assert.equal(read(s,b,'HResult'),-2146232798);
    const c=make(s,'ObjectDisposed',[null,'expired']);
    assert.equal(read(s,c,'Message'),'expired');
    assert.equal(read(s,c,'ObjectName'),'');
    const d=s.exception('disposed stream','System.ObjectDisposedException');
    assert.equal(read(s,d,'Message'),'disposed stream');
    assert.equal(read(s,d,'ObjectName'),'');
    assert.equal(read(s,d,'HResult'),-2146232798);
});

test('closed primitive interface calls unbox the receiver once and reject null',()=>{
    const s=game();
    const equals=(a,b)=>s.comparisons.typed('System.Single',false,a,b);
    assert.equal(equals(s.boxes.wrap('System.Single',NaN),NaN),1);
    assert.equal(equals(s.boxes.wrap('System.Single',1),NaN),0);
    assert.equal(s.comparisons.typed('System.Byte',true,s.boxes.wrap('System.Byte',11),6),5);
    assert.equal(s.comparisons.typed('System.String',false,'hello',null),0);
    assert.throws(()=>equals(null,0),e=>e.$type==='System.NullReferenceException');
});
