import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const request='Networking.UnityWebRequest';
function fixture(){
    let cancels=0,reply;
    const s=polyScene({v:1,nodes:[],scenes:[{index:0,name:'Menu',path:'Assets/Menu.unity'}],webOrigins:['https://example.com']},[],{
        webRead(url,method,headers,limit,ticket){reply=ticket.finish;return ()=>{cancels++}}
    });
    const target=s.call(request,'Get',null,['https://example.com/level']);
    const call=(name,...args)=>s.call(request,name,target,args);
    return {s,target,call,cancels:()=>cancels,reply:data=>reply(data)};
}

test('A destroyed request retains its managed fields without keeping the transport alive',()=>{
    const {s,target,call,cancels}=fixture();
    const handler=call('get_downloadHandler');
    call('set_disposeDownloadHandlerOnDispose',0);
    const op=call('SendWebRequest');
    call('Dispose');
    assert.equal(cancels(),1);
    assert.equal(op.isDone,1);
    assert.equal(op.webRequest,target);
    assert.equal(call('get_downloadHandler'),handler);
    assert.equal(call('get_disposeDownloadHandlerOnDispose'),0);
    assert(!handler.disposed);
    for(const member of ['Abort','get_isDone','get_result','get_url','GetResponseHeaders'])
        assert.throws(()=>call(member),e=>e.$type==='System.NullReferenceException',member);
    call('set_disposeDownloadHandlerOnDispose',1);
    call('Dispose');
    assert(handler.disposed);
    call('Dispose');
    s.requests.close();
    assert.equal(cancels(),1);
});

test('Abort remains repeatable up to Dispose and ignores a late transport result',()=>{
    const {s,target,call,cancels,reply}=fixture();
    const op=call('SendWebRequest');
    let hits=0;
    s.call('AsyncOperation','add_completed',op,[{$nativeDelegate:()=>hits++}]);
    call('Abort'); call('Abort');
    assert.equal(call('get_result'),0);
    assert.equal(call('get_isDone'),0);
    assert.equal(op.isDone,0);assert.equal(cancels(),1);
    assert.equal(hits,0);
    reply({status:200,bytes:new Uint8Array([9])});
    assert.equal(target.ticket.packet,null);
    s.tick(.02);
    assert.equal(call('get_result'),2);assert.equal(op.isDone,1);
    assert.equal(hits,1);
    call('Dispose');
    s.tick(.02);
    assert.equal(target.result,2);
    assert.equal(hits,1);
    assert.equal(cancels(),1);
});

test('GetContent checks request lifetime and protocol status before casting to the handler',()=>{
    const {s,target,call,reply}=fixture();
    const content=(type,r)=>s.call('Networking.DownloadHandler'+type,'GetContent',null,[r]);
    const raises=type=>e=>e.$type==='System.'+type+'Exception';
    assert.throws(()=>content('Buffer',null),raises('NullReference'));
    assert.throws(()=>content('Buffer',target),raises('InvalidOperation'));
    call('SendWebRequest');
    reply({status:200,headers:[],bytes:new Uint8Array([79,75])});
    s.tick(.02);
    assert.equal(content('Buffer',target),'OK');
    assert.throws(()=>content('AudioClip',target),raises('InvalidCast'));
    assert.throws(()=>content('Texture',target),raises('InvalidCast'));
    call('set_disposeDownloadHandlerOnDispose',0);
    call('Dispose');
    assert.throws(()=>content('Buffer',target),raises('NullReference'));
    const other=fixture();
    other.call('SendWebRequest');
    other.reply({status:404,headers:[],bytes:new Uint8Array([65])});
    other.s.tick(.02);
    assert.equal(other.target.result,3);
    assert.throws(()=>other.s.call('Networking.DownloadHandlerTexture','GetContent',null,[other.target]),raises('InvalidOperation'));
});

test('Handler access distinguishes native pointer use from managed access after cleanup',()=>{
    const {s,call}=fixture();
    const raw='Networking.UploadHandlerRaw',download='Networking.DownloadHandler';
    const invoke=(type,target,name,...args)=>s.call(type,name,target,args);
    const missing=e=>e.$type==='System.NullReferenceException';
    const buffer=call('get_downloadHandler');
    call('Dispose');
    for(const member of ['get_error','get_isDone'])
        assert.throws(()=>invoke(download,buffer,member),missing);
    const data=invoke(raw,null,'.ctor',[97,98]);
    assert.deepEqual(Array.from(invoke('Networking.UploadHandler',data,'get_data')),[97,98]);
    invoke(raw,data,'Dispose');
    assert.equal(invoke('Networking.UploadHandler',data,'get_data'),null);
    assert.throws(()=>invoke('Networking.UploadHandler',data,'get_contentType'),missing);
    assert.throws(()=>invoke('Networking.UploadHandler',data,'get_progress'),missing);
    const script=invoke('Networking.DownloadHandlerScript',null,'.ctor');
    invoke(download,script,'Dispose');
    assert.equal(invoke(download,script,'get_data'),null);
    assert.equal(invoke(download,script,'get_text'),'');
    assert.throws(()=>invoke(download,script,'get_isDone'),missing);
});
