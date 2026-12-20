// Guid fields have mixed endianness in managed byte arrays. Keep the
// canonical value for dictionary keys and convert at the byte boundary.
function polyGuids(S){
    const empty='00000000-0000-0000-0000-000000000000';
    const value=id=>({$type:'System.Guid',$struct:true,id:id||empty});
    const order=[3,2,1,0,5,4,7,6,8,9,10,11,12,13,14,15];
    const fail=(type,message)=>{throw S.exception(message,'System.'+type)};
    function entropy(n){
        if(S.adapter?.random)return S.adapter.random(n);
        if(typeof crypto==='undefined'||typeof crypto.getRandomValues!=='function')
            fail('PlatformNotSupportedException','Secure random bytes unavailable');
        return crypto.getRandomValues(new Uint8Array(n));
    }
    // Mono requests a single Int32 seed by managed address.
    function fill(dst,n){
        if(!dst?.$ref||n!==4)fail('NotSupportedException','Expected an Int32 seed');
        const bytes=entropy(n);
        S.write(dst,bytes[0]|bytes[1]<<8|bytes[2]<<16|bytes[3]<<24);
    }
    const hex=(x,n)=>(x>>>0).toString(16).padStart(n,'0').slice(-n);
    function fromBytes(bytes){
        if(bytes==null)fail('ArgumentNullException','Missing Guid bytes');
        if(bytes.length!==16)fail('ArgumentException','A Guid requires 16 bytes');
        const a=Array.isArray(bytes)||ArrayBuffer.isView(bytes)?bytes:bytes.values;
        const pos=bytes.first||0;
        return compact(order.map(i=>hex(a[pos+i],2)).join(''));
    }
    function toBytes(x){
        const digits=x.id.replace(/-/g,'');
        return order.map(i=>parseInt(digits.slice(2*i,2*i+2),16));
    }
    function compact(s){
        return value([s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-'));
    }
    function parts(args){
        const tail=args.length===4?args[3]:args.slice(3);
        if(tail==null)fail('ArgumentNullException','Missing Guid bytes');
        if(tail.length!==8)fail('ArgumentException','The final Guid field requires 8 bytes');
        return compact(hex(args[0],8)+hex(args[1],4)+hex(args[2],4)+tail.map(n=>hex(n,2)).join(''));
    }
    function text(s){
        if(typeof s==='string'||s==null)return s;
        let out='';
        for(let i=0;i<s.length;i++){S.step();out+=String.fromCharCode(s.values[s.first+i])}
        return out;
    }
    function parse(data,required){
        const raw=text(data);
        if(typeof raw!=='string')return null;
        let input=raw.trim().toLowerCase(),style=input.includes('-')?'d':'n';
        if(input[0]==='{'&&input.endsWith('}')){
            style=input.includes(',')?'x':'b';input=input.slice(1,-1);
        }
        if(input[0]==='('&&input.endsWith(')')){style='p';input=input.slice(1,-1)}
        if(required!==undefined&&style!==text(required)?.toLowerCase())return null;
        if(style==='x'){
            const list=input.replace(/\s/g,'').split(',');
            if(list.length!==11||list[3][0]!=='{'||!list[10].endsWith('}'))return null;
            list[3]=list[3].slice(1);list[10]=list[10].slice(0,-1);
            if(list.some(s=>!/^0x[0-9a-f]+$/.test(s)))return null;
            const numbers=list.map(s=>parseInt(s,16));
            if(numbers.some((n,i)=>n>(i<3?4294967295:255)))return null;
            return parts(numbers);
        }
        if(style==='n'&&/^[0-9a-f]{32}$/.test(input))return compact(input);
        if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(input))return null;
        return value(input);
    }
    function format(x,style){
        const id=x.id;
        switch((text(style)||'d').toLowerCase()){
            case 'd':return id;
            case 'n':return id.replace(/-/g,'');
            case 'b':return '{'+id+'}';
            case 'p':return '('+id+')';
            case 'x':{
                const parts=id.split('-'),bytes=(parts[3]+parts[4]).match(/../g);
                return '{0x'+parts.slice(0,3).join(',0x')+',{0x'+bytes.join(',0x')+'}}';
            }
        }
        fail('FormatException','Unknown Guid format');
    }
    function write(view,bytes){
        if(view.length<bytes.length)return 0;
        for(let i=0;i<bytes.length;i++)view.values[view.first+i]=bytes[i];
        return 1;
    }
    function call(name,target,args){
        let [a,b,c]=args;
        if(a?.$box)a=a.value;
        const x=S.get(target);
        switch(name){
            case 'NewGuid':{
                const data=entropy(16);
                data[7]=data[7]&15|64;data[8]=data[8]&63|128;
                return fromBytes(data);
            }
            case 'ToString':return format(x,a);
            case 'ToByteArray':{
                const bytes=toBytes(x);
                return S.boxes?S.boxes.tag(bytes,'System.Byte[]'):bytes;
            }
            case 'TryWriteBytes':return write(a,toBytes(x));
            case 'TryFormat':{
                const s=format(x,c),ok=write(a,s.split('').map(ch=>ch.charCodeAt(0)));
                S.write(b,ok?s.length:0);return ok;
            }
            case 'op_Equality':case 'op_Inequality':return +((a.id===b.id)===(name==='op_Equality'));
            case 'Equals':return +(a?.$type===x.$type&&a?.id===x.id);
            case 'GetHashCode':{
                const bytes=toBytes(x);
                return bytes.reduce((sum,v,i)=>sum^v<<((i%4)*8),0);
            }
            case 'CompareTo':{
                if(a==null)return 1;
                if(a.$type!==x.$type)fail('ArgumentException','Expected a Guid');
                return x.id===a.id?0:x.id>a.id?1:-1;
            }
        }
        const exact=name==='ParseExact'||name==='TryParseExact',trying=name==='TryParse'||name==='TryParseExact';
        if(!trying&&(a==null||exact&&b==null))fail('ArgumentNullException','Missing Guid input or format');
        const item=name==='.ctor'&&args.length>1?parts(args):
            name==='.ctor'&&typeof a!=='string'?fromBytes(a):parse(a,exact?b:undefined);
        if(trying){S.write(exact?c:b,item||value());return +!!item}
        if(!item)fail('FormatException','Invalid Guid');
        if(target?.$ref)S.write(target,item);
        return item;
    }
    // UnityEngine.GUID serializes the low nibble of each word first.
    // Keep the four managed fields as-is so Unity owns comparison and hash.
    const reverse=s=>s.split('').reverse().join('');
    function unity(text){
        const o={$type:'GUID',$struct:true};
        const valid=typeof text==='string'&&/^[0-9a-f]{32}$/i.test(text);
        for(let i=0;i<4;i++)o['m_Value'+i]=valid?parseInt(reverse(text.slice(i*8,i*8+8)),16):0;
        return o;
    }
    function unityText(input){
        const x=S.get(input);
        return [0,1,2,3].map(i=>reverse(hex(x['m_Value'+i],8))).join('');
    }
    function createUnity(){
        return unity(call('NewGuid',null,[]).id.replace(/-/g,''));
    }
    return {call,value,parse,format,fill,entropy,unity,unityText,createUnity};
}
