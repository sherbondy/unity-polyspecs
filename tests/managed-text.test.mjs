import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {polyScene} from '../tools/runtime.mjs';

function make(){
    const s=polyScene({v:1,nodes:[],types:{},managedText:true},[]);
    return (type,name,x,args,param)=>s.call(type,name,x,args,null,param);
}

test('character and string searches retain the distinct reverse-search contracts',()=>{
    const call=make(),any=(s,...args)=>call('System.String','LastIndexOfAny',s,args,'System.Char[]');
    const throws=type=>e=>e.$type==='System.'+type+'Exception';
    assert.equal(any('',[32],-5,4),-1);
    assert.equal(any('a b c',[32],3,1),3);
    assert.throws(()=>any('',null,-1,0),throws('ArgumentNull'));
    assert.throws(()=>any('a b',[32],3),throws('ArgumentOutOfRange'));
    assert.throws(()=>any('a b',[32],-1,0),throws('ArgumentOutOfRange'));
    assert.equal(call('System.String','LastIndexOf','a b',[' ',3],'System.String'),1);
    assert.throws(()=>call('System.Char','ConvertToUtf32',null,['\ud800a',0],'System.String'),throws('Argument'));
    assert.throws(()=>call('System.Char','ConvertToUtf32',null,[0xd800,97],'System.Char'),throws('ArgumentOutOfRange'));
    assert.throws(()=>call('System.Char','Parse',null,[null],'System.String'),throws('ArgumentNull'));
});

// Unity 6000.7.1f1 unityjit-macos. Compare the output, including every
// exception class, against Validation/Fixtures/ManagedText-6000.7.cs.txt.
test('managed string searches match the Mono player library over UTF-16 boundaries',()=>{
    const invoke=make(),out=[];
    function ask(type,name,x,args,param){
        try{out.push(String(invoke(type,name,x,args,param)))}
        catch(e){if(!e.$type)throw e;out.push(e.$type)}
    }
    for(const text of ["","a","A c.b","b.A ","oo oo","\uD83C\uDFA5b","\uD83C\uD83C","\uDFA5b","a\u0000b","\uD800"]){
        for(const chars of [null,[],[32,46],[0xd83c,0xdfa5],[98,33,97,0]])
        for(let from=-2;from<=text.length+2;from++){
            const call=(op,...args)=>ask("System.String",op,text,args,op.endsWith('Any')?'System.Char[]':'System.Char');
            call("IndexOfAny",chars,from);
            call("LastIndexOfAny",chars,from);
            for(let n=-1;n<=text.length+1;n++){
                call("IndexOfAny",chars,from,n);
                call("LastIndexOfAny",chars,from,n);
                call("IndexOf",98,from,n);
                call("LastIndexOf",98,from,n);
            }
        }
        for(let from=-1;from<=text.length+1;from++){
            for(const name of ["IsSurrogatePair","ConvertToUtf32","IsLowSurrogate"])
                    ask('System.Char',name,null,[text,from],'System.String');
        }
    }
    ask('System.Char','Parse',null,[null],'System.String');
    for(const name of ["IsSurrogatePair","ConvertToUtf32","IsLowSurrogate"])
        ask('System.Char',name,null,[null,0],'System.String');
    ask('System.String','Contains','x',[null],'System.String');
    assert.equal(out.length,9973);
    assert.equal(createHash('sha256').update(out.join('\n')+'\n').digest('hex'),
        '3c2215e9c459b2f52612bd481e2b66ec2096c803772b549be1a3427df376e6e9');
});
