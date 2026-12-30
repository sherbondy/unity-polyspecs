// Back FileStream with the same private volumes used for saves, bundled
// assets and web downloads. Handles on a file share its bytes, never their
// cursor. A quota failure keeps the last successfully persisted contents.
function polyFileStreams(S){
    const raw=S.storage.rawFile,openFiles=new Map(),limit=16*1024*1024;
    const arg='ArgumentException',range='ArgumentOutOfRangeException',io='IO.IOException';
    function fail(message,type=io){throw S.exception(message,'System.'+type)}
    function valid(path){
        if(path==null)fail('Path is required','ArgumentNullException');
        if(path==='')fail('Empty path',arg);
        return S.storage.fileKey(path);
    }
    const norm=n=>n?.$i64?Number(S.i64.string(n,false)):n;
    function size(n){
        if(!Number.isSafeInteger(n)||n<0)fail('Invalid file position',range);
        return n;
    }
    function check(path,access,share){
        const key=valid(path),node=openFiles.get(key);
        if(node)for(const h of node.handles)
            if((h.share&access)!==access||(share&h.access)!==h.access)fail('Sharing violation');
        if((access&6)&&(key.startsWith('stream/')||key.startsWith('fonts/')))fail('Packaged files are read-only','UnauthorizedAccessException');
        return node;
    }
    function resize(node,n){
        if(n>limit)fail('Open game files are limited to 16 MiB');
        if(n>node.bytes.length){
            const bytes=new Uint8Array(Math.min(limit,Math.max(256,n,node.bytes.length*2)));
            bytes.set(node.bytes.subarray(0,node.length));
            node.bytes=bytes;
        }
        if(n>node.length)node.bytes.fill(0,node.length,n);
        node.length=n;
        node.dirty=true;
    }
    function flush(node){
        if(!node.dirty||node.deleted)return;
        raw('WriteAllBytes',[node.path,node.bytes.subarray(0,node.length)]);
        node.dirty=false;
    }
    function open(h,[path,mode,access=mode===6?2:3,share=1,buffer=4096,options=0],asyncFlag){
        if(mode<1||mode>6||access<1||access>3||share&~23||buffer<=0)fail('Invalid file options',range);
        if(mode===6&&access!==2||access===1&&(mode===1||mode===2||mode===5))fail('File mode does not allow this access',arg);
        if(asyncFlag)options=options?0x40000000:0;
        if(options&0x4000)fail('OS file encryption is not available','PlatformNotSupportedException');
        if(S.volumes)path=S.volumes.relative(path);
        const key=valid(path);
        if(S.volumes)S.volumes.open(path,access);
        let node=check(path,access,share);
        const exists=!!node||raw('Exists',[path]);
        if(!exists&&(mode===3||mode===5))fail('No such file','IO.FileNotFoundException');
        if(mode===1&&exists)fail('File already exists');
        const fresh=!exists||mode===2||mode===5;
        if(!node){
            const bytes=fresh?new Uint8Array(0):Uint8Array.from(S.storage.bytes(path));
            if(bytes.length>limit)fail('Open game files are limited to 16 MiB');
            node={path,key,handles:new Set(),bytes,length:bytes.length,dirty:false};
        }
        if(fresh){
            raw('WriteAllBytes',[path,[]]);
            node.length=0;node.dirty=false;
        }
        const floor=mode===6?node.length:0;
        Object.assign(h,{node,share,access,position:floor,floor,path,closed:false,locks:[],options});
        node.handles.add(h);
        openFiles.set(key,node);
        return h;
    }
    function close(h){
        if(h.closed||!h.node)return;
        const node=h.node;
        h.closed=true;
        try{
            if(h.options&0x4000000){
                raw('Delete',[node.path]);
                node.deleted=true;
            }else flush(node);
        }finally{
            node.handles.delete(h);
            h.locks=[];
            if(node.deleted||node.handles.size===0){
                if(openFiles.get(node.key)===node)openFiles.delete(node.key);
            }
            h.node=null;
        }
    }
    function locked(h,start,end){
        for(const peer of h.node.handles){
            if(peer!==h&&peer.locks.some(([a,b])=>start<b&&end>a))fail('File range is locked');
        }
    }
    function validateArray(arr,i,n){
        if(arr==null)fail('Expected a buffer','ArgumentNullException');
        if(i<0||n<0)fail('Invalid offset or count',range);
        if(i>arr.length-n)fail('Offset and count exceed the array',arg);
    }
    function call(name,values,asyncFlag=false){
        const [h,a,b,c]=values;
        switch(name){
            case '.ctor':open(h,values.slice(1),asyncFlag);return;
            case 'get_Name':return h.path;
            case 'get_CanRead':return +(!h.closed&&!!(h.access&1));
            case 'get_CanWrite':return +(!h.closed&&!!(h.access&2));
            case 'get_CanSeek':return +!h.closed;
            case 'get_IsAsync':return +!!(h.options&0x40000000);
            case 'Dispose':close(h);return;
        }
        if(h.closed)fail('Cannot access a closed file','ObjectDisposedException');
        const node=h.node,n=node.length,pos=h.position;
        switch(name){
            case 'get_Length':return n;
            case 'get_Position':return pos;
            case 'set_Position':case 'Seek':{
                const from=name==='Seek'?b:0;
                if(from<0||from>2)fail('Invalid seek origin',arg);
                const next=norm(a)+(from===2?n:from===1?pos:0);
                if(next<0&&name==='set_Position')fail('Invalid position',range);
                if(next<h.floor)fail('Seek before start of file or append range');
                h.position=size(next);return next;
            }
            case 'Lock':case 'Unlock':{
                const start=size(norm(a)),end=start+size(norm(b));
                if(name==='Lock'){locked(h,start,end);h.locks.push([start,end])}
                else{
                    const i=h.locks.findIndex(([x,y])=>x===start&&y===end);
                    if(i<0)fail('File range is not locked');
                    h.locks.splice(i,1);
                }
                return;
            }
            case 'Flush':flush(node);return;
            case 'Read':case 'ReadByte':{
                if(name==='Read')validateArray(a,b,c);
                if(!(h.access&1))fail('File is not readable','NotSupportedException');
                const amount=Math.min(Math.max(0,n-pos),name==='Read'?c:1);
                locked(h,pos,pos+amount);
                h.position+=amount;
                if(name==='ReadByte')return amount?node.bytes[pos]:-1;
                for(let i=0;i<amount;i++)a[b+i]=node.bytes[pos+i];
                return amount;
            }
            case 'SetLength':case 'WriteByte':case 'Write':{
                if(name==='Write')validateArray(a,b,c);
                if(!(h.access&2))fail('File is not writable','NotSupportedException');
                if(name==='SetLength'){
                    const length=size(norm(a));
                    if(length<h.floor)fail('Cannot truncate existing data on an append handle');
                    locked(h,Math.min(n,length),Math.max(n,length));
                    resize(node,length);
                    h.position=Math.min(pos,length);return;
                }
                const amount=name==='Write'?c:1;
                if(!amount)return;
                locked(h,pos,pos+amount);
                if(pos+amount>n)resize(node,pos+amount);
                if(name==='WriteByte')node.bytes[pos]=a;
                else for(let i=0;i<amount;i++)node.bytes[pos+i]=a[b+i];
                h.position+=amount;
                node.dirty=true;
                if(h.options&0x80000000)flush(node);
                return;
            }
            default:fail('Unsupported stream operation '+name,'NotSupportedException');
        }
    }
    function file(name,args){
        const [path,dest]=args;
        if(name==='Exists')return raw(name,args);
        const reading=name==='ReadAllBytes'||name==='ReadAllText'||name==='Copy';
        const moving=name==='Move'||name==='Delete';
        const node=check(path,reading?1:moving?4:2,reading?1:moving?7:1);
        if(node)flush(node);
        if(name==='Move'||name==='Copy')check(dest,2,0);
        const value=raw(name,args);
        if(node&&moving){
            openFiles.delete(node.key);
            if(name==='Move'){
                node.path=dest;node.key=valid(dest);openFiles.set(node.key,node);
            }else node.deleted=true;
        }else if(node&&!reading){
            node.bytes=Uint8Array.from(S.storage.bytes(path));
            node.length=node.bytes.length;
        }
        return name==='ReadAllBytes'&&S.boxes?S.boxes.tag(value,'System.Byte[]'):value;
    }
    function shutdown(){
        let failed;
        for(const node of Array.from(openFiles.values()))for(const h of Array.from(node.handles)){
            try{close(h)}catch(error){failed??=error}
        }
        if(failed)throw failed;
    }
    function reserve(paths){
        for(const path of paths){
            const node=openFiles.get(valid(path));
            if(node)fail('File is in use');
        }
    }
    return {call,file,shutdown,reserve};
}
