import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function player(program,rows=[],more={}){
    const $frames=program.map((fn,i)=>({
        owner:'Game',name:'Call'+i,token:0x6000001+i,flags:20,args:[],...rows[i]
    }));
    return polyScene({v:1,nodes:[],valueContracts:true,types:{$frames,$reflection:{},$frameFiles:['Stage.cs'],...more}},program,{});
}
const at=(r,skip=0,file=true)=>r.frames.frame('.ctor',null,[skip,file],'ib');
const stack=(r,err,skip=0)=>r.frames.trace('.ctor',null,[err,skip,true],'eib');
const inspect=(r,f)=>r.frames.frame('GetMethod',f,[]);
const error='System.Exception';

test('managed locations use the last visible sequence point before each IL offset',()=>{
    const s=player([
        r=>{r.frames.at(15);return r.run(1,[])},
        r=>{r.frames.at(17);return [at(r,0),at(r,1),at(r,2),at(r,0,false),r.frames.environment()]},
    ],[{points:[2,0,9,13,16,0,11,8]},{points:[3,0,19,5,17,0,22,17,38,0,24,1]}]);
    const [a,b,c,d,trace]=s.run(0,[]);
    assert.deepEqual([a.line,a.column,a.file,a.offset],[22,17,'Stage.cs',17]);
    assert.deepEqual([b.line,b.column,b.file,b.offset],[9,13,'Stage.cs',15]);
    assert.equal(inspect(s,a).name,'Call1');
    assert.equal(inspect(s,c),null);
    assert.deepEqual([d.line,d.column,d.file,d.offset],[0,0,null,17]);
    assert.match(trace,/Call1.*Stage.cs:22\n.*Call0.*Stage.cs:9/);
    assert.equal(s.frames.current(),null);
});

test('missing symbols preserve IL, do not invent source lines or expose host JS frames',()=>{
    const s=player([r=>{
        r.frames.at(302);
        const f=at(r);
        assert.equal(f.file,null);assert.equal(f.line,0);assert.equal(f.offset,302);
        assert.equal(r.frames.frame('GetNativeOffset',f,[]),-1);
        assert.equal(inspect(r,f),r.frames.current());
        const none=r.exception('constructed only');
        assert.equal(r.call(error,'get_TargetSite',none,[]),null);
        assert.equal(r.call(error,'get_StackTrace',none,[]),null);
        assert.equal(stack(r,none).items.length,0);
        return r.frames.environment();
    }]);
    assert.doesNotMatch(s.run(0,[]),/file:\/\/|node:|evalmachine|\.m?js:/);
});

test('the trace ends at the handler, includes recursion and preserves the throw line on rethrow',()=>{
    const s=player([
        r=>{try{r.frames.at(3);r.run(1,[])}catch(e){if(!r.catchable(e))throw e;return e}},
        r=>{try{r.frames.at(7);r.run(2,[2])}catch(e){
            if(!r.catchable(e))throw e;
            assert.equal(stack(r,e).items.length,4);
            r.frames.at(8);throw e;
        }},
        (r,[left])=>{if(left){r.frames.at(13);return r.run(2,[left-1])}
            r.frames.at(25);throw r.exception('fallen','System.InvalidOperationException')},
    ]);
    const e=s.run(0,[]);
    assert.deepEqual(Array.from(stack(s,e).items,x=>x.offset),[25,13,13,7,3]);
    assert.deepEqual(Array.from(stack(s,e,2).items,x=>x.offset),[13,7,3]);
    assert.equal(s.call(error,'get_TargetSite',e,[]).name,'Call2');
    assert.equal(s.call(error,'get_Message',e,[]),'fallen');
    assert.equal(s.frames.current(),null);
});

test('explicit throw resets the trace and captured dispatch keeps the previous text separately',()=>{
    const s=player([
        r=>{r.frames.at(12);throw r.exception('again')},
        (r,[e])=>{r.frames.at(24);throw r.exception(e)},
        (r,[e])=>{r.frames.at(48);throw r.frames.dispatch(e,r.frames.stackText(e))},
    ]);
    let error;
    try{s.run(0,[])}catch(e){error=e}
    assert.deepEqual(Array.from(stack(s,error).items,v=>v.offset),[12]);
    assert.throws(()=>s.run(1,[error]),e=>e===error);
    assert.deepEqual(Array.from(stack(s,error).items,v=>v.offset),[24]);
    assert.throws(()=>s.run(2,[error]),e=>e===error);
    assert.deepEqual(Array.from(stack(s,error).items,v=>v.offset),[48]);
    assert.match(s.frames.stackText(error),/Call1[\s\S]*previous location[\s\S]*Call2/);
});

test('GetCurrentMethod keeps the declaration and a frame keeps the constructed method',()=>{
    const s=player([r=>[r.frames.current(),inspect(r,at(r))]],[{
        owner:'Box<Int>',name:'Move',generic:['String'],
        declaration:{owner:'Box',name:'Move',token:0x6000001,open:true,definitions:[],generic:['!!0']}
    }]);
    const [a,b]=s.run(0,[]);
    assert.equal(a.owner,'Box');assert.equal(b.owner,'Box<Int>');
    assert.equal(a.token,b.token);
    assert.notEqual(a,b);
    const [again,closed]=s.run(0,[]);
    assert.equal(again,a);assert.equal(closed,b);
});

test('no frame table is needed by programs without a diagnostic consumer',()=>{
    const s=polyScene({v:1,nodes:[],types:{}},[r=>r.frames],{});
    assert.equal(s.run(0,[]),undefined);
});
