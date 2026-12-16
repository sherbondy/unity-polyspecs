// Local resources ship inside the signed Lens. Defer request notifications to
// the next game frame and preserve object identity across all loading paths.
function polyResourceFiles(S){
    const pending=[],files=S.doc.textAssets.map(r=>asset(r,false));
    function asset(record,runtime){
        return {$type:'TextAsset',$asset:true,$clone:runtime,name:record.name,record,
            toString(){return record.text}};
    }
    function raw(text){
        if(typeof Base64!=='undefined')return Array.from(Base64.decode(text));
        // The exported script also runs in the offline comparison harness.
        const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        const out=[];
        for(let i=0,bits=0,value=0;i<text.length&&text[i]!=='=';i++){
            value=value<<6|chars.indexOf(text[i]);bits+=6;
            if(bits>=8)out.push((value>>(bits-=8))&255);
        }
        return out;
    }
    function call(name,x,text){
        if(name==='.ctor'){
            // Unity 6000.2 consumes one UTF-16 pair after a high surrogate,
            // even if that pair is malformed. A leading BOM stays in bytes.
            const source=(text??'').replace(/[\ud800-\udbff][\s\S]?|[\udc00-\udfff]/g,
                p=>p.length===2&&p.charCodeAt(1)>=0xdc00&&p.charCodeAt(1)<=0xdfff?p:'\ufffd');
            const body=source.charCodeAt(0)===0xfeff?source.slice(1):source;
            return asset({name:'',text:body,source,size:polyUtf8(source).length},true);
        }
        if(!x||x.$dead)throw S.exception('TextAsset is missing or destroyed');
        if(name==='get_asset')return x.asset;
        const r=x.record;
        if(name==='get_text'||name==='ToString')return r.text;
        if(name==='get_bytes')return r.bytes?Array.from(r.bytes):r.raw?raw(r.raw):polyUtf8(r.source??r.text);
        if(name==='get_dataSize')return r.size;
        throw S.exception('Unsupported file operation '+name);
    }
    function request(value){
        const op={$type:'ResourceRequest',progress:0,isDone:0,priority:0,allowSceneActivation:1,
            asset:value,frame:S.time.frameCount};
        pending.push(op);return op;
    }
    function tick(){
        if(!pending.length)return;
        // Callbacks may queue a new request. Never retire those in this frame.
        let end=0;
        while(end<pending.length&&pending[end].frame<S.time.frameCount)end++;
        const ready=pending.splice(0,end).sort((a,b)=>b.priority-a.priority);
        for(const op of ready){
            op.isDone=1;op.progress=1;
            const listeners=op.completed;op.completed=null;
            if(listeners)S.broadcast(listeners,[op]);
        }
    }
    const clone=original=>{
        const result=asset(original.record,true);
        result.name=original.name+'(Clone)';
        return result;
    };
    return {call,asset,files,clone,request,tick};
}
