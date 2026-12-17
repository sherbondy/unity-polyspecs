// JsonUtility does not read a type tag from disk. Follow the field types
// chosen by the managed compiler, including on overwrite and for lists.
function polyJsonData(M,S,schema){
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    function fail(message){throw S.exception(message,'System.ArgumentException')}
    const nil=()=>Object.create(null);
    // A typed number is never a property supplied by the file. Retain its
    // decimal text across the JS boundary for all 64 bits of a game ID.
    class Literal{constructor(text){this.text=text}}
    const token=/"(?:[^"\\\u0000-\u001f]|\\.)*"|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|-?Infinity|NaN|true|false|null/y;
    function parse(src){
        if(!/(?:[0-9]{16}|Infinity|NaN)/.test(src)){
            try{return JSON.parse(src)}catch(_){fail('Invalid JSON')}
        }
        let i=0;
        function next(){
            while(i<src.length&&(src[i]===' '||src[i]==='\t'||src[i]==='\r'||src[i]==='\n'))i++;
            return src[i];
        }
        function literal(){
            token.lastIndex=i;
            const m=token.exec(src);
            if(!m)fail('Invalid JSON literal');
            const s=m[0];
            i+=s.length;
            if(s[0]==='"'){
                try{return JSON.parse(s)}catch(_){fail('Invalid JSON string')}
            }
            if(s==='null')return null;
            if(s==='true'||s==='false')return s==='true';
            if(/^-?[0-9]{16,}$/.test(s))return new Literal(s);
            return Number(s);
        }
        function item(depth){
            S.step();
            if(depth>64)fail('Invalid JSON depth');
            const c=next(),array=c==='[';
            if(!array&&c!=='{')return literal();
            const end=array?']':'}',output=array?[]:nil();
            i++;
            if(next()===end){i++;return output}
            for(;;){
                if(array){
                    if(output.length>=100000)fail('Invalid JSON array');
                    output.push(item(depth+1));
                }else{
                    if(next()!=='"')fail('Invalid JSON key');
                    const key=literal();
                    if(next()!==':')fail('Invalid JSON member');
                    i++;output[key]=item(depth+1);
                }
                if(next()===end){i++;return output}
                if(src[i++]!==',')fail('Invalid JSON delimiter');
            }
        }
        const v=item(0);
        if(next()!==undefined)fail('Invalid JSON suffix');
        return v;
    }
    function integer(s,unsigned){
        const negative=s[0]==='-';
        if(negative&&unsigned)return 0;
        const digits=negative?s.slice(1):s;
        const max=unsigned?'18446744073709551615':negative?'9223372036854775808':'9223372036854775807';
        if(digits.length>max.length||digits.length===max.length&&digits>max)fail('JSON integer is out of range');
        let lo=0,hi=0;
        for(let i=0;i<digits.length;i++){
            const a=lo*10+(digits.charCodeAt(i)-48);
            hi=(hi*10+Math.floor(a/4294967296))>>>0;lo=a>>>0;
        }
        const n=S.i64.make(lo,hi);
        return negative?S.i64.neg(n):n;
    }
    function num(type,value,writing){
        if(type==='Int64'||type==='UInt64'){
            const u=type==='UInt64';
            if(writing)return new Literal(S.i64.string(value??0,u));
            if(value instanceof Literal)return integer(value.text,u);
            if(!Number.isFinite(value)||u&&value<0)return 0;
            return S.i64.from(value);
        }
        let n=value instanceof Literal?Number(value.text):typeof value==='number'?value:0;
        if(type==='Single'||type==='Double'){
            if(type==='Single')n=Math.fround(n);
            if(!writing)return n;
            const text=String(n).replace('e+','e');
            return new Literal(Number.isInteger(n)&&!text.includes('e')?text+'.0':text);
        }
        switch(type){
            case 'SByte':return n<<24>>24;
            case 'Byte':return n&255;
            case 'Int16':return n<<16>>16;
            case 'UInt16':case 'Char':return n&65535;
            case 'UInt32':return n>>>0;
            default:return n|0;
        }
    }
    function render(value,pretty,indent=''){
        if(value instanceof Literal)return value.text;
        if(value===null||typeof value!=='object')return JSON.stringify(value);
        const list=Array.isArray(value),open=list?'[':'{',end=list?']':'}';
        const child=pretty?indent+'    ':'',gap=pretty?'\n'+child:'';
        const parts=list?value.map(v=>render(v,pretty,child)):
            Object.keys(value).map(k=>JSON.stringify(k)+(pretty?': ':':')+render(value[k],pretty,child));
        return parts.length?open+gap+parts.join(','+gap)+(pretty?'\n'+indent:'')+end:open+end;
    }
    const axes={
        Vector2:['x','y'],Vector2Int:['x','y'],Vector3:['x','y','z'],Vector3Int:['x','y','z'],
        Quaternion:['x','y','z','w'],Vector4:['x','y','z','w'],Color:['r','g','b','a'],Color32:['r','g','b','a'],
        Rect:['x','y','width','height'],RectInt:['x','y','width','height']
    };
    const blankRoots=new Set(['Vector2Int','Vector3Int','Bounds','BoundsInt','Rect','RectInt','LayerMask']);
    function data(type,value,writing,base,depth=0){
        S.step();
        if(depth>20)fail('JSON contains a cycle or exceeds nesting limit');
        if(type[0]==='['||type[0]==='+'){
            const list=type[0]==='+',row=type.slice(1);
            if(value==null)value=[];
            if(!Array.isArray(value)||value.length>100000)fail('Invalid JSON array');
            const reuse=!writing&&Array.isArray(base)&&(list||base.length===value.length);
            const output=reuse?base:new Array(value.length);
            for(let i=0;i<value.length;i++)output[i]=data(row,value[i],writing,!writing?base?.[i]:null,depth+1);
            output.length=value.length;
            return output;
        }
        if(type==='str')return value==null?'':typeof value==='string'?value:'';
        if(type==='bool')return writing?!!value:+!!value;
        if(own(axes,type)){
            const shape=nil(),kind=type==='Color32'?'Byte':type.endsWith('Int')?'Int32':'Single';
            if(writing&&type==='Rect')shape.serializedVersion='2';
            for(const k of axes[type])shape[k]=num(kind,value?.[k]??base?.[k],writing);
            return shape;
        }
        if(type==='LayerMask'){
            if(writing)return {serializedVersion:'2',m_Bits:value>>>0};
            return (value?.m_Bits??base??0)|0;
        }
        if(type==='Bounds'||type==='BoundsInt'){
            const f=type==='Bounds',a=f?'m_Center':'m_Position',b=f?'m_Extent':'m_Size',key=f?'Vector3':'Vector3Int';
            const u=f?'center':'position',v=f?'extents':'size';
            if(writing)return {[a]:data(key,value?.[u],true),[b]:data(key,value?.[v],true)};
            const start=data(key,value?.[a],false,base?.[u]),size=data(key,value?.[b],false,base?.[v]);
            const factor=f?2:1;
            return S.values.decode(type,[start.x,start.y,start.z,size.x*factor,size.y*factor,size.z*factor]);
        }
        if(type==='Matrix4x4'){
            const mat=nil();
            if(!writing)mat.$type=type;
            for(let j=0;j<4;j++)for(let i=0;i<4;i++){
                const field=depth?'m'+j+i:'m'+i+j,serialized=depth?'e'+j+i:field;
                mat[writing?serialized:field]=num('Single',value?.[writing?field:serialized]??base?.[field],writing);
            }
            return mat;
        }
        if(!own(schema,type))return num(type,value,writing);
        const spec=schema[type],out=writing?nil():base||nil();
        const fresh=!writing&&!base||writing&&value==null;
        if(fresh){
            const obj=writing?nil():out;
            obj.$type=type;
            if(spec.value)obj.$struct=true;
            if(spec.ctor!=null)S.run(spec.ctor,[obj]);
            if(writing)value=obj;
        }
        if(writing&&spec.before!=null)S.run(spec.before,[value]);
        if(value!=null&&(typeof value!=='object'||Array.isArray(value)||value instanceof Literal))fail('Expected a JSON object');
        for(const [field,child] of spec.fields){
            const provided=value!=null&&own(value,field);
            // Inline objects use field initializers. Missing arrays and
            // strings remain null when read, lists are instantiated. Reuse
            // existing objects when overwriting partially specified data.
            if(!writing&&!provided){
                if(out[field]!=null)continue;
                if(child[0]==='['||child==='str'){out[field]=null;continue}
            }
            const item=provided?value[field]:null;
            if(item==null&&depth>=9&&own(schema,child)){
                if(!writing)out[field]=null;
                continue;
            }
            out[field]=data(child,item,writing,writing?null:out[field],depth+1);
        }
        if(!writing){
            const after=spec.after??S.doc.types?.$data?.[type]?.$after;
            if(after!=null)S.run(after,[out]);
        }
        return out;
    }
    return function call(name,args,generic){
        const [a,b]=args;
        const writing=name==='ToJson',over=name==='FromJsonOverwrite',source=writing?a:b;
        const key=writing?a?.$type:over?b?.$type:generic||b;
        if(a==null||!writing&&!a)return writing?'':over?undefined:null;
        if(over&&b==null)fail('Expected a destination object');
        if(!key||blankRoots.has(key)||!own(schema,key)&&!own(axes,key)&&key!=='Matrix4x4'){
            if(writing&&(!key||blankRoots.has(key)||Array.isArray(a)||key.startsWith('System.')))return '{}';
            if(!writing&&blankRoots.has(key))return over?undefined:S.zero(key);
            fail('Missing serializable JSON schema for '+(key||'object'));
        }
        const value=source?.$box?source.value:source;
        if(writing)return render(data(key,value,true),!!b);
        if(!over&&schema[key]?.component)fail('Cannot construct a Unity object with FromJson');
        const input=parse(a);
        if(!input||typeof input!=='object'||Array.isArray(input)||input instanceof Literal)fail('Expected a JSON object');
        const result=data(key,input,false,over?value:null);
        if(!over)return result;
        if(value!==result&&value&&typeof value==='object')Object.assign(value,result);
    };
}
