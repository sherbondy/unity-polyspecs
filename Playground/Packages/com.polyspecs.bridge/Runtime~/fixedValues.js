// Inline containers copy their contents (unlike a NativeArray handle).
// Store the exact UTF-8 octets. All string offsets and capacity checks are
// byte-based, even when the source contains surrogate pairs or embedded NULs.
function polyFixedValues(M,S){
    const {copy}=M;
    const ns='Unity.Collections.',rune=ns+'Unicode+Rune';
    const fail=why=>{throw S.exception('Unity.Collections: '+why)};
    const scalar=n=>({$type:rune,$struct:true,value:n});
    const zero=(type,capacity,def,stride)=>({$type:type,$struct:true,$fixed:true,values:[],
        text:type.startsWith(ns+'FixedString'),zero:def,capacity,stride});
    const encode=polyUtf8;
    function read(bytes,i){
        const a=bytes[i];
        if(i<0||a===undefined)return [-1,0];
        if(a<128)return [a,1];
        if(a<194||a>=245)return [65533,1];
        const n=a<224?2:a<240?3:4;
        let c=a&(127>>n);
        for(let j=1;j<n;j++){
            const b=bytes[i+j];
            if((b&192)!==128)return [65533,1];
            c=(c<<6)|(b&63);
        }
        if((n===3&&c<2048)||(n===4&&c<65536)||c>1114111||c>=55296&&c<=57343)return [65533,1];
        return [c,n];
    }
    function decode(bytes){
        let result='';
        for(let i=0;i<bytes.length;){
            const [ch,n]=read(bytes,i);
            result+=String.fromCodePoint(ch);i+=n;
        }
        return result;
    }
    function bytesOf(input){
        if(input?.$fixed)return input.values;
        if(input?.$textStorage)return S.nativeText.bytes(input);
        if(input?.$type===rune)return encode(String.fromCodePoint(input.value));
        return encode(input==null?'':String(input));
    }
    function compare(a,b){
        for(let i=0;i<a.length&&i<b.length;i++)if(a[i]!==b[i])return a[i]<b[i]?-1:1;
        return Math.sign(a.length-b.length);
    }
    function code(bytes){
        let n=5381;
        for(let i=bytes.length-1;i>=0;i--)n=(Math.imul(n,33)+bytes[i])|0;
        return n;
    }
    function decimal(x,sep){
        const v=Math.fround(x);
        if(!v||!Number.isFinite(v))return String(v);
        const [s,e]=Math.abs(v).toExponential(6).split('e'),k=Number(e);
        const digits=s.replace('.','').replace(/0+$/,'');
        const mark=String.fromCharCode(sep??46);
        const sign=v<0?'-':'';
        if(k< -4||k+1-digits.length>4)return sign+digits[0]+(digits.length>1?mark+digits.slice(1):'')+
            'E'+(k<0?'-':'+')+String(Math.abs(k)).padStart(2,'0');
        if(k<0)return sign+'0'+mark+'0'.repeat(-1-k)+digits;
        if(k+1<digits.length)return sign+digits.slice(0,k+1)+mark+digits.slice(k+1);
        return sign+digits.padEnd(k+1,'0');
    }
    function assign(x,bytes,truncate=false){
        x.values=[];
        if(bytes.length<=x.capacity){x.values=bytes.slice();return 0}
        if(truncate){
            let n=x.capacity;
            while(n>0&&(bytes[n]&192)===128)n--;
            x.values=bytes.slice(0,n);
        }
        return 1;
    }
    function append(x,bytes){
        if(bytes.length+x.values.length>x.capacity)return 1;
        x.values.push(...bytes);return 0;
    }
    function room(x,n){
        if(!Number.isInteger(n)||n<0||n>x.capacity)fail('fixed capacity exceeded');
    }
    function bounds(arr,i,n=1){
        if(!Number.isInteger(i)||i<0||n<0||i+n>arr.length)fail('index or range outside fixed value');
    }
    function extend(x,n){
        room(x,n);
        if(n<x.values.length)x.values.length=n;
        else while(x.values.length<n)x.values.push(copy(x.zero));
    }
    function sub(x,bytes){return {...x,values:bytes}}
    function find(text,part,start,dist,back){
        const last=text.length-part.length;
        const from=back?Math.min(start??last,last):Math.max(0,start??0);
        const end=back?Math.max(0,from-dist+1):Math.min(last,from+dist-1);
        outer:for(let i=from;back?i>=end:i<=end;back?i--:i++){
            for(let j=0;j<part.length;j++)if(text[i+j]!==part[j])continue outer;
            return i;
        }
        return -1;
    }
    function methods(name,args,sig){
        const x=S.get(args[0]),[a,b,c]=args.slice(1).map(S.get),data=x.values;
        const type=sig.split(',')[1];
        switch(name){
            case 'ConvertToString':return decode(data);
            case 'EffectiveSizeOf':return data.length+3;
            case 'ComputeHashCode':return code(data);
            case 'AppendRawByte':return append(x,[a&255]);
            case 'Append':{
                if(type==='Char')return append(x,encode(String.fromCharCode(a)));
                if(type==='Single')return append(x,encode(decimal(a,b)));
                if(type==='UInt32'||type==='Int32')return append(x,encode(String(type==='UInt32'?a>>>0:a|0)));
                if(type==='Int64'||type==='UInt64')return append(x,encode(S.i64.string(a,type==='UInt64')));
                const raw=bytesOf(a);
                if(a?.$type!==rune||b===undefined)return append(x,raw);
                if(b<0||!Number.isInteger(b))fail('invalid rune repeat count');
                for(let i=0;i<b;i++)if(append(x,raw))return 1;
                return 0;
            }
            case 'AppendFormat':{
                const parts=args.slice(2).map(s=>decode(bytesOf(S.get(s))));
                const text=decode(bytesOf(a)).replace(/\{\{|\}\}|\{(\d)\}/g,(full,i)=>
                    i===undefined?full[0]:parts[Number(i)]??'');
                return append(x,encode(text));
            }
            case 'CopyFrom':case 'CopyFromTruncated':return assign(x,bytesOf(a),name==='CopyFromTruncated');
            case 'Substring':{
                const n=b??data.length-a;
                bounds(data,a,n);return sub(x,data.slice(a,a+n));
            }
            case 'Equals':return +(compare(data,bytesOf(a))===0);
            case 'CompareTo':return compare(data,bytesOf(a));
            case 'IndexOf':case 'LastIndexOf':return find(data,bytesOf(a),b,c??2147483647,name==='LastIndexOf');
            case 'Contains':return +(find(data,bytesOf(a),0,data.length+1,false)>=0);
            case 'StartsWith':case 'EndsWith':{
                const part=bytesOf(a),offset=name==='EndsWith'?data.length-part.length:0;
                return +(offset>=0&&part.every((v,i)=>data[offset+i]===v));
            }
            case 'Read':case 'Peek':{
                const [ch,n]=read(data,a);
                if(name==='Read')S.write(args[1],a+n);
                return scalar(ch);
            }
            case 'Write':{
                const raw=bytesOf(b);
                if(a<0||a+raw.length>data.length)return 1;
                for(let j=0;j<raw.length;j++)data[a+j]=raw[j];
                S.write(args[1],a+raw.length);return 0;
            }
            case 'TrimStart':case 'TrimEnd':case 'Trim':{
                const text=decode(data);
                return sub(x,encode(name==='TrimStart'?text.trimStart():name==='TrimEnd'?text.trimEnd():text.trim()));
            }
            case 'ToLowerAscii':return sub(x,data.map(n=>n>=65&&n<=90?n+32:n));
            case 'ToUpperAscii':return sub(x,data.map(n=>n>=97&&n<=122?n-32:n));
        }
        fail('unsupported fixed string operation '+name);
    }
    // A FixedList compares its element records byte by byte, including
    // padding. This differs from IEquatable<T> and from a numeric sort.
    function records(name,target,args,shape){
        const [a,b]=args.map(S.get),binary=name.startsWith('op_');
        const x=binary?a:S.get(target),y=binary?b:a?.$box?a.value:a;
        const p=S.pointers,n=x.values.length,width=p.width(shape);
        const at=(v,m)=>m?p.bytes(p.array(v.values,shape),m*width):[];
        if(name==='GetHashCode')return code(at(x,n));
        if(!y?.$fixed||y.text||width!==y.stride)return +(name==='op_Inequality');
        const m=y.values.length,common=Math.min(n,m);
        const l=at(x,common),r=at(y,common);
        let d=0;
        for(let i=0;i<l.length&&!d;i++)d=l[i]-r[i];
        if(!d)d=Math.sign(n-m);
        return name==='CompareTo'?d:+(name==='op_Inequality'?d!==0:d===0);
    }
    function asList(x,src,dst){
        const p=S.pointers;
        const ref=x?.$ref?x:S.ref([x],0);
        return p.reference(p.local(ref,src),dst);
    }
    // Inline data belongs to its containing value. Resolve every
    // access through the original address so that a struct assignment
    // remains visible through previously issued pointers and spans.
    function address(name,target,args,layout){
        const p=S.pointers,ref=target??args[0],x=S.get(ref);
        const [start,capacity,element]=layout[4],width=p.width(element);
        if(name==='AddRange'||name==='AddRangeNoResize'){
            const [a,b]=args.map(S.get),span=args.length===1,n=span?a.length:b;
            if(!Number.isInteger(n)||n<0||n>capacity-x.values.length)fail('invalid range for fixed list');
            if(!n)return;
            const src=span?S.memoryViews.address(a,element):a;
            p.check(src,n*width);
            const values=Array.from({length:n},(_,i)=>p.load(p.add(src,i*width),element));
            for(let i=0;i<n;i++)x.values.push(values[i]);
            if(ref?.$ref)S.write(ref,x);
            return;
        }
        const location=ref?.$ref?ref:S.ref([x],0);
        const ptr=p.add(p.local(location,layout),start);
        const ro=name==='AsReadOnlySpan'||name==='GetUnsafeReadOnlyPtr';
        const data=p.window(ptr,layout[0]-start,ro);
        if(name==='GetUnsafePtr'||name==='GetUnsafeReadOnlyPtr')return data;
        return S.memoryViews.fromPointer(ro?'System.ReadOnlySpan`1':'System.Span`1',data,x.values.length,element);
    }
    // A ref returned by a stream, span or unsafe operation can point
    // directly into a packed record. Mutations must reach those bytes.
    function readItem(ref,i){
        const data=S.get(ref).values;
        bounds(data,i);
        return copy(data[i]);
    }
    function element(ref,i){
        const data=S.get(ref).values;
        bounds(data,i);
        if(ref?.$pointer&&ref.shape?.[4]){
            const [start,,layout]=ref.shape[4],p=S.pointers;
            return p.reference(p.add(ref.$pointer,start+i*p.width(layout)),layout);
        }
        return S.ref(data,i);
    }
    function call(type,name,target,args,sig,initial){
        const extension=type===ns+'FixedStringMethods',ref=extension?args[0]:target;
        const layout=ref?.shape?.[4];
        if(ref?.$pointer&&layout){
            if(name==='ElementAt')return element(ref,S.get(args[0]));
            if(/^(?:set_|TryResize|Clear|Add|Insert|Remove|Append|CopyFrom|Write)/.test(name)){
                const v=S.get(ref);
                try{return invoke(type,name,extension?target:v,extension?[v,...args.slice(1)]:args,sig,initial)}
                finally{S.write(ref,v)}
            }
        }
        return invoke(type,name,target,args,sig,initial);
    }
    function invoke(type,name,target,args,sig,initial){
        if(type===ns+'FixedStringMethods')return methods(name,args,sig);
        const x=S.get(target),[a,b]=args.map(S.get),data=x?.values;
        if(name==='.ctor'&&type.endsWith('+Enumerator')){
            const result={$type:type,$struct:true,$enumerator:true,items:copy(a),index:0,current:a.text?scalar(0):copy(a.zero)};
            if(target?.$ref)S.write(target,result);
            return result;
        }
        if(type===rune){
            if(name==='.ctor'||name==='op_Implicit'){
                const ch=scalar(a);
                if(target?.$ref)S.write(target,ch);
                return ch;
            }
            if(name==='IsDigit')return +(a.value>=48&&a.value<=57);
            if(name==='Equals')return +(x.value===a?.value);
            if(name==='get_Value'||name==='GetHashCode')return x.value;
            if(name==='LengthInUtf8Bytes')return bytesOf(x).length;
            return +((a.value===b.value)===(name==='op_Equality'));
        }
        if(name==='get_UTF8MaxLengthInBytes')return Number(/String(\d+)Bytes/.exec(type)[1])-3;
        if(name==='.ctor'||name==='op_Implicit'){
            if(initial.text){
                const src=bytesOf(a);
                const times=a?.$type===rune?b:1;
                if(times<0||times*src.length>initial.capacity)fail('text exceeds fixed capacity');
                for(let i=0;i<times;i++)append(initial,src);
            }else{
                room(initial,a.values.length);
                initial.values=a.values.map(copy);
            }
            if(target?.$ref)S.write(target,initial);
            return initial;
        }
        if(name==='op_Equality'||name==='op_Inequality'){
            const same=compare(bytesOf(a),bytesOf(b))===0;
            return +(same===(name==='op_Equality'));
        }
        switch(name){
            case 'get_Capacity':return x.capacity;
            case 'set_Capacity':if(a!==x.capacity)fail('cannot change fixed capacity');return;
            case 'get_Length':return data.length;
            case 'set_Length':extend(x,a);return;
            case 'TryResize':
                if(a<0||a>x.capacity)return 0;
                extend(x,a);return 1;
            case 'get_IsEmpty':return +!data.length;
            case 'get_Value':case 'ToString':return decode(data);
            case 'GetHashCode':return code(data);
            case 'Clear':data.length=0;return;
            case 'get_Item':bounds(data,a);return copy(data[a]);
            case 'set_Item':bounds(data,a);data[a]=x.text?b&255:copy(b);return;
            case 'ElementAt':return element(target,a);
            case 'Add':case 'AddNoResize':case 'AddReplicate':{
                const n=name==='AddReplicate'?b:1;
                if(n<0)fail('negative repeat count');
                room(x,data.length+n);
                for(let i=0;i<n;i++)data.push(x.text?a&255:copy(a));
                return;
            }
            case 'Insert':bounds(data,a,0);room(x,data.length+1);data.splice(a,0,copy(b));return;
            case 'InsertRangeWithBeginEnd':case 'InsertRange':{
                const count=name==='InsertRange'?b:b-a;
                if(count<0)fail('negative insert count');
                bounds(data,a,0);room(x,data.length+count);
                data.splice(a,0,...Array.from({length:count},()=>copy(x.zero)));return;
            }
            case 'RemoveAt':case 'RemoveRange':case 'RemoveAtSwapBack':case 'RemoveRangeSwapBack':{
                const size=b??1;
                bounds(data,a,size);
                if(name.endsWith('SwapBack')){
                    const n=Math.min(size,data.length-a-size);
                    for(let i=0;i<n;i++)data[a+i]=data[data.length-n+i];
                    data.length-=size;
                }else data.splice(a,size);
                return;
            }
            case 'ToArray':return data.map(copy);
            case 'ToNativeArray':{
                const result=S.buffers.make(ns+'NativeArray`1',data.length,a,x.zero,x.stride);
                for(let i=0;i<data.length;i++)S.buffers.put(result,i,data[i]);
                return result;
            }
            case 'CompareTo':return compare(data,bytesOf(a));
            case 'Equals':return +((a?.$fixed||a?.$textStorage||typeof a==='string')&&compare(data,bytesOf(a))===0);
            case 'GetEnumerator':
                return {$type:type+'+Enumerator',$struct:true,$enumerator:true,items:copy(x),index:0,current:null};
            case 'Reset':x.index=0;x.current=null;return;
            case 'Dispose':return;
            case 'MoveNext':{
                const items=x.items.values;
                if(x.index>=items.length)return 0;
                if(x.items.text){
                    const [n,step]=read(items,x.index);
                    x.current=scalar(n);x.index+=step;
                }else x.current=copy(items[x.index++]);
                return 1;
            }
            case 'get_Current':return copy(x.current);
        }
        fail('unsupported inline value operation '+name);
    }
    return {call,zero,element,readItem,compare,address,asList,records,decode,read,code,bytesOf,rune:scalar};
}
