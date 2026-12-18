// A trusted manifest is part of the signed Lens. Never parse the downloaded
// bytes as a document. Only the exact binary fields listed below can be set.
function polyContentQueue(manifest,doc,tracks,host){
    function check(ok){if(!ok)throw Error('Invalid content manifest')}
    const {base,pages,entries}=manifest;
    check(manifest.version===1&&typeof base==='string'&&base.endsWith('/')&&
        Array.isArray(pages)&&pages.length&&Array.isArray(entries)&&entries.length);
    let total=0,expected=0;
    for(const [hash,size] of pages){
        check(/^[0-9a-f]{64}$/.test(hash)&&Number.isInteger(size)&&size>0&&size<=2097152);
        total+=size;
    }
    function destination(kind,key){
        const own=(m,k)=>m&&Object.prototype.hasOwnProperty.call(m,k);
        if(kind==='audio'&&own(tracks,key)&&tracks[key].encoded===true)return [tracks[key],'bytes'];
        if(kind==='image')return [doc.textures,key];
        if(kind==='v'||kind==='i'){
            check(own(doc.meshes,key));
            return [doc.meshes[key],kind];
        }
        check(Number.isInteger(key)&&key>=0);
        if(kind==='mesh')return [doc.mutableMeshes?.[key],'bytes'];
        if(kind==='body')return [doc.collisionMeshes?.[key],'body'];
        if(kind==='collider')return [doc.collisionMeshes,key];
        throw Error('Unknown content type');
    }
    const targets=entries.map(([kind,key,size])=>{
        const [row,k]=destination(kind,key);
        check(row&&Object.prototype.hasOwnProperty.call(row,k)&&row[k]===null&&
            Number.isInteger(size)&&size>=1&&size<=2147483647);
        expected+=size;
        return {row,k,size,binary:kind==='audio'||(host.binary&&kind!=='image')};
    });
    check(Number.isSafeInteger(total)&&expected===total);
    let next=0,item=0,received=0,buffer=null,offset=0;
    let elapsed=0,wait=0,token=0,attempt=0,pending=false,stopped=false,closed=false;
    function report(state,reason=''){host.status(state,received,total,next,pages.length,reason)}
    function fail(id,reason){
        if(closed||id!==token)return;
        token++;pending=false;
        if(attempt>=3){stopped=true;report('failed',reason)}
        else{wait=attempt;report('retry',reason)}
    }
    function apply(bytes){
        let i=0;
        while(i<bytes.length){
            const dest=targets[item];
            if(!buffer)buffer=new Uint8Array(dest.size);
            const n=Math.min(dest.size-offset,bytes.length-i);
            buffer.set(bytes.subarray(i,i+n),offset);i+=n;offset+=n;
            if(offset!==dest.size)continue;
            dest.row[dest.k]=dest.binary?buffer:host.encode(buffer);
            item++;buffer=null;offset=0;
        }
    }
    function verified(id,bytes){
        if(closed||id!==token)return;
        // Once verified, a decoder or allocation exception is fatal. Retrying
        // a half-applied block would append to the wrong destination.
        try{apply(bytes)}
        catch(e){closed=true;report('fatal','decode');return}
        token++;received+=bytes.length;next++;pending=false;attempt=0;
        if(next===pages.length){
            closed=true;check(item===targets.length&&offset===0);
            report('ready');host.finish();
        }else report('loading');
    }
    function request(){
        const id=++token,[hash,size]=pages[next];
        const url=base+hash+'.bin';
        attempt++;pending=true;elapsed=0;
        report('loading');
        let reason='network';
        try{
            host.fetch(url,{method:'GET',redirect:'error'}).then(response=>{
                if(closed||token!==id)return;
                if(response.status!==200||response.url&&response.url!==url){
                    reason='HTTP '+response.status;throw Error(reason);
                }
                reason='download';
                return response.bytes().then(bytes=>{
                    if(closed||token!==id)return;
                    reason='size';
                    if(bytes.length!==size)throw Error(reason);
                    reason='hash';
                    return host.digest(bytes).then(digest=>{
                        if(closed||token!==id)return;
                        let actual='';
                        for(const n of new Uint8Array(digest))actual+=n.toString(16).padStart(2,'0');
                        if(actual!==hash)throw Error(reason);
                        verified(id,bytes);
                    });
                });
            }).catch(error=>{
                if(closed&&next===pages.length&&id+1===token)host.fault?.(error);
                else fail(id,reason);
            });
        }catch(error){fail(id,reason)}
    }
    function update(dt){
        if(closed||stopped)return;
        if(pending){elapsed+=dt;if(elapsed>45)fail(token,'timeout');return}
        wait-=dt;
        if(wait<=0)request();
    }
    function retry(){
        if(closed||!stopped)return;
        stopped=false;attempt=0;wait=0;update(0);
    }
    function close(){closed=true;token++;buffer=null}
    return {update,retry,close};
}

function polyContentStart(manifest,doc,tracks,anchor,done,log){
    const local=manifest.base.startsWith('http:');
    const banner=global.scene.createSceneObject('PolySpecs content');
    banner.setParent(anchor);
    banner.getTransform().setLocalPosition(new vec3(0,0,-75));
    const text=banner.createComponent('Component.Text');
    text.size=29;text.twoSided=true;text.depthTest=false;text.setRenderOrder(1000001);
    text.horizontalAlignment=HorizontalAlignment.Center;text.verticalAlignment=VerticalAlignment.Center;
    let queue;
    function close(){queue?.close();if(!isNull(banner))banner.destroy()}
    if(local&&!global.deviceInfoSystem?.isEditor()){
        text.text='Content needs HTTPS on SPECS';
        log('FAULT Simulator content URL on a device');
        return {close};
    }
    const internet=require('LensStudio:InternetModule');
    queue=polyContentQueue(manifest,doc,tracks,{
        fetch:(url,init)=>internet.fetch(url,init),digest:data=>crypto.subtle.digest('SHA-256',data),
        binary:true,encode:data=>Base64.encode(data),
        status(state,received,total,index,count,reason){
            if(state==='loading')text.text='Loading   '+Math.floor(100*received/total)+'%';
            if(state==='retry'||state==='failed'||state==='fatal'){
                text.text=state==='retry'?'Reconnecting':state==='failed'?'Content unavailable\nTap to retry':'Content could not open';
                log('Content '+state+' '+(index+1)+'/'+count+' '+reason);
            }
            if(state==='ready')log('Content verified '+count+' pages, '+total+' bytes');
        },
        finish(){close();done()},
        fault:error=>log('FAULT starting content '+error)
    });
    return {update:queue.update,retry:queue.retry,close};
}
