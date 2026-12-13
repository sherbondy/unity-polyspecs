import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {pkg} from '../tools/runtime.mjs';

const keyboard=runInNewContext(readFileSync(pkg+'/Runtime~/liveKeyboard.js','utf8')+';polyLiveKeyboard');
function player(){
    const messages=[],sessions=[];
    const client=keyboard(m=>messages.push({...m}),opts=>{
        const session={...opts,updates:[],closed:0};
        sessions.push(session);
        return {update:(...args)=>session.updates.push(args),close(){session.closed++;session.dismiss()}};
    });
    const open=(request=3,fields={})=>client.apply({op:'open',request,e:2,layout:'Text',value:'go',selectAll:true,...fields});
    const sync=(revision,value,request=3,e=2)=>client.apply({op:'sync',e,request,revision,value});
    return {open,sync,messages,sessions,client};
}
test('A client ignores late keystrokes after a replacement, resync or dismissal',()=>{
    const {open,messages,sessions,client}=player();
    open();
    const a=sessions[0];
    assert.equal(a.anchor,0);assert.equal(a.focus,2);
    a.change('go');assert.equal(messages.length,0);
    open(4,{selectAll:false});
    const b=sessions[1];
    assert.equal(a.closed,1);assert.equal(b.anchor,2);
    a.change('stale');a.submit();
    client.apply({op:'close',request:3,e:2});assert.equal(b.closed,0);
    b.change('x\r\ny\t');b.submit();b.dismiss();b.submit();
    assert.equal(b.closed,1);
    assert.deepEqual(messages.map(m=>[m.request,m.op,m.revision,m.value]),[[4,'change',1,'xy'],[4,'submit',2,'xy']]);
    open(5);client.close();sessions[2].change('stale');
    assert.equal(messages.length,2);
});
test('Only current revisions update the client and masked requests are rejected',()=>{
    const {open,messages,sessions,sync}=player();
    for(const layout of ['Password','Pin','Unknown'])open(1,{layout});
    assert.equal(sessions.length,0);
    open();
    const active=sessions[0];
    active.change('b#');active.change('b#ay');
    sync(1,'b');sync(2,'stale',2);sync(2,'stale',3,1);
    assert.equal(active.updates.length,0);
    sync(2,'bay');
    assert.deepEqual(active.updates,[['bay',3,3]]);
    active.change('bay');active.dismiss();
    assert.equal(messages.length,3);
    assert.equal(messages[2].op,'dismiss');
    assert.equal(messages[2].value,'bay');
    assert.equal(active.closed,0);
});
test('Length limits cannot split a surrogate pair and keyboard failure releases focus',()=>{
    const {open,sessions,messages}=player();
    open();
    sessions[0].change('a'.repeat(1023)+'🚀');
    assert.equal(messages[0].value.length,1023);
    sessions[0].error();
    assert.equal(messages[1].op,'dismiss');
    assert.equal(sessions[0].closed,1);
});
