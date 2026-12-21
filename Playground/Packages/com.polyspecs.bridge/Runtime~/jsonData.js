// Follow the compiler's field table for every JSON read and overwrite.
// Managed references can only select compiled, assignable data classes.
function polyJsonData(M,S,schema){
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    function fail(message){throw S.exception(message,'System.ArgumentException')}
    const nil=()=>Object.create(null);
    // A typed number is never a property supplied by the file. Retain its
    // decimal text across the JS boundary for all 64 bits of a game ID.
    class Literal{constructor(text,real=false){this.text=text;this.real=real}}
    const token=/"(?:[^"\\\u0000-\u001f]|\\.)*"|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|-?Infinity|NaN|true|false|null/y;
    function parse(src){
        // Preserve the first value of duplicate fields and the decimal
        // spelling of integer IDs. JSON.parse would keep the last field.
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
            if(/[.eE]|Infinity|NaN/.test(s))return new Literal(s,true);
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
                    i++;
                    const entry=item(depth+1);
                    if(!own(output,key))output[key]=entry;
                }
                if(next()===end){i++;return output}
                if(src[i++]!==',')fail('Invalid JSON delimiter');
            }
        }
        const v=item(0);
        if(next()!==undefined)fail('Invalid JSON suffix');
        return v;
    }
    // Managed reference IDs belong to this one serialized document. Link
    // the graph iteratively so back edges and long chains never recurse.
    // Only a reachable field can create an object, and only from an exact
    // assembly, namespace and class triple exported by the compiler.
    let managedTypes;
    function linkedType(type){
        if(!type||typeof type.class!=='string'||typeof type.ns!=='string'||typeof type.asm!=='string')return;
        if(!managedTypes){
            managedTypes=new Map();
            for(const key of Object.keys(schema)){
                const spec=schema[key];
                if(spec.managed)managedTypes.set(JSON.stringify(spec.managed),key);
            }
        }
        return managedTypes.get(JSON.stringify([type.class,type.ns,type.asm]));
    }
    const emptyType={class:'',ns:'',asm:''};
    const assigned=(actual,contract)=>actual===contract||contract==='System.Object'||
        S.doc.types?.$bases?.[actual]?.includes(contract);
    function identifier(value){
        if(value instanceof Literal&&/^[0-9]+$/.test(value.text))return value.text;
        return Number.isSafeInteger(value)&&value>=0?String(value):null;
    }
    function construct(type){
        const spec=schema[type],instance=nil();
        instance.$type=type;
        if(spec.value)instance.$struct=true;
        if(spec.ctor!=null)S.run(spec.ctor,[instance]);
        return instance;
    }
    function references(writing,input){
        const pending=[],ids=new Map(),callbacks=[];
        let records,used=false,nullable=false;
        function add(record){
            if(pending.length>=65536)fail('JSON managed reference limit exceeded');
            pending.push(record);
        }
        function ref(declared,value){
            used=true;
            if(writing){
                if(value==null){nullable=true;return {rid:-2}}
                const type=value.$type;
                if(!own(schema,type)||!schema[type].managed||!assigned(type,declared))
                    fail('Unregistered managed reference for '+declared);
                let rid=ids.get(value);
                if(rid===undefined){
                    rid=pending.length+1000;
                    add({type,value,rid});
                    ids.set(value,rid);
                }
                return {rid};
            }
            const rid=identifier(value?.rid);
            if(rid===null)return null;
            if(!records){
                records=new Map();
                const rows=input?.references?.RefIds;
                if(Array.isArray(rows)){
                    if(rows.length>65537)fail('JSON managed reference limit exceeded');
                    for(const row of rows){
                        S.step();
                        const k=identifier(row?.rid);
                        if(k===null)continue;
                        if(records.has(k))fail('Duplicate managed reference ID');
                        records.set(k,row);
                    }
                }
            }
            const record=records.get(rid);
            if(!record)return null;
            const type=linkedType(record.type);
            if(!type||!assigned(type,declared))return null;
            if(!ids.has(rid)){
                const instance=construct(type);
                ids.set(rid,instance);
                add({type,value:instance,fields:record.data});
            }
            return ids.get(rid);
        }
        function finish(root){
            const rows=[];
            for(let i=0;i<pending.length;i++){
                const {type,value,rid,fields}=pending[i];
                if(writing){
                    const [name,ns,asm]=schema[type].managed;
                    rows.push({rid,type:{class:name,ns,asm},data:data(type,value,true,null,0,graph)});
                }else data(type,fields,false,value,0,graph);
            }
            if(writing&&used){
                if(nullable)rows.unshift({rid:-2,type:emptyType,data:{}});
                root.references={version:2,RefIds:rows};
            }
            // All links are resolved before the host can inspect the graph.
            for(const [method,instance] of callbacks)if(instance!==root)S.run(method,[instance]);
            for(const [method,instance] of callbacks)if(instance===root)S.run(method,[instance]);
        }
        const graph={ref,finish,callbacks,mark(){used=true}};
        return graph;
    }
    function entity(type,value,writing,base){
        if(writing){
            const id=value&&!value.$dead&&!value.$node?.dead?S.entityId(value):null;
            return {instanceID:id?.m_rawData??id?.m_Data??0};
        }
        if(value==null||!own(value,'instanceID'))return base??null;
        if(!Number.isSafeInteger(value.instanceID)||!value.instanceID)return null;
        const item=S.resources?.call('InstanceIDToObject',value.instanceID);
        return item&&(type==='Object'||S.as(item,type)||type==='ScriptableObject'&&item.$asset&&S.doc.types?.[item.$type]||
            type==='Texture'&&['Texture2D','RenderTexture'].includes(item.$type))?item:null;
    }
    // The reader treats a JSON integer, a floating token and a quoted
    // number differently. Keep large integer digits until narrowing to
    // the field width. The basic 32-bit path has no dependency on Int64.
    function integer(s,unsigned,wide,quoted){
        const negative=s[0]==='-';
        if(negative&&unsigned&&!quoted)return 0;
        const digits=(negative||s[0]==='+'?s.slice(1):s).replace(/^0+/,'');
        const max=negative?'9223372036854775808':'18446744073709551615';
        if(digits.length>max.length||digits.length===max.length&&digits>max)fail('JSON integer is out of range');
        let lo=0,hi=0;
        for(let i=0;i<digits.length;i++){
            const a=lo*10+(digits.charCodeAt(i)-48);
            hi=(hi*10+Math.floor(a/4294967296))>>>0;lo=a>>>0;
        }
        if(!wide)return negative?-lo:lo;
        if(!unsigned&&!negative&&hi>=2147483648)return lo;
        const n=S.i64.make(lo,hi);
        return negative?S.i64.neg(n):n;
    }
    const prefix=s=>/^\s*([+-]?[0-9]+)/.exec(s)?.[1]||'0';
    function whole(value,unsigned,wide){
        if(typeof value==='string')return integer(prefix(value),unsigned,wide,true);
        if(value instanceof Literal){
            if(!value.real)return integer(value.text,unsigned,wide,false);
            const n=Number(value.text);
            return n>0&&Number.isFinite(n)?Math.trunc(n)>>>0:0;
        }
        if(typeof value!=='number'||!Number.isFinite(value)||unsigned&&value<0)return 0;
        return wide?S.i64.from(value):value;
    }
    function scalarText(value){
        if(value instanceof Literal){
            if(!value.real)return value.text;
            const n=Number(value.text);
            if(!Number.isFinite(n))return n<0?'-inf':n>0?'inf':'nan';
            return (Object.is(n,-0)?'-':'')+n.toFixed(6);
        }
        return value==null||typeof value==='object'?'':String(value);
    }
    function flag(value){
        if(typeof value==='boolean')return +value;
        if(typeof value==='string')return +(/^true$/i.test(value)||Number(prefix(value))!==0);
        return +(whole(value,true,false)!==0);
    }
    function num(type,value,writing){
        const wide=type==='Int64'||type==='UInt64';
        if(wide&&writing)return new Literal(S.i64.string(value??0,type==='UInt64'));
        if(type==='Single'||type==='Double'){
            let n=value instanceof Literal?Number(value.text):typeof value==='number'?value:0;
            if(!writing&&typeof value==='string'){
                const m=/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)/.exec(value);
                n=m?Math.fround(Number(m[0])):0;
            }
            if(type==='Single')n=Math.fround(n);
            if(!writing)return n;
            const text=Object.is(n,-0)?'-0':String(n).replace('e+','e');
            return new Literal(Number.isInteger(n)&&!text.includes('e')?text+'.0':text);
        }
        const n=writing?value:whole(value,type[0]==='U'||type==='Byte'||type==='Char',wide);
        if(wide)return n;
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
    // A nested curve uses serialized slope names and infinity modes, not
    // the public Keyframe field names or the WrapMode flag values.
    function animation(value,writing,base){
        const fields=[['time','time'],['value','value'],['inSlope','inTangent'],['outSlope','outTangent'],
            ['weightedMode','weightedMode'],['inWeight','inWeight'],['outWeight','outWeight']];
        function keyframe(k){
            S.step();
            const item=writing?{serializedVersion:'3'}:{$type:'Keyframe'};
            for(const [file,key] of fields){
                item[writing?file:key]=num(file==='weightedMode'?'Int32':'Single',k?.[writing?key:file],writing);
            }
            return item;
        }
        const mode=w=>w===2?1:w===4?0:2;
        const wrap=n=>n===0?4:n===1?2:8;
        if(writing)return {serializedVersion:'2',m_Curve:(value?.keys||[]).map(keyframe),
            m_PreInfinity:mode(value?.preWrapMode),m_PostInfinity:mode(value?.postWrapMode),m_RotationOrder:4};
        const result=base||S.curves.call('AnimationCurve','.ctor',null,[]);
        if(value?.m_Curve!=null){
            if(!Array.isArray(value.m_Curve))fail('Invalid JSON curve');
            S.curves.call('AnimationCurve','set_keys',result,[value.m_Curve.map(keyframe)]);
        }
        if(value?.m_PreInfinity!=null)result.preWrapMode=wrap(value.m_PreInfinity);
        if(value?.m_PostInfinity!=null)result.postWrapMode=wrap(value.m_PostInfinity);
        return result;
    }
    function gradient(value,writing,base){
        // Unity packs independent colour and alpha keys into one RGBA
        // array. Their time arrays and active counts remain independent.
        const gradient=writing&&value||base||S.curves.call('Gradient','.ctor',null,[]);
        const serialized={serializedVersion:'2'},colors=gradient.colorKeys,alpha=gradient.alphaKeys;
        const sample=t=>Math.round(Math.min(1,Math.max(0,t||0))*65535);
        for(let i=0;i<8;i++){
            const color=colors[i]?.color;
            serialized['key'+i]=data('Color',{r:color?.r,g:color?.g,b:color?.b,a:alpha[i]?.alpha},true);
        }
        for(let i=0;i<8;i++)serialized['ctime'+i]=sample(colors[i]?.time);
        for(let i=0;i<8;i++)serialized['atime'+i]=sample(alpha[i]?.time);
        if(writing){
            serialized.m_Mode=gradient.mode;
            serialized.m_ColorSpace=gradient.colorSpace;
            serialized.m_NumColorKeys=colors.length;
            serialized.m_NumAlphaKeys=alpha.length;
            return serialized;
        }
        if(value==null)return gradient;
        const count=(n,a)=>Math.max(2,Math.min(8,n==null?a.length:n|0));
        const x=[],y=[],nt=count(value.m_NumColorKeys,colors),na=count(value.m_NumAlphaKeys,alpha);
        for(let i=0;i<Math.max(nt,na);i++){
            const color=data('Color',value['key'+i],false,{...colors[i]?.color,a:alpha[i]?.alpha});
            const time=key=>((value[key]??serialized[key])&65535)/65535;
            if(i<nt)x.push({$type:'GradientColorKey',color,time:time('ctime'+i)});
            if(i<na)y.push({$type:'GradientAlphaKey',alpha:color.a,time:time('atime'+i)});
        }
        S.curves.call('Gradient','SetKeys',gradient,[x,y]);
        if(value.m_Mode!=null)gradient.mode=value.m_Mode|0;
        if(value.m_ColorSpace!=null)gradient.colorSpace=value.m_ColorSpace|0;
        return gradient;
    }
    const axes={
        Vector2:['x','y'],Vector2Int:['x','y'],Vector3:['x','y','z'],Vector3Int:['x','y','z'],
        Quaternion:['x','y','z','w'],Vector4:['x','y','z','w'],Color:['r','g','b','a'],Color32:['r','g','b','a'],
        Rect:['x','y','width','height'],RectInt:['x','y','width','height']
    };
    const blankRoots=new Set(['AnimationCurve','Gradient','RectOffset','Hash128','Keyframe','Ray','Ray2D','Plane',
        'Vector2Int','Vector3Int','Bounds']);
    const otherRoots=new Set(['LayerMask','Pose','Matrix4x4','BoundsInt','RectInt','GradientColorKey','GradientAlphaKey']);
    function data(type,value,writing,base,depth=0,graph=null){
        S.step();
        if(depth>20)fail('JSON contains a cycle or exceeds nesting limit');
        if(type[0]==='@')return graph.ref(type.slice(1),value);
        if(type[0]==='&')return entity(type.slice(1),value,writing,base);
        if(type[0]==='['||type[0]==='+'){
            const list=type[0]==='+',row=type.slice(1);
            if(row[0]==='@')graph.mark();
            if(value==null)value=[];
            if(!Array.isArray(value)||value.length>100000)fail('Invalid JSON array');
            // A resized List keeps its identity. Both containers discard
            // element identities when resized, even for an unchanged prefix.
            const match=!writing&&Array.isArray(base)&&base.length===value.length;
            const output=match||!writing&&list&&Array.isArray(base)?base:new Array(value.length);
            for(let i=0;i<value.length;i++)output[i]=data(row,value[i],writing,match?base[i]:null,depth+1,graph);
            output.length=value.length;
            return output;
        }
        if(type==='str')return scalarText(value);
        if(type==='bool')return writing?!!value:flag(value);
        if(type==='AnimationCurve')return animation(value,writing,base);
        if(type==='Gradient')return gradient(value,writing,base);
        if(type==='RectOffset'){
            const o=writing?nil():base||{$type:type};
            for(const key of ['left','right','top','bottom']){
                const member='m_'+key[0].toUpperCase()+key.slice(1);
                o[writing?member:key]=num('Int32',value?.[writing?key:member]??base?.[key],writing);
            }
            return o;
        }
        if(type==='Hash128'){
            if(writing)return {serializedVersion:'2',Hash:S.hashes.text(value)};
            return typeof value?.Hash==='string'?S.hashes.parse(value.Hash):base||S.hashes.make();
        }
        if(type==='Pose')return {
            position:data('Vector3',value?.position,writing,base?.position,depth+1),
            rotation:data('Quaternion',value?.rotation,writing,base?.rotation,depth+1)
        };
        if(type==='GradientColorKey'||type==='GradientAlphaKey'){
            const o=writing?nil():{$type:type};
            if(type==='GradientColorKey')o.color=data('Color',value?.color,writing,base?.color,1);
            else o.alpha=num('Single',value?.alpha??base?.alpha,writing);
            o.time=num('Single',value?.time??base?.time,writing);
            return o;
        }
        if(own(axes,type)){
            const shape=nil(),kind=type==='Color32'?'Byte':type.endsWith('Int')?'Int32':'Single';
            if(writing&&depth&&type==='Rect')shape.serializedVersion='2';
            const special=depth===0&&(type==='RectInt'||type==='Rect')?{x:'m_XMin',y:'m_YMin',width:'m_Width',height:'m_Height'}:null;
            for(const k of axes[type]){
                const alias=special?special[k]:k;
                shape[writing?alias:k]=num(kind,value?.[writing?k:alias]??base?.[k],writing);
            }
            return shape;
        }
        if(type==='LayerMask'){
            if(!depth)return writing?{m_Mask:value|0}:num('Int32',value?.m_Mask??base,false);
            if(writing)return {serializedVersion:'2',m_Bits:value>>>0};
            return value?.m_Bits==null?(base??0)|0:num('UInt32',value.m_Bits,false)|0;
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
        const spec=schema[type],out=writing?nil():base||construct(type);
        if(writing&&value==null)value=construct(type);
        if(writing&&spec.before!=null)S.run(spec.before,[value]);
        if(value!=null&&(typeof value!=='object'||Array.isArray(value)||value instanceof Literal))fail('Expected a JSON object');
        for(const [field,child] of spec.fields){
            const provided=value!=null&&own(value,field);
            // Inline objects use field initializers. Missing arrays and
            // strings remain null when read, lists are instantiated. Reuse
            // existing objects when overwriting partially specified data.
            if(!writing&&!provided){
                if(out[field]!=null)continue;
                if(child[0]==='['||child[0]==='@'||child[0]==='&'||child==='str'){out[field]=null;continue}
            }
            const item=provided?value[field]:null;
            if(item==null&&depth>=9&&own(schema,child)){
                if(!writing)out[field]=null;
                continue;
            }
            out[field]=data(child,item,writing,writing?null:out[field],depth+1,graph);
        }
        if(!writing){
            const after=spec.after??S.doc.types?.$data?.[type]?.$after;
            if(after!=null)graph.callbacks.push([after,out]);
        }
        return out;
    }
    return function call(name,args,generic){
        const [a,b]=args;
        const writing=name==='ToJson',over=name==='FromJsonOverwrite',source=writing?a:b;
        const key=writing?a?.$type:over?b?.$type:generic||b;
        if(a==null||!writing&&!a)return writing?'':over?undefined:null;
        if(over&&b==null)fail('Expected a destination object');
        if(!key||blankRoots.has(key)||!own(schema,key)&&!own(axes,key)&&!otherRoots.has(key)){
            if(writing&&(!key||blankRoots.has(key)||Array.isArray(a)||key.startsWith('System.')))return '{}';
            if(!writing&&blankRoots.has(key))return over?undefined:S.zero(key);
            fail('Missing serializable JSON schema for '+(key||'object'));
        }
        const value=source?.$box?source.value:source;
        if(writing){
            const graph=references(true);
            const root=data(key,value,true,null,0,graph);
            graph.finish(root);
            return render(root,!!b);
        }
        if(!over&&schema[key]?.component)fail('Cannot construct a Unity object with FromJson');
        const input=parse(a);
        if(!input||typeof input!=='object'||Array.isArray(input)||input instanceof Literal)fail('Expected a JSON object');
        const graph=references(false,input);
        const result=data(key,input,false,over?value:null,0,graph);
        graph.finish(result);
        if(!over)return result;
        if(value!==result&&value&&typeof value==='object')Object.assign(value,result);
    };
}
