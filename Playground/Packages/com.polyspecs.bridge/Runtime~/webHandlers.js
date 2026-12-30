// Handlers belong to each UnityWebRequest until the corresponding
// dispose...OnDispose flag is changed. NativeArray views live only as long
// as their handler. Retain the managed byte[] copy to outlive it.
function polyWebHandlers(S,codec){
    const fail=msg=>{throw S.exception(msg)};
    const hooks=x=>S.doc.types?.$downloads?.[x.$type]||{};
    const ns='Networking.',bufferType=ns+'DownloadHandlerBuffer',fileType=ns+'DownloadHandlerFile';
    const textureType=ns+'DownloadHandlerTexture',clipType=ns+'DownloadHandlerAudioClip';
    function download(type=bufferType,args=[],instance=null){
        const [a,b]=args;
        const h=instance||{$type:type};
        Object.assign(h,{$download:true,kind:type,isDone:0,bytes:null,text:null,error:'',disposed:false,view:null});
        if(type===fileType){
            S.storage.fileKey(a);
            h.path=a;h.append=!!b;h.removeFileOnAbort=0;
        }
        if(type===ns+'DownloadHandlerScript'){
            if(args.length&&!a?.length)fail('Preallocated download buffer must not be empty');
            h.preallocated=a;h.scripted=true;
        }
        if(type===textureType){
            h.options=a?.$type===ns+'DownloadedTextureParams'?a:{$struct:true,flags:2+(a==null||a?1:0),mipmapCount:-1};
            h.texture=null;
        }
        if(type===clipType){
            h.audioType=b;h.audioClip=null;h.streamAudio=0;h.compressed=0;
        }
        return h;
    }
    function upload(a,contentType='',transfer=false,type=ns+'UploadHandlerRaw'){
        const h={$type:type,$upload:true,contentType:contentType??'',disposed:false,bytes:null,progress:0};
        if(type===ns+'UploadHandlerFile'){
            S.storage.fileKey(a);h.path=a;
        }else if(a?.$buffer){
            S.buffers.check(a);
            if(transfer&&!a.owns)fail('Cannot transfer ownership of a borrowed byte buffer');
            h.native={...a};h.transfer=!!transfer;
            if(transfer)h.m_Payload=h.native;
        }else if(a?.length){
            h.bytes=new Uint8Array(a);
            if(S.buffers)h.m_Payload={...S.buffers.borrow(h.bytes,1),owns:true};
        }
        return h;
    }
    function payload(h){
        if(!h)return null;
        if(h.disposed)fail('Upload handler disposed');
        if(h.path!=null)return new Uint8Array(S.storage.file('ReadAllBytes',[h.path]));
        if(h.native)return new Uint8Array(S.buffers.toArray(h.native));
        return h.bytes;
    }
    // DisposeNativeArray invalidates borrowed data without freeing the
    // caller's buffer. A NativeArray value copy shares this lifetime.
    function releaseData(slot){
        const value=S.get(slot);
        if(value?.block){
            value.block.live=false;
            value.block.data=null;
            S.write(slot,{$type:value.$type,$struct:true,$buffer:true,start:0,size:0,block:null});
        }
    }
    function releaseView(h){
        if(!h.view)return;
        h.view.block.live=false;h.view.block.data=null;h.m_NativeData=h.view=null;
    }
    function dispose(h){
        if(!h||h.disposed)return;
        h.disposed=true;
        if(h.kind===ns+'DownloadHandlerAssetBundle')h.parsed=h.bundle=null;
        if(h.transfer&&h.native?.block?.live)S.buffers.dispose(h.native);
        releaseView(h);
        h.m_Payload=h.native=h.bytes=h.text=h.preallocated=null;
        if(h.pipe)h.waitHeaders=h.parts=null;
    }
    function begin(h){
        if(h?.kind===fileType){
            if(!h.append||!S.storage.file('Exists',[h.path]))S.storage.file('WriteAllBytes',[h.path,[]]);
            h.started=true;
        }
    }
    function abort(h){
        // AssetBundle cancellation closes the native reader immediately.
        // This is independent of request delivery and does not mount,
        // expose or cache an archive.
        if(S.bundles&&h?.kind===S.bundles.handler&&!h.disposed)
            h.isDone=h.isDownloadComplete=1;
        if(h?.kind===fileType&&h.started&&h.removeFileOnAbort)S.storage.file('Delete',[h.path]);
    }
    function readText(x){
        if(x.text!=null)return x.text;
        let enc='utf-8';
        if(x.charset)try{enc=codec.charset(x.charset)}catch{}
        return x.text=x.bytes?codec.decode(x.bytes,enc,true):'';
    }
    function receive(h,bytes,headers){
        if(!h)return;
        if(h.disposed)fail('Download handler disposed');
        if(h.kind===fileType){
            let out=bytes;
            if(h.append){
                const saved=S.storage.file('ReadAllBytes',[h.path]);
                out=new Uint8Array(saved.length+bytes.length);
                out.set(saved);out.set(bytes,saved.length);
            }
            S.storage.file('WriteAllBytes',[h.path,out]);
            return;
        }
        h.text=null;
        h.charset=/\bcharset\s*=\s*["']?([^"';\s]+)/i.exec(headers.get('content-type')||'')?.[1];
        releaseView(h);
        h.bytes=bytes.length?bytes:null;
    }
    function scriptChunk(r){
        const h=r.downloadHandler,callbacks=hooks(h),data=h.bytes;
        if(!r.chunk){
            r.chunk={index:0};
            const length=r.response.get('content-length');
            if(length!=null&&/^\d+$/.test(length)){
                if(callbacks.ReceiveContentLengthHeader!=null)S.run(callbacks.ReceiveContentLengthHeader,[h,+length]);
                else if(callbacks.ReceiveContentLength!=null)S.run(callbacks.ReceiveContentLength,[h,+length|0]);
            }
        }
        // A callback can cancel or dispose the request synchronously.
        // In that case settle() has already released its transfer state.
        if(r.isDone)return false;
        if(h.disposed)fail('Download handler disposed');
        const offset=r.chunk.index;
        if(!r.isDone&&callbacks.ReceiveData!=null&&data&&offset<data.length){
            const output=h.preallocated||new Array(Math.min(data.length-offset,65536));
            const count=Math.min(output.length,data.length-offset);
            for(let i=0;i<count;i++)output[i]=data[offset+i];
            const accepted=S.run(callbacks.ReceiveData,[h,output,count]);
            if(r.isDone)return false;
            if(h.disposed)fail('Download handler disposed');
            if(!accepted)fail('Download handler rejected data');
            r.chunk.index+=count;
            r.downloadedBytes=r.chunk.index;
            const progress=callbacks.GetProgress==null?r.chunk.index/data.length:S.run(callbacks.GetProgress,[h]);
            if(r.isDone)return false;
            if(h.disposed)fail('Download handler disposed');
            r.operation.progress=r.downloadProgress=progress;
            if(r.chunk.index<data.length)return false;
        }
        if(!r.isDone&&callbacks.CompleteContent!=null)S.run(callbacks.CompleteContent,[h]);
        h.bytes=null;r.chunk=null;return true;
    }
    function image(h,packet){
        const {w,height,rgba}=packet,rows=packet.h??height;
        if(h.disposed||!Number.isInteger(w)||!Number.isInteger(rows)||rgba?.length!==4*w*rows)
            fail('Invalid decoded image');
        const levels=h.options.flags&2?(h.options.mipmapCount>0?h.options.mipmapCount:-1):1;
        const tex=S.pixels.call('.ctor',null,[w,rows,4,levels,!!(h.options.flags&4)],null,'levels');
        try{
            tex.data.set(rgba);
            tex.linear=!!(h.options.flags&4);
            S.pixels.call('Apply',tex,[!!(h.options.flags&2),!(h.options.flags&1)]);
            h.texture=tex;
        }catch(e){S.pixels.destroy(tex);throw e}
    }
    function nativeData(x){
        const id=hooks(x).GetNativeData;
        return id==null?null:S.run(id,[x]);
    }
    function scriptContents(x,text){
        // GetData and GetText both dispatch through GetNativeData. An
        // override of one does not change the base behaviour of the other.
        const data=nativeData(x);
        const bytes=data?.block?S.buffers.toArray(data):null;
        return text?readText({bytes,charset:x.charset}):bytes;
    }
    // The managed GetCheckedDownloader<T> checks the request first, then
    // casts the handler. Connection errors can still carry a response body.
    function checked(r,type){
        if(!r||r.disposed)throw S.exception('Expected a live UnityWebRequest','System.NullReferenceException');
        if(!r.isDone)throw S.exception('Cannot get content from an unfinished UnityWebRequest object','System.InvalidOperationException');
        if(r.result===3)throw S.exception(r.error,'System.InvalidOperationException');
        const h=r.downloadHandler;
        if(h&&h.kind!==type)throw S.exception('Unexpected download handler','System.InvalidCastException');
        if(!h||h.disposed)throw S.exception('Download handler missing or disposed','System.NullReferenceException');
        return h;
    }
    function call(type,name,x,args,param){
        const [a,b]=args,k=name.slice(4);
        if(type===ns+'DownloadedTextureParams'){
            if(name==='get_Default')return {$type:type,$struct:true,flags:3,mipmapCount:-1};
            const bit=k==='readable'?1:k==='mipmapChain'?2:4;
            if(name.startsWith('get_'))return +!!(x.flags&bit);
            x.flags=a?x.flags|bit:x.flags&~bit;return;
        }
        if(name==='.ctor'){
            if(type.startsWith(ns+'Upload'))return upload(a,'',b,type);
            return download(type,args,x);
        }
        if(name==='GetContent'){
            const h=checked(a,type);
            return type===textureType?h.texture:type===clipType?h.audioClip:readText(h);
        }
        // Some accessors only inspect managed fields or dispatch to a
        // script override. Only native calls require a live pointer.
        const reads=name==='get_data'||name==='get_text'||name==='get_nativeData';
        if(reads){
            const text=name==='get_text',bundle=x.kind===ns+'DownloadHandlerAssetBundle';
            if(x.kind===fileType||bundle&&name!=='get_nativeData'||x.kind===clipType&&text)
                throw S.exception((text?'String':'Raw data')+' access is not supported','System.NotSupportedException');
            if(x.$upload&&x.disposed)return null;
        }
        if(x.disposed&&!(x.scripted&&(reads||!name.startsWith('get_')))&&
            !(x.kind===ns+'DownloadHandlerAssetBundle'&&name==='get_nativeData'))
            throw S.exception('Transfer handler is disposed','System.NullReferenceException');
        if(name==='set_contentType'){
            if(/[\r\n\0]/.test(a))fail('Invalid Content-Type header');
            x.contentType=a??'';return;
        }
        if(name==='set_removeFileOnAbort'||name==='set_streamAudio'||name==='set_compressed'){
            x[k]=+!!a;return;
        }
        if(reads){
            if(x.$upload){
                // Unity exposes a managed copy only when the handler owns
                // the source. A borrowed native view still uploads its bytes.
                if(x.path!=null||x.native&&!x.transfer)return null;
                const bytes=payload(x);
                return bytes?.length?Array.from(bytes):null;
            }
            if(x.scripted){
                if(name==='get_nativeData'){
                    const data=nativeData(x);
                    return {...data,$type:'Unity.Collections.NativeArray`1+ReadOnly',$buffer:true,$struct:true,
                        readOnly:true,block:data?.block??null,size:data?.size??0,start:data?.start??0};
                }
                const text=name==='get_text',id=hooks(x)[text?'GetText':'GetData'];
                return id==null?scriptContents(x,text):S.run(id,[x]);
            }
            if(name==='get_data')return x.bytes?Array.from(x.bytes):null;
            if(name==='get_text')return readText(x);
            const reader='Unity.Collections.NativeArray'+String.fromCharCode(96)+'1+ReadOnly';
            if(!x.bytes)return {$type:reader,$buffer:true,$struct:true,block:null,start:0,size:0,readOnly:true};
            if(!x.view)x.m_NativeData=x.view=S.buffers.borrow(x.bytes,1);
            return {...x.view,$type:reader,readOnly:true};
        }
        // Base calls from a DownloadHandlerScript override.
        if(name==='ReceiveData')return 1;
        if(name==='GetProgress')return 0;
        if(name==='ReceiveContentLengthHeader'&&hooks(x).ReceiveContentLength!=null)
            return S.run(hooks(x).ReceiveContentLength,[x,a?.$i64?a.lo|0:a|0]);
        if(name==='CompleteContent'||name.startsWith('ReceiveContentLength'))return;
        if(name==='GetNativeData')return {$type:'Unity.Collections.NativeArray`1',$buffer:true,$struct:true,block:null,start:0,size:0};
        if(name==='GetData'||name==='GetText')return scriptContents(x,name==='GetText');
        if(name.startsWith('get_')&&Object.prototype.hasOwnProperty.call(x,k))return x[k];
        fail('Unsupported transfer handler operation '+name);
    }
    return {call,checked,download,upload,payload,begin,abort,receive,scriptChunk,image,dispose,releaseData,textureType,clipType};
}
