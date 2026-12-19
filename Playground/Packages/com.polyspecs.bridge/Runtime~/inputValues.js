// Unity Input System stores a TypeCode alongside an eight-byte union.
// Never infer a boxed control value's width from its JavaScript number.
function polyInputValues(S){
    const type='InputSystem.Utilities.PrimitiveValue',long=S.i64;
    const types=['Empty',null,null,'Boolean','Char','SByte','Byte','Int16','UInt16','Int32','UInt32','Int64','UInt64','Single','Double'];
    const code=t=>typeof t==='string'?types.indexOf(t.replace(/^System\./,'')):-1;
    const fail=(message,kind='ArgumentException')=>{throw S.exception(message,'System.'+kind)};
    const empty=()=>({$type:type,$struct:true,type:0,value:0});
    function cast(k,v,from=k){
        if(from===11||from===12){
            if(k===11||k===12)return long.from(v);
            if(k>=13||k===3)v=long.value(v,from===12);
        }
        switch(k){
            case 0:return 0;
            case 3:return +(from===13?!(Math.abs(v)<Math.pow(2,-146)):!!v);
            case 4:return from===4||from>=7&&from<=12?v&65535:0;
            case 5:return v<<24>>24;
            case 6:return v&255;
            case 7:return v<<16>>16;
            case 8:return v&65535;
            case 9:return v|0;
            case 10:return v>>>0;
            case 11:case 12:return long.from(v);
            case 13:return Math.fround(v);
            case 14:return +v;
            default:fail('Unknown primitive TypeCode '+k);
        }
    }
    function make(k,v,from=k){
        if(typeof k==='string')k=code(k);
        if(typeof from==='string')from=code(from);
        return {$type:type,$struct:true,type:k,value:cast(k,v,from)};
    }
    function integer(s,hex){
        const negative=s[0]==='-',digits=hex?s:s.replace(/^[+-]/,'');
        const norm=digits.replace(/^0+/,'')||'0';
        const max=hex?'ffffffffffffffff':negative?'9223372036854775808':'9223372036854775807';
        if(norm.length>max.length||norm.length===max.length&&norm.toLowerCase()>max)return;
        if(hex)return long.make(parseInt(norm.slice(-8),16),parseInt(norm.slice(0,-8)||'0',16));
        let n=0;
        for(let i=0;i<norm.length;i++)n=long.op('add',long.op('mul',n,10),norm.charCodeAt(i)-48);
        return negative?long.neg(n):n;
    }
    function parse(s){
        if(s==null||s==='')return empty();
        if(/^(true|false)$/i.test(s))return make(3,s.toLowerCase()==='true');
        const value=s.trim();
        if(/^[+-]?Infinity$/.test(value))return make(14,Number(value));
        if(/[.eE]/.test(value)&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)&&Number.isFinite(+value))return make(14,+value);
        const hex=/^0x[0-9a-fA-F]+$/.test(value);
        if(hex||/^[+-]?\d+$/.test(value)){
            const n=integer(hex?value.slice(2):value,hex);
            if(n!==undefined)return make(11,n);
        }
        fail('Unknown Input System primitive literal','NotImplementedException');
    }
    function object(x){
        if(x==null)return empty();
        if(typeof x==='string')return parse(x);
        if(x.$box&&x.$type===type)return x.value;
        const t=S.boxes.name(x),k=code(t);
        if(k<3)fail('Unsupported primitive object '+t);
        return make(k,x.$box?x.value:x);
    }
    const data=new DataView(new ArrayBuffer(8));
    function bits(x){
        const k=x.type,v=x.value;
        if(k===11||k===12)return [v?.$i64?v.lo|0:v|0,v?.$i64?v.hi:Math.floor(v/4294967296)|0];
        if(k===14)data.setFloat64(0,v,true);
        else if(k===13)data.setFloat32(0,v,true);
        else return [k===3||k===5?v&255:k===7?v&65535:v|0,0];
        return [data.getInt32(0,true),k===13?0:data.getInt32(4,true)];
    }
    function equals(x,y){
        if((x?.type||0)!==(y?.type||0))return 0;
        const a=bits(x),b=bits(y);
        return +(a[0]===b[0]&&a[1]===b[1]);
    }
    function text(x){
        const v=x.value;
        switch(x.type){
            case 3:return v?'true':'false';
            case 4:return "'"+String.fromCharCode(v)+"'";
            case 11:case 12:return long.string(v,x.type===12);
            case 13:case 14:return S.numbers.format('System.'+types[x.type],v,'G',S.numbers.info('get_InvariantInfo',null,[]));
            default:return x.type?String(v):'';
        }
    }
    function call(name,x,args,generic,target,param){
        const [a,b]=args;
        x=x?.$box?x.value:x;
        if(!x?.type)x=empty();
        switch(name){
            case '.ctor':case 'op_Implicit':{
                const item=args.length?make(param,a):empty();
                if(target?.$ref)S.write(target,item);
                return item;
            }
            case 'get_type':case 'GetTypeCode':return x.type;
            case 'get_isEmpty':return +!x.type;
            case 'ConvertTo':return make(a,x.value,x.type);
            case 'FromObject':return object(a);
            case 'FromString':return parse(a);
            case 'From':return make(generic,a);
            case 'Equals':{
                if(a==null)return 0;
                if(a.$type===type)return equals(x,a.$box?a.value:a);
                return code(S.boxes.name(a))>=3?equals(x,object(a)):0;
            }
            case 'op_Equality':return equals(a,b);
            case 'op_Inequality':return +!equals(a,b);
            case 'GetHashCode':{
                const [lo,hi]=bits(x);
                return x.type*397^(hi===-2147483648&&!lo?0:lo^hi);
            }
            case 'ToObject':return x.type?S.boxes.wrap('System.'+types[x.type],x.value):null;
            case 'ToString':return text(x);
            case 'ToType':case 'ToDateTime':fail('No conversion from PrimitiveValue','NotSupportedException');break;
            case 'ToDecimal':return S.decimal.call('.ctor',null,[cast(14,x.value,x.type)],'System.Decimal','System.Double');
            default:
                if(name.startsWith('To'))return cast(code(name.slice(2)),x.value,x.type);
                if(name.startsWith('From'))return make(name.slice(4),a);
                fail('Unknown primitive method '+name,'NotSupportedException');
        }
    }
    return {call,make,cast,code};
}
