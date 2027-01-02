// The generated player supplies managed frame IDs and IL positions. Browser
// and Lens VM stack strings, host paths and native addresses never participate.
function polyManagedFrames(S){
    const stack='System.Diagnostics.StackTrace',single='System.Diagnostics.StackFrame';
    const types=S.doc.types,table=types.$frames,files=types.$frameFiles||[];
    const ids=[],offsets=[],serials=[],last=new WeakMap(),methods=new Map();
    const origins=new Map(),constructors=new WeakSet();
    const constructor='System.Reflection.ConstructorInfo',routine='System.Reflection.MethodInfo';
    let cursor=-1,serial=0;
    function enter(id){
        ids[++cursor]=id;
        serials[cursor]=++serial;
        offsets[cursor]=-1;
    }
    function exit(){cursor--}
    function at(offset){offsets[cursor]=offset}
    function rowAt(n){return {id:ids[n],offset:offsets[n]}}
    function record(error){
        if(cursor<0||error?.managed!==true)return;
        let item=last.get(error);
        if(!item){item={list:[]};last.set(error,item)}
        // A rethrow can cross a filter, catch, finally and method boundary
        // inside one invocation. Count it once, retaining the throw site.
        if(item.serial===serials[cursor])return;
        item.list.push(rowAt(cursor));
        item.serial=serials[cursor];
    }
    function raised(error){
        last.delete(error);
        record(error);
        return error;
    }
    function current(){
        const id=ids[cursor],decl=table[id]?.declaration;
        if(!decl)return method(id);
        const key=decl.owner+'#'+decl.token;
        if(!origins.has(key)){
            if(!S.typeInfo&&types.$reflection)S.typeInfo=polyTypeInfo(S);
            const view=S.retainedAccessor?.(decl.owner,decl.token)??
                {...decl,$type:decl.ctor?constructor:routine,reflected:decl.owner};
            if(decl.ctor)constructors.add(view);
            origins.set(key,view);
        }
        return origins.get(key);
    }
    function method(id){
        const row=table[id];
        if(!row)return null;
        if(!methods.has(id)){
            // Share the ordinary reflection registry whenever it is linked.
            if(!S.typeInfo&&types.$reflection)S.typeInfo=polyTypeInfo(S);
            let value;
            if(row.ctor){
                if(types.$members?.[row.owner]?.ctors)
                    value=S.call('System.Type','GetConstructors',row.owner,[52]).find(m=>m.token===row.token);
            }else{
                value=S.retainedAccessor?.(row.owner,row.token);
                if(value?.definitions&&row.generic)
                    value=value.definitions.find(m=>m.id===id);
            }
            if(!value){
                const {points,...info}=row;
                value={...info,$type:row.ctor?constructor:routine,id,reflected:row.owner};
            }
            if(row.ctor)constructors.add(value);
            methods.set(id,value);
        }
        return methods.get(id);
    }
    function resolve(owner,token){
        const i=table.findIndex(m=>m.owner===owner&&m.token===token);
        return i<0?null:method(i);
    }
    function location(id,offset,read){
        let file=null,line=0,column=0;
        const points=table[id]?.points;
        if(read&&points){
            let first=0,end=points.length/4;
            while(first<end){
                const n=(first+end)>>>1;
                if(points[n*4]<=offset)first=n+1;else end=n;
            }
            if(first){
                const i=first*4-4;
                file=files[points[i+1]];line=points[i+2];column=points[i+3];
            }
        }
        return {file,line,column};
    }
    function snapshot(source,read){
        const {id,offset}=source??{id:null,offset:-1};
        return {$type:single,id,offset,...location(id,offset,read)};
    }
    function caption(x){
        const row=table[x.id];
        if(!row)return '<unknown method>';
        const args=(row.args||[]).join(', ');
        return row.owner+'.'+row.name+' ('+args+')';
    }
    function text(list){
        return list.filter(Boolean).map(x=>'  at '+caption(x)+
            (x.offset<0?'':' [0x'+x.offset.toString(16).padStart(5,'0')+']')+
            ' in '+(x.file||'<filename unknown>')+':'+x.line).join('\n');
    }
    function frames(skip,read){
        const list=[];
        for(let i=cursor-skip;i>=0;i--)list.push(snapshot(rowAt(i),read));
        return list;
    }
    function trace(name,x,args,sig){
        if(name==='.ctor'){
            let skip=0,read=false,items=null;
            for(let i=0;i<sig.length;i++){
                if(sig[i]==='t'&&args[i]!==S.scheduling.thread)
                    throw S.exception('Only the current thread is supported','System.NotImplementedException');
                if(sig[i]==='f')return {$type:stack,items:[args[i]]};
                if(sig[i]==='e'){
                    if(args[i]==null)throw S.exception('Exception cannot be null','System.ArgumentNullException');
                    items=last.get(args[i])?.list||[];
                }
                if(sig[i]==='b')read=!!args[i];
                if(sig[i]==='i')skip=args[i]|0;
            }
            if(skip<0)throw S.exception('Skip count must be non-negative','System.ArgumentOutOfRangeException');
            const result=items?items.slice(skip).map(v=>snapshot(v,read)):frames(skip,read);
            return {$type:stack,items:result};
        }
        if(x==null)S.nullCall();
        switch(name){
            case 'get_FrameCount':return x.items.length;
            case 'GetFrame':return x.items[args[0]]??null;
            case 'GetFrames':return S.boxes.tag(x.items,single+'[]');
            case 'ToString':return text(x.items);
        }
        throw S.exception('Unknown StackTrace member '+name,'System.NotSupportedException');
    }
    function frame(name,x,args,sig){
        if(name==='.ctor'){
            const skip=sig[0]==='i'?args[0]|0:0;
            const read=sig.endsWith('b')&&!!args[args.length-1];
            const index=cursor-skip;
            const f=snapshot(index>=0&&index<=cursor?rowAt(index):null,read);
            if(sig[0]==='s'){f.file=args[0];f.line=args[1];f.column=args[2]??0}
            return f;
        }
        if(x==null)S.nullCall();
        switch(name){
            case 'GetMethod':return method(x.id);
            case 'GetILOffset':return x.offset;
            case 'GetNativeOffset':return -1;
            case 'GetFileName':return x.file;
            case 'GetFileLineNumber':return x.line;
            case 'GetFileColumnNumber':return x.column;
            case 'ToString':return caption(x)+' at offset '+x.offset+' in file:line:column '+x.file+':'+x.line+':'+x.column;
        }
        throw S.exception('Unknown StackFrame member '+name,'System.NotSupportedException');
    }
    function unityTrace(prefix,strip='',logger=false){
        let result=prefix?prefix+'\n':'';
        for(let i=cursor;i>=0;i--){
            const id=ids[i],row=table[id];
            if(!row)continue;
            const label=row.label||row.owner+':'+row.name+' ()';
            // Unity trims its default forwarding handlers from a log
            // callback. Keep custom handlers and the user's call site.
            if(logger&&(/^UnityEngine\.(DebugLogHandler|Logger):/.test(label)))continue;
            logger=false;
            const {file,line}=location(id,offsets[i],true);
            result+=label;
            if(file){
                const path=strip&&file.startsWith(strip)?file.slice(strip.length):file;
                result+=' (at '+path+':'+line+')';
            }
            result+='\n';
        }
        return result;
    }
    function writeTrace(target,capacity,strip){
        if(!target||capacity<=0)return 0;
        const text=unityTrace('UnityEngine.Debug:ExtractStackTraceNoAlloc (byte*,int,string)',strip);
        const data=polyUtf8(text),count=Math.min(data.length,capacity-1);
        // Keep the terminating zero inside the supplied byte span. The
        // returned count excludes that terminator, even for short copies.
        const out=new Uint8Array(count+1);
        out.set(data.slice(0,count));
        S.pointers.transfer(target,out,true);
        return count;
    }
    function stackText(error){
        const item=last.get(error);
        if(!item)return error.managedTrace??null;
        const lines=text(item.list.map(s=>snapshot(s,true)));
        return item.previous?item.previous+'\n--- End of stack trace from previous location where exception was thrown ---\n'+lines:lines;
    }
    function format(error,depth=0){
        const message=S.exceptionMessage?S.exceptionMessage(error):error.managedMessage??error.message??'';
        const inner=error.inner&&error.inner!==error&&depth<32?' ---> '+format(error.inner,depth+1)+
            '\n   --- End of inner exception stack trace ---':'';
        const value=stackText(error);
        return error.$type+(message?': '+message:'')+inner+(value?'\n'+value:'');
    }
    function dispatch(error,previous){
        if(error?.managed)last.set(error,{list:[],previous});
        return error;
    }
    const target=e=>method(last.get(e)?.list[0]?.id);
    return {enter,exit,at,record,raised,current,resolve,trace,frame,stackText,format,target,dispatch,unityTrace,writeTrace,
        isConstructor:x=>constructors.has(x),
        environment:()=>text(frames(0,true)),stringify:x=>x.$type===stack?text(x.items):frame('ToString',x,[],'')};
}
