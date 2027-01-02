// Generic comparer dispatch. Keep collisions as distinct entries until
// the actual Equals implementation has compared the two keys.
function polyComparisons(M,S){
    const slots=S.doc.types?.$comparisons||{};
    const defaults=new Map();
    function standard(type,kind){
        const id=kind+':'+type;
        if(!defaults.has(id))defaults.set(id,{$standard:true,$comparison:kind,keyType:type,
            $type:'System.Collections.Generic.'+(kind==='order'?'Comparer':'EqualityComparer')+'`1'});
        return defaults.get(id);
    }
    const strings=[false,true].map(ignore=>({$type:'System.StringComparer',$ordinal:true,ignore}));
    // OrdinalIgnoreCase uses simple invariant case conversion. Keep length
    // changing Unicode upper-case expansions out of ordinal comparisons.
    function ordinal(value,ignore){
        if(value==null||!ignore)return value;
        if(/^[\x00-\x7f]*$/.test(value))return value.toUpperCase();
        let result='';
        if(S.doc.charUpper){
            for(let i=0;i<value.length;i++){
                const code=value.charCodeAt(i);
                result+=String.fromCharCode(S.doc.charUpper[code]??code);
            }
            return result;
        }
        for(const letter of value){
            const upper=letter.toUpperCase();
            result+=upper.length===letter.length?upper:letter;
        }
        return result;
    }
    function culture(info,options,create){
        if(info==null)throw S.exception('Culture is required','System.ArgumentNullException');
        return create(info,options|0);
    }
    const invariant=[];
    function from(mode,create){
        if(mode===4||mode===5)return strings[mode-4];
        if(!(mode>=0&&mode<=3&&Number.isInteger(mode)))
            throw S.exception('Invalid StringComparison value','System.ArgumentException');
        if(mode>=2&&invariant[mode])return invariant[mode];
        const name=mode>=2?'get_InvariantCulture':'get_CurrentCulture';
        const info=S.civil.call('System.Globalization.CultureInfo',name,null,[]);
        const result=culture(info,mode&1,create);
        if(mode>=2)invariant[mode]=result;
        return result;
    }
    function invoke(slot,self,args){
        const target=S.method(slot,self);
        return S.run(target,[S.receiver(self),...args.map(M.copy)]);
    }
    function left(method,slot,a,b){
        if(!Number.isInteger(slot)||!S.overridden(slot,a))return null;
        const receiver=a?.$struct?S.ref([M.copy(a)],0):a;
        if(method==='hash')return invoke(slot,receiver,[]);
        return invoke(slot,receiver,[b]);
    }
    const normalized=(x,cmp)=>cmp?.$ordinal?ordinal(x,cmp.ignore):x;
    function equal(type,cmp,a,b){
        if(cmp?.$setComparer)return S.collections.equalSets(cmp.$setComparer,a,b);
        if(cmp?.$ordinal)return ordinal(a,cmp.ignore)===ordinal(b,cmp.ignore);
        const methods=slots[type];
        if(cmp&&!cmp.$standard)return !!invoke(methods?.equal,cmp,[a,b]);
        if(a==null||b==null)return a==null&&b==null;
        if(methods?.nullable)return equal(methods.nullable,null,a,b);
        const exact=S.boxes.valueOp(type,'equal',a,b);
        if(exact!=null)return !!exact;
        const result=left('equals',methods?.equatable,a,b);
        if(result!=null)return !!result;
        if(a===b||Number.isNaN(a)&&Number.isNaN(b))return true;
        if((methods?.numeric||type)==='System.Single'&&typeof a==='number'&&typeof b==='number')
            return M.numberCompare('System.Single',a,b,S.i64)===0;
        if(a.$box||b.$box)return S.boxes.equal(a,b);
        const override=S.boxes.override(a,'Equals');
        if(Number.isInteger(override)){
            const other=b.$struct?S.boxes.wrap(b.$type,b):b;
            return !!S.run(override,[a.$struct?S.ref([M.copy(a)],0):a,other]);
        }
        if(methods?.record||S.doc.types?.$valueFields?.[type])
            return S.boxes.equal(S.boxes.wrap(type,a),S.boxes.wrap(type,b),true);
        if(a.$struct&&b.$struct)return a.$type===b.$type&&S.boxes.valueKey(a)===S.boxes.valueKey(b);
        return S.collections.equal(a,b);
    }
    // The Mono player profile folds a nonempty key before Marvin32.
    // See https://github.com/mono/corefx/blob/5b4edb9b0a721aed60c9c8ddeed441bdd7451e42/src/Common/src/CoreLib/System/Marvin.cs
    function foldedHash(value){
        let low=12874512,high=0;
        // Work on pairs of UTF-16 code units. Embedded NULs participate
        // in this comparer, even when regular string hashing stops early.
        const rotate=(v,b)=>v<<b|v>>>(32-b);
        function mix(word){
            low=(low+word)|0;
            high^=low;
            low=(rotate(low,20)+high)|0;
            high=rotate(high,9)^low;
            low=(rotate(low,27)+high)|0;
            high=rotate(high,19);
        }
        let i=0;
        for(;i+1<value.length;i+=2)mix(value.charCodeAt(i)|(value.charCodeAt(i+1)<<16));
        mix(i<value.length?value.charCodeAt(i)|0x800000:0x80);
        mix(0);
        return low^high;
    }
    function hash(type,cmp,value){
        if(cmp?.$setComparer)return S.collections.hashSet(cmp.$setComparer,value);
        if(value==null)return 0;
        if(cmp?.$ordinal)return cmp.ignore&&value.length?foldedHash(ordinal(value,true)):S.boxes.hash(value);
        if(cmp&&!cmp.$standard)return invoke(slots[type]?.hash,cmp,[value])|0;
        const meta=slots[type];
        if(meta?.nullable)return hash(meta.nullable,null,value);
        if(value.$box||typeof value==='string')return S.boxes.hash(value);
        const exact=S.boxes.valueOp(type,'hash',value);
        if(exact!=null)return exact;
        const id=S.boxes.override(value,'GetHashCode');
        if(Number.isInteger(id))return S.run(id,[value.$struct?S.ref([M.copy(value)],0):value])|0;
        if(value.$i64||typeof value==='number'||typeof value==='boolean')return M.numberHash(meta?.numeric||type,value);
        if(value.$type==='System.TimeSpan'||value.$type==='System.Guid'||value.$type==='System.Decimal'||
            value.$type==='System.DateTime'||value.$type==='System.DateTimeOffset')return S.boxes.hash(value);
        if(S.values?.isGrid(type))return S.values.gridHash(type,value);
        if(value.$type==='Hash128'&&S.hashes)return S.hashes.code(value);
        if(meta?.record)return S.boxes.hash(S.boxes.wrap(type,value));
        if(value.$struct)return S.boxes.hash(S.boxes.valueKey(value));
        return S.boxes.hash(S.collections.key(value));
    }
    function compare(type,cmp,a,b,boxed=false){
        if(cmp?.compare)return S.broadcast(cmp.compare,[M.copy(a),M.copy(b)]);
        if(cmp?.$ordinal){a=normalized(a,cmp);b=normalized(b,cmp)}
        else if(cmp&&!cmp.$standard)return invoke(slots[type]?.order,cmp,[a,b]);
        if(a==null||b==null)return a==null?b==null?0:-1:1;
        const methods=slots[type];
        if(methods?.nullable)return compare(methods.nullable,null,a,b);
        const exact=S.boxes.valueOp(type,'order',a,b);
        if(exact!=null)return exact;
        const result=boxed?null:left('compare',methods?.compareTo,a,b);
        if(result!=null)return result;
        if(a===b)return 0;
        // The non-generic fallback tries IComparable on either operand.
        // Object keys do not gain IComparable<T> by unboxing.
        if(!boxed&&Number.isInteger(methods?.legacy)){
            const pack=x=>x?.$struct?S.boxes.wrap(x.$type,x):x;
            const first=left('compare',methods.legacy,a,pack(b));
            if(first!=null)return first;
            const other=left('compare',methods.legacy,b,pack(a));
            if(other!=null)return -other|0;
        }
        if(a.$box&&b.$box&&a.$type===b.$type)return compare(a.$type,null,a.value,b.value,true);
        if(a.$type==='Hash128'&&b.$type==='Hash128'&&!a.$box&&!b.$box&&S.hashes)return S.hashes.compare(a,b);
        if(methods?.numeric&&!a.$box&&!b.$box)return Math.sign(M.numberCompare(methods.numeric,a,b,S.i64));
        if(a.$i64||b.$i64)return S.i64.compare(a,b,type==='System.UInt64');
        if(typeof a==='number'&&typeof b==='number')return M.numberCompare(type,a,b,S.i64);
        if(!a.$box&&!b.$box&&a.$type===b.$type){
            if(a.$type==='System.TimeSpan')return S.i64.compare(a.ticks??0,b.ticks??0);
            if(a.$type==='System.Decimal'&&S.decimal)return S.decimal.compare(a,b);
            if(a.$type==='System.Guid'&&S.guids)return S.guids.call('CompareTo',a,[b]);
        }
        if(S.civil&&a.$type===b.$type&&(a.$type==='System.DateTime'||a.$type==='System.DateTimeOffset'))
            return S.i64.compare(S.civil.key(a),S.civil.key(b));
        if(typeof a==='number'&&Number.isNaN(a))return Number.isNaN(b)?0:-1;
        if(typeof b==='number'&&Number.isNaN(b))return 1;
        if(typeof a==='object'||typeof b==='object')
            throw S.exception('Values must implement a comparison interface','System.ArgumentException');
        return a<b?-1:1;
    }
    // Comparer<T> also implements the erased collection interfaces.
    // The CLR checks isinst T before unboxing, even for widened numbers.
    function erased(type,value){
        const actual=slots[type]?.nullable||type;
        if(!S.matches(value,actual))throw S.exception('Wrong comparer operand type','System.ArgumentException');
        return value.$box&&S.boxes.name(value)===actual?M.copy(value.value):value;
    }
    function call(type,kind,name,target,args){
        let [a,b]=args;
        const x=S.get(target);
        switch(name){
            case 'get_Ordinal':return strings[0];
            case 'get_OrdinalIgnoreCase':return strings[1];
            case 'get_Default':return standard(type,kind);
            case 'Create':
                if(a==null)throw S.exception('Comparison is required','System.ArgumentNullException');
                return {$type:'System.Collections.Generic.Comparer`1',compare:a,keyType:type};
        }
        if(!x)throw S.exception('Missing comparer','System.NullReferenceException');
        if(type==='System.Object'&&x.keyType&&x.keyType!==type){
            type=x.keyType;
            if(name==='GetHashCode'){
                if(a==null)return 0;
            }else{
                if(name==='Equals'&&a===b)return 1;
                if(a==null||b==null)return name==='Equals'?0:a==null?b==null?0:-1:1;
                b=erased(type,b);
            }
            a=erased(type,a);
        }
        switch(name){
            case 'Equals':return +equal(type,x,a,b);
            case 'Compare':return compare(type,x,a,b);
            case 'GetHashCode':
                if(x.$ordinal&&a==null)throw S.exception('Key is required','System.ArgumentNullException');
                return hash(type,x,a);
        }
        throw Error('Unsupported comparison '+name);
    }
    function index(type,comparer){
        const buckets=new Map();
        // Default integer vector keys have exact component equality.
        // Intern the tuple directly, retaining the map's stable tokens.
        // Explicit comparers still use their own hash and Equals methods.
        if((type==='Vector2Int'||type==='Vector3Int')&&(!comparer||comparer.$standard)){
            const third=type==='Vector3Int';
            return {type,comparer,locate(key,create){
                const code=third?key.x+','+key.y+','+key.z:key.x+','+key.y;
                let token=buckets.get(code);
                if(!token&&create){
                    token={code,key:M.copy(key)};
                    buckets.set(code,token);
                }
                return token||null;
            },remove:token=>buckets.delete(token.code),clear:()=>buckets.clear()};
        }
        function locate(key,create){
            const code=hash(type,comparer,key);
            let entries=buckets.get(code);
            if(entries){
                for(const token of entries)if(equal(type,comparer,token.key,key))return token;
            }
            if(!create)return null;
            if(!entries)buckets.set(code,entries=[]);
            const token={code,key:M.copy(key)};
            entries.push(token);
            return token;
        }
        function remove(token){
            const list=buckets.get(token.code);
            const i=list.indexOf(token);
            if(i>=0)list.splice(i,1);
            if(!list.length)buckets.delete(token.code);
        }
        return {type,comparer,locate,remove,clear:()=>buckets.clear()};
    }
    // Application implementations run through the closed virtual slot
    // before this fallback. Only unbox the receiving framework value.
    function typed(type,order,target,b){
        const x=S.get(target);
        if(x==null)S.nullCall();
        const a=x.$box?x.value:x;
        return order?compare(type,null,a,b):+equal(type,null,a,b);
    }
    return {standard,call,equal,hash,compare,index,culture,from,typed};
}
