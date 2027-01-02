// Object references must keep their exact CLR type. For example, boxed
// false is a non-null reference and (object)1f cannot be unboxed as int.
// One wrapper per box preserves identity and owns an independent value copy.
function polyValueContracts(M,S){
    const types=S.doc.types||{},targets=types.$assign||{},aliases=types.$aliases||{};
    const tags=new WeakMap(),identities=new WeakMap();
    let serial=0;
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const native=key=>own(aliases,key)?aliases[key]:key;
    const invalid=(value,type)=>{throw S.exception('Cannot cast '+name(value)+' to '+type,'System.InvalidCastException')};
    const isEnum=key=>!!types.$enums&&own(types.$enums,key);
    // Keep the closed type with a freshly allocated list. A private key
    // survives reference aliases without leaking into JSON or enumeration.
    // Other references (including frozen objects) remain in the weak table.
    const listType=typeof Symbol==='function'?Symbol('list'):null;
    function list(type){
        const x=[];
        if(listType)x[listType]=type;
        else tags.set(x,type);
        return x;
    }
    function tagged(value){return listType&&value?.[listType]||tags.get(value)}
    function tag(value,type,preserve=false){
        if(value&&typeof value==='object'&&(!preserve||!tagged(value))){
            if(listType&&value[listType])value[listType]=type;
            else tags.set(value,type);
        }
        return value;
    }
    function override(obj,method){
        return types.$dispatch?.[types.$objectSlots?.[method]]?.[obj?.$type];
    }
    function name(value){
        return value==null?'null':tagged(value)||value.$type||
            (typeof value==='string'?'System.String':typeof value==='boolean'?'System.Boolean':
            typeof value==='number'?Number.isInteger(value)?'System.Int32':'System.Double':
            value.$i64?'System.Int64':Array.isArray(value)?'System.Array':'System.Object');
    }
    function wrap(type,value){
        if(value==null)return null; // Nullable<T>.HasValue == false
        if(type==='System.Boolean')value=+!!value;
        if(type==='System.Single')value=Math.fround(value);
        return tag({$box:true,$type:native(type),value:M.copy(value)},type);
    }
    function read(type,obj,nullable=false,address=false){
        if(obj==null){
            if(nullable&&!address)return null;
            throw S.exception('Cannot unbox null','System.NullReferenceException');
        }
        if(obj.$box){
            const source=name(obj);
            if(source!==type){
                // Mono unboxes enums through their exact storage type.
                // Nullable<Enum> still requires the actual enum identity.
                // This rule never applies to isinst or assignability.
                const storage=types.$enumStorage;
                if(!storage||nullable&&own(storage,type)||
                    (own(storage,source)?storage[source]:source)!==(own(storage,type)?storage[type]:type))invalid(obj,type);
            }
            return address?S.ref(obj,'value'):M.copy(obj.value);
        }
        // Native APIs can supply values through object slots (events,
        // reflection, non-generic iterators). Validate their representation.
        const kind=native(type);
        if(address)invalid(obj,type);
        if(obj.$type===kind||typeof obj==='number'&&
            (/^System\.(?:S?Byte|U?Int(?:16|32|64)|Char|Boolean|Single|Double)$/.test(kind)||isEnum(kind))||
            obj.$i64&&/^(?:System\.)?U?Int64$/.test(kind)||
            typeof obj==='boolean'&&kind==='System.Boolean'||
            obj.x!==undefined&&obj.y!==undefined&&/^(?:Vector[234](?:Int)?|Quaternion|Rect(?:Int)?)$/.test(kind)||
            obj.r!==undefined&&obj.a!==undefined&&/^Color(?:32)?$/.test(kind))return M.copy(obj);
        invalid(obj,type);
    }
    // The native bindings index metadata by key. IL must see an interned
    // reference, even through object, interface and collection slots. A
    // user string equal to the key is never a System.Type instance.
    const literals=new Map(),keys=new WeakMap();
    const typeKey=obj=>keys.get(obj)??obj;
    function typeObject(k){
        if(typeof k!=='string')return k;
        if(literals.has(k))return literals.get(k);
        const obj=Object.freeze({$type:'System.RuntimeType'});
        literals.set(k,obj);
        keys.set(obj,k);
        return obj;
    }
    function typeArray(xs){
        if(!xs)return xs;
        for(let i=0;i<xs.length;i++)if(typeof xs[i]==='string')xs[i]=typeObject(xs[i]);
        return tag(xs,'System.Type[]',true);
    }
    // A native caller may filter or mutate an argument list. Keep its
    // sequence of keys distinct from the caller's Type[].
    function typeKeys(xs){return xs==null?xs:xs.map(typeKey)}
    function reflectionMatch(key,type){
        if(type==='System.Reflection.RtFieldInfo')return key==='System.Reflection.FieldInfo';
        const isType=key==='System.RuntimeType'||key==='System.Type';
        if(isType&&(type==='System.Type'||type==='System.Reflection.TypeInfo'||type==='System.Reflection.IReflect'))return true;
        const method=key==='System.Reflection.MethodInfo'||key==='System.Reflection.ConstructorInfo';
        if(type==='System.Reflection.MethodBase')return method;
        const member=isType||method||key==='System.Reflection.MethodBase'||
            key==='System.Reflection.EventInfo'||key==='System.Reflection.FieldInfo'||key==='System.Reflection.PropertyInfo';
        if(type==='System.Reflection.MemberInfo')return member;
        return type==='System.Reflection.ICustomAttributeProvider'&&(member||key==='System.Reflection.ParameterInfo'||
            key==='System.Reflection.Assembly'||key==='System.Reflection.Module');
    }
    function matches(obj,type){
        if(obj==null)return false;
        const key=name(obj);
        if(type==='System.Object'||key===type||targets[key]?.includes(type))return true;
        if((key==='System.RuntimeType'||key==='System.Type'||key.startsWith('System.Reflection.'))&&reflectionMatch(key,type))return true;
        if(obj.$readOnly&&key.startsWith('System.Collections.ObjectModel.ReadOnlyCollection`1<')){
            if(/^System\.Collections\.(IList|IEnumerable|ICollection)$/.test(type))return true;
            if(/^System\.Collections\.Generic\.(IList|IEnumerable|ICollection|IReadOnlyList|IReadOnlyCollection)\x601</.test(type))
                return type.slice(type.indexOf('<'))===key.slice(key.indexOf('<'));
        }
        if(type==='System.Collections.IDictionary'&&obj.isSet===false&&obj.map instanceof Map)return true;
        if(type==='System.IConvertible'&&(/^System\.(Boolean|Char|String|S?Byte|U?Int(16|32|64)|Single|Double|Decimal|DateTime)$/.test(key)||isEnum(key)))return true;
        if(type==='System.IFormattable'&&(/^System\.(S?Byte|U?Int(16|32|64)|Single|Double|Decimal|DateTime|DateTimeOffset|TimeSpan|Guid)$/.test(key)||isEnum(key)))return true;
        if(type==='System.IFormatProvider'&&/^System\.Globalization\.(CultureInfo|NumberFormatInfo|DateTimeFormatInfo)$/.test(key))return true;
        if(obj.$box&&(type==='System.ValueType'||type==='System.Enum'&&isEnum(key)))return true;
        if(type==='System.Array'&&Array.isArray(obj)&&(!tagged(obj)||key.endsWith(']')))return true;
        return false;
    }
    function test(obj,type,required=false){
        if(obj==null)return null;
        if(matches(obj,type))return obj;
        // A known, closed generic instance must not match a different
        // specialization by falling through to its shared implementation.
        if(!obj.$box&&(!tagged(obj)||type.indexOf('<')===-1)){
            const key=native(type);
            if(S.as(obj,key)!=null)return obj;
            if(!tagged(obj)){
                if(Array.isArray(obj)&&(type.endsWith(']')||/^System\.Collections\.(?:Generic\.)?(?:I?List|IEnumerable|ICollection|IReadOnlyList|IReadOnlyCollection)(?:\x60|$)/.test(type)))return obj;
                if((obj.id!=null&&own(obj,'receiver')||obj.chain)&&types.$delegates?.includes(type))return obj;
            }
        }
        if(required)invalid(obj,type);
        return null;
    }
    function checkStore(arr,value){
        const shape=(types.$elements?.[tags.get(arr)]??S.rectArrays?.info?.(tags.get(arr))?.shape);
        if(shape&&shape[1]===0&&shape[0]!=='System.Object'&&
            test(value,shape[0])==null)
            throw S.exception('Array element must be assignable to '+shape[0],'System.ArrayTypeMismatchException');
    }
    // Null assigned to a non-nullable collection element constructs
    // default(T). A primitive default is a scalar even for an empty list,
    // where inspecting the first existing item cannot reveal the type.
    function empty(target){
        if(isEnum(target)||/^System\.(?:S?Byte|Char|Boolean|U?Int(?:16|32|64|Ptr)|Single|Double)$/.test(target))return 0;
        return S.zero(native(target));
    }
    function fromObject(obj,shape,zero){
        const [target,kind]=shape;
        if(!kind)return test(obj,target,true);
        if(obj==null)return kind===2?null:(zero!==undefined?M.copy(zero):empty(target));
        return read(target,obj,kind===2);
    }
    function toObject(value,shape){
        return shape?.[1]?wrap(shape[0],value):value;
    }
    function inherit(src,dst){
        const type=tagged(src);
        if(type)tag(dst,type);
    }
    function elementShape(arr){
        const key=tagged(arr);
        return types.$elements?.[key]??S.rectArrays?.info?.(key)?.shape;
    }
    function load(arr,value){return toObject(value,elementShape(arr))}
    function store(arr,obj,zero){
        const shape=elementShape(arr);
        return shape?fromObject(obj,shape,zero):obj?.$box?M.copy(obj.value):obj;
    }
    function identity(obj){
        if(!identities.has(obj))identities.set(obj,++serial);
        return identities.get(obj);
    }
    function identityHash(obj){
        // RuntimeHelpers.GetHashCode bypasses virtual overrides and hashes a
        // boxed value by the identity of the box, not its current contents.
        if(obj==null)return 0;
        return typeof obj==='object'||typeof obj==='function'?identity(obj):hash(obj,true);
    }
    function valueKey(value,level=0){
        if(value==null)return 'n';
        if(typeof value!=='object')return typeof value+':'+String(value);
        if(value.$i64)return 'l:'+value.hi+':'+value.lo;
        if(value.$box)return key(value);
        if(S.decimal&&value.$type==='System.Decimal')return 'System.Decimal:'+S.decimal.valueKey(value);
        if(value.$type==='System.TimeSpan')return 'System.TimeSpan:'+valueKey(value.ticks??0);
        if(S.civil&&(value.$type==='System.DateTime'||value.$type==='System.DateTimeOffset'))
            return value.$type+':'+S.i64.string(S.civil.key(value));
        if(level&&(!value.$struct&&(value.$type||Array.isArray(value)||value.$node)||level>32))return 'ref:'+identity(value);
        const fields=Object.keys(value).filter(k=>k[0]!=='$').sort();
        return JSON.stringify(fields.map(k=>[k,valueKey(value[k],level+1)]));
    }
    function key(a){return S.ar?.records?.owns(a.$type)?S.ar.records.key(a):'box:'+name(a)+':'+valueKey(a.value)}
    const metadataHandle=type=>type==='System.RuntimeTypeHandle'||type==='System.RuntimeMethodHandle'||type==='System.RuntimeFieldHandle'||type==='System.ModuleHandle';
    // A native value can be stored in an untagged vector, a tagged record,
    // a generic collection or an object box. Use one comparison definition.
    function valueOp(type,op,left,right){
        const id=types.$valueOps?.[type]?.[op];
        if(!Number.isInteger(id))return null;
        const hash=op==='hash';
        if(id===-1){
            const name=hash?'GetHashCode':op==='order'?'CompareTo':'Equals';
            return S.call(type,name,left,hash?[]:[right]);
        }
        const receiver=S.ref([M.copy(left)],0);
        return S.run(id,hash?[receiver]:[receiver,M.copy(right)]);
    }
    // Default ValueType comparisons are virtual per field. In particular
    // a reference inside a struct can override Equals and GetHashCode.
    // Read missing fields as zero, like an uninitialized managed local.
    function recordField(obj,field){
        const [name,type,tag]=field;
        const v=own(obj,name)?obj[name]:tag===1?0:tag===2?S.zero(type):null;
        return type!=null&&v!=null?wrap(type,v):v;
    }
    function fieldsEqual(fields,a,b){
        for(const field of fields){
            const x=recordField(a,field),y=recordField(b,field);
            if(x!==y&&(x==null||y==null||!equal(x,y)))return false;
        }
        return true;
    }
    function fieldsHash(fields,type,value){
        // CLR type seeds vary across processes. Hashes must agree between
        // boxes and typed keys and stay stable during this execution.
        let code=stringHash(type);
        for(const field of fields){
            const x=recordField(value,field);
            if(x!=null)code^=hash(x);
        }
        return code|0;
    }
    const isPath=t=>t==='Unity.Properties.PropertyPath'||t==='Unity.Properties.PropertyPathPart';
    function equal(a,b,direct=false){
        if(S.isDelegate(a))return S.isDelegate(b)&&S.equalDelegates(a,b);
        if(isPath(a?.$type)&&S.panelData)return !!S.panelData.call(a.$type,'Equals',a,[b]);
        if(a?.$box&&b?.$box&&a.$type===b.$type&&a!==b){
            const result=valueOp(a.$type,'equal',a.value,b.value);
            if(result!=null)return !!result;
        }
        if(metadataHandle(a?.$type))return !!S.call(a.$type,'Equals',a.$box?a.value:a,[b]);
        if((a?.$type==='TreePrototype'||a?.$type==='DetailPrototype')&&S.terrain)return !!S.terrain.call(a.$type,'Equals',a,[b]);
        if(a?.$type==='AnimatorControllerParameter'&&S.animation)return !!S.animation.call(a.$type,'Equals',a,[b]);
        if(a===b)return true;
        if(a?.$codec)return S.textConversion.equal(a,b);
        if((a?.$type==='UIElements.TextShadow'||a?.$type==='UIElements.StyleTextShadow'||a?.$type==='UIElements.AuthoringIdPath'||a?.$type==='UIElements.Length'||a?.$type==='UIElements.StyleLength'||a?.$type==='UIElements.TransformOrigin'||a?.$type==='UIElements.StyleTransformOrigin'))return !!S.toolkit.call(a.$type,'Equals',a,[b]);
        if(a?.$type==='UIElements.UniqueStyleString')return !!S.toolkit.call(a.$type,'Equals',a,[b]);
        if(a?.$type==='Rendering.SphericalHarmonicsL2'&&S.harmonics)return S.harmonics.equal(a.$box?a.value:a,b?.$box?b.value:b);
        if(a?.$type==='Hash128'&&S.hashes)return !!S.hashes.call('Equals',a.$box?a.value:a,[b]);
        if(a?.$type==='InputSystem.Utilities.InternedString')return !!S.call(a.$type,'Equals',a.$box?a.value:a,[b]);
        if(a?.$type==='Pose')return !!S.call('Pose','Equals',a.$box?a.value:a,[b]);
        if(S.ar?.values.owns(a?.$type))return S.ar.values.equal(a,b);
        if(a?.$type==='System.Guid'&&S.guids)return !!S.guids.call('Equals',a.$box?a.value:a,[b]);
        if(S.curves&&(a?.$type==='AnimationCurve'||a?.$type==='Gradient'))return !!S.curves.call(a.$type,'Equals',a,[b]);
        const id=direct?null:override(a,'Equals');
        if(Number.isInteger(id))return !!S.run(id,[S.receiver(a),b]);
        if(!a?.$box||!b?.$box||name(a)!==name(b))return false;
        const fields=types.$valueFields?.[name(a)];
        if(fields)return fieldsEqual(fields,a.value,b.value);
        return key(a)===key(b);
    }
    // Unity's Mono player profile uses two alternating UTF-16 lanes for
    // an ordinal string. A zero code unit terminates this legacy hash.
    function stringHash(text){
        let even=5381,odd=5381;
        for(let i=0;i<text.length;i+=2){
            const a=text.charCodeAt(i);
            if(!a)break;
            even=Math.imul(even,33)^a;
            const b=text.charCodeAt(i+1);
            if(!b)break;
            odd=Math.imul(odd,33)^b;
        }
        return (even+Math.imul(odd,1566083941))|0;
    }
    function hash(obj,direct=false){
        if(isPath(obj?.$type)&&S.panelData)return S.panelData.call(obj.$type,'GetHashCode',obj,[]);
        if(typeof obj==='string')return stringHash(obj);
        if((obj?.$type==='TreePrototype'||obj?.$type==='DetailPrototype')&&S.terrain)return S.terrain.call(obj.$type,'GetHashCode',obj,[]);
        if(obj?.$type==='AnimatorControllerParameter')return stringHash(obj.name);
        if(obj==null)throw S.exception('Null receiver','System.NullReferenceException');
        if(S.isDelegate(obj)){
            // Mono hashes the final MethodInfo and the wrapper's target.
            // Multicast lists with the same final method can share a bucket,
            // but equality compares each receiver in invocation order.
            const last=obj.chain?.[obj.chain.length-1]||obj;
            const key=last.$nativeDelegate??last.$panelNotice??last.id??last.builtin?.join('::')??0;
            return identityHash(key)^identityHash(obj.receiver);
        }
        const valueHash=valueOp(obj.$type,'hash',obj.$box?obj.value:obj);
        if(valueHash!=null)return valueHash;
        if(metadataHandle(obj.$type))return S.call(obj.$type,'GetHashCode',obj.$box?obj.value:obj,[]);
        if(obj.$codec)return S.textConversion.hash(obj);
        if((obj.$type==='UIElements.TextShadow'||obj.$type==='UIElements.StyleTextShadow'||obj.$type==='UIElements.AuthoringIdPath'||obj.$type==='UIElements.Length'||obj.$type==='UIElements.StyleLength'||obj.$type==='UIElements.TransformOrigin'||obj.$type==='UIElements.StyleTransformOrigin'))return S.toolkit.call(obj.$type,'GetHashCode',obj,[]);
        if(obj.$type==='UIElements.UniqueStyleString')return (obj.$box?obj.value:obj).id;
        if(obj.$type==='Rendering.SphericalHarmonicsL2'&&S.harmonics)return S.harmonics.hash(obj.$box?obj.value:obj);
        if(S.values?.isGrid(obj.$type))return S.values.gridHash(obj.$type,obj.$box?obj.value:obj);
        if(obj.$type==='Hash128'&&S.hashes)return S.hashes.code(obj.$box?obj.value:obj);
        if(obj.$type==='InputSystem.Utilities.InternedString')return S.call(obj.$type,'GetHashCode',obj.$box?obj.value:obj,[]);
        if(obj.$type==='Pose')return S.call('Pose','GetHashCode',obj.$box?obj.value:obj,[]);
        if(S.ar?.values.owns(obj.$type))return S.ar.values.hash(obj);
        if(obj.$type==='System.TimeSpan')return M.numberHash('System.Int64',(obj.$box?obj.value:obj).ticks??0);
        if(S.civil&&(obj.$type==='System.DateTime'||obj.$type==='System.DateTimeOffset'))
            return S.civil.hash(obj.$box?obj.value:obj);
        if(S.decimal&&obj.$type==='System.Decimal')return S.decimal.call('GetHashCode',obj.$box?obj.value:obj,[]);
        if(obj.$type==='System.Guid'&&S.guids)return S.guids.call('GetHashCode',obj.$box?obj.value:obj,[]);
        if(S.curves&&(obj.$type==='AnimationCurve'||obj.$type==='Gradient'))return S.curves.call(obj.$type,'GetHashCode',obj,[]);
        const id=direct?null:override(obj,'GetHashCode');
        if(Number.isInteger(id))return S.run(id,[S.receiver(obj)]);
        if(typeof obj==='number')return Number.isInteger(obj)?obj|0:M.floatHash(obj);
        if(typeof obj==='boolean')return +obj;
        if(typeof obj==='object'&&!obj.$box&&!obj.$struct){
            if(Number.isInteger(types.$entityHash)&&(obj.$node||obj.$asset||S.matches(obj,'Object')))
                return S.run(types.$entityHash,[S.entityId(obj)]);
            return identity(obj);
        }
        if(obj.$box){
            const v=obj.value;
            if(v?.$i64||typeof v==='number'||typeof v==='boolean')
                return M.numberHash(types.$comparisons?.[obj.$type]?.numeric||types.$enumStorage?.[obj.$type]||obj.$type,v);
        }
        const fields=types.$valueFields?.[name(obj)];
        if(fields)return fieldsHash(fields,name(obj),obj.$box?obj.value:obj);
        const text=obj.$box?key(obj):valueKey(obj);
        let h=5381;
        for(let i=0;i<text.length;i++)h=(Math.imul(h,33)^text.charCodeAt(i))|0;
        return h;
    }
    function label(obj,style,format,direct=false){
        if(keys.has(obj))return types.$reflection?.[keys.get(obj)]?.full||keys.get(obj);
        const type=obj.$type,value=obj.value;
        if(isPath(type)&&S.panelData)return S.panelData.call(type,'ToString',obj,[]);
        const spec=style&&!direct?types.$numberFormats?.[type]:null;
        if(Number.isInteger(spec))return S.run(spec,[S.receiver(obj),style,null]);
        const id=direct?null:override(obj,'ToString');
        if(Number.isInteger(id))return S.run(id,[S.receiver(obj)]);
        if(isEnum(type))return S.enumName(type,value);
        if((type==='UIElements.Length'||type==='UIElements.StyleLength'||type==='UIElements.TransformOrigin'||type==='UIElements.StyleTransformOrigin'))return S.toolkit.call(type,'ToString',value,[]);
        if(type==='UIElements.UniqueStyleString')return value.text;
        if(S.values?.isGrid(type))return S.values.call(type,'ToString',value,[style]);
        if(type==='Hash128'&&S.hashes)return S.hashes.text(value);
        if(type==='InputSystem.Utilities.InternedString')return value.text||'';
        if(S.actions&&type.startsWith('InputSystem.')){
            const text=S.actions.inputText(value,type);
            if(text!==undefined)return text;
        }
        if(type==='Ray'||type==='Ray2D')return S.call(type,'ToString',value,[style]);
        if(type==='Pose')return S.call('Pose','ToString',value,[style]);
        if(S.ar?.values.owns(type))return S.ar.values.call(type,'ToString',value,style?[style]:[]);
        if(type==='System.Guid'&&S.guids)return S.guids.format(value,style);
        if(type==='System.Char')return String.fromCharCode(value);
        if(type==='System.Boolean')return value?'True':'False';
        if(type==='System.UInt32')return format(value>>>0,style);
        if(type==='System.UInt64'||type==='System.Int64')return S.i64.string(value,type==='System.UInt64',style);
        if(S.civil&&(type==='System.DateTime'||type==='System.DateTimeOffset'))return S.civil.format(value,style);
        if(value?.$struct&&type===value.$type&&value.x===undefined&&value.r===undefined&&type!=='System.Decimal')return type;
        return format(value,style);
    }
    function argument(value,expected){
        return value?.$box&&value.$type===expected?M.copy(value.value):value;
    }
    return {typeKey,typeKeys,typeObject,typeArray,wrap,read,name,tag,list,matches,test,label,key,equal,hash,identityHash,argument,override,valueKey,valueOp,checkStore,elementShape,load,store,inherit,toObject,fromObject};
}
