// Unity stores Hash128 as two little-endian unsigned words. Keep both
// words lossless across native storage, boxed values and the string form.
function polyHashes(S){
    const views=polyStorageViews(S),word=views.codec('UInt64');
    const fail=message=>{throw S.exception(message,'System.ArgumentException')};
    const make=(u64_0=0,u64_1=0)=>({$type:'Hash128',$struct:true,u64_0,u64_1});
    const pair=x=>x?.$box?x.value:x;
    function bytes(hash){
        const data=new Uint8Array(16),view=new DataView(data.buffer);
        word.write(view,0,hash?.u64_0??0);word.write(view,8,hash?.u64_1??0);
        return data;
    }
    function read(data){
        const v=new DataView(data.buffer,data.byteOffset,16);
        return make(word.read(v,0),word.read(v,8));
    }
    function text(hash){
        let s='';
        for(const n of bytes(hash))s+=n.toString(16).padStart(2,'0');
        return s;
    }
    function parse(value){
        const data=new Uint8Array(16);
        // The engine consumes pairs of UTF-8 bytes, replacing invalid
        // hex digits with zero and dropping any trailing half-byte.
        const source=polyUtf8((value??'').slice(0,32));
        const hex=n=>n>=48&&n<=57?n-48:n>=65&&n<=70?n-55:n>=97&&n<=102?n-87:0;
        for(let i=0;i<16&&i*2+1<source.length;i++)
            data[i]=hex(source[i*2])*16+hex(source[i*2+1]);
        return read(data);
    }
    function compare(x,y){
        return S.i64.compare(x?.u64_0??0,y?.u64_0??0,true)||S.i64.compare(x?.u64_1??0,y?.u64_1??0,true);
    }
    function code(x){
        const h=new DataView(bytes(x).buffer);
        return h.getUint32(0,true)^h.getUint32(4,true)^h.getUint32(8,true)^h.getUint32(12,true);
    }
    function content(kind,shape,args){
        const [a,b,c]=args;
        if(kind==='text')return new Uint8Array(polyUtf8(a??''));
        if(kind==='address'){
            const length=S.i64.value(b,true);
            if(!length)return new Uint8Array(0);
            return S.pointers.bytes(a,length);
        }
        if(!shape)fail('Hash128 input must be blittable');
        const source=kind==='value'?[S.get(a)]:a;
        if(source==null)throw S.exception('Missing input','System.ArgumentNullException');
        const stride=views.codec(shape).size;
        const start=b??0,count=c??(source.$buffer?S.buffers.count(source):source.length);
        const length=count*stride;
        if(!Number.isSafeInteger(length)||start<0||count<0||length>32*1024*1024||
            start+count>(source.$buffer?S.buffers.count(source):source.length))fail('Bad start/count arguments');
        const data=new Uint8Array(length);
        views.write({data},{offset:0,length},shape,source,start);
        return data;
    }
    function call(name,target,args,kind,shape){
        const [a,b,c,d]=args,x=S.get(target);
        switch(name){
            case '.ctor':{
                const h=args.length===4?make(S.i64.make(a,b),S.i64.make(c,d)):make(a,b);
                if(target?.$ref)S.write(target,h);
                return h;
            }
            case 'get_isValid':return +(compare(x,null)!==0);
            case 'Parse':return parse(a);
            case 'ToString':return text(x);
            case 'GetHashCode':return code(x);
            case 'Equals':return +(pair(a)?.$type==='Hash128'&&compare(x,pair(a))===0);
            case 'CompareTo':return pair(a)?.$type==='Hash128'?compare(x,pair(a)):1;
            case 'op_Equality':return +(compare(a,b)===0);
            case 'op_Inequality':return +(compare(a,b)!==0);
            case 'op_LessThan':return +(compare(a,b)<0);
            case 'op_GreaterThan':return +(compare(a,b)>0);
            case 'Compute':case 'Append':{
                const value=bytes(name==='Compute'?null:x);
                const input=content(kind,shape,args);
                if(!S.adapter.archive||S.adapter.archive.hash(input,value)!==16)
                    throw S.exception('Missing native Hash128 support or oversized input','System.NotSupportedException');
                const result=read(value);
                if(name==='Compute')return result;
                if(target?.$ref)S.write(target,result);else Object.assign(x,result);
                return;
            }
        }
        fail('Unexpected hash operation '+name);
    }
    return {make,bytes,read,text,parse,compare,code,call};
}
