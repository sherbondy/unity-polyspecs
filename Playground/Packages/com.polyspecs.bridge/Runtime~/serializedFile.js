// Unity player SerializedFile metadata and type trees. Object references
// keep both words of the path ID even on runtimes without BigInt. The
// loader never treats asset names or field strings as executable code.
function polySerializedFile(api,decode,fail,schemas={}){
    const {require,reader}=api;
    // Unity common string offsets used by the player object decoder.
    const common={
        0:'AABB',49:'Array',55:'Base',60:'BitField',76:'bool',81:'char',86:'ColorRGBA',106:'data',117:'double',
        155:'first',161:'float',172:'GameObject',208:'GUID',222:'int',231:'long long',241:'map',245:'Matrix4x4f',
        263:'MonoBehaviour',277:'MonoScript',299:'m_Curve',349:'m_Enabled',374:'m_GameObject',387:'m_Index',427:'m_Name',
        490:'m_Script',519:'m_Type',526:'m_Version',543:'pair',548:'PPtr<Component>',564:'PPtr<GameObject>',
        581:'PPtr<Material>',596:'PPtr<MonoBehaviour>',616:'PPtr<MonoScript>',633:'PPtr<Object>',659:'PPtr<Sprite>',
        672:'PPtr<TextAsset>',688:'PPtr<Texture>',702:'PPtr<Texture2D>',718:'PPtr<Transform>',741:'Quaternionf',
        753:'Rectf',778:'second',789:'short',795:'size',800:'SInt16',807:'SInt32',814:'SInt64',821:'SInt8',
        840:'string',847:'TextAsset',866:'Texture',874:'Texture2D',884:'Transform',894:'TypelessData',907:'UInt16',
        914:'UInt32',921:'UInt64',928:'UInt8',934:'unsigned int',947:'unsigned long long',966:'unsigned short',
        981:'vector',988:'Vector2f',997:'Vector3f',1006:'Vector4f',1152:'FileSize',1161:'Hash128'
    };
    function hex(bytes){
        let result='';
        for(const n of bytes)result+=n.toString(16).padStart(2,'0');
        return result;
    }
    const path=r=>r.pair().join(':');
    function typeTree(r,compact=false){
        const count=r.length(32768),length=r.length(1048576);
        require(count>0,'No root in type tree');
        const flat=[];
        for(let i=0;i<count;i++){
            r.skip(2);
            const level=r.u8(),flags=r.u8(),t=r.u32(),k=r.u32(),size=r.i32();
            r.skip(4);
            const align=r.i32()&16384;
            const row=[level,t,k,size,!!align,flags];
            if(compact&&(flags&32))row.push(r.u64());
            else r.skip(8);
            flat.push(row);
        }
        const text=r.raw(length),seen=new Map();
        let total=0;
        function word(n){
            if(n>=2147483648)return common[n&0x7fffffff]||('#'+(n&0x7fffffff));
            if(seen.has(n))return seen.get(n);
            const s=reader(text);s.goto(n);
            const value=s.string();
            total+=value.length;
            require(total<=1048576,'Excessive type metadata');
            seen.set(n,value);return value;
        }
        for(const node of flat){node[1]=word(node[1]);node[2]=word(node[2]);}
        return flat;
    }
    function tree(flat){
        const stack=[];
        for(const [level,t,k,size,align,flags] of flat){
            require(level<=stack.length&&level<=64&&(level>0||!stack.length),'Invalid type tree depth');
            const node={t,k,size,align,flags,children:[]};
            stack.length=level;
            if(level>0)stack[level-1].children.push(node);
            stack.push(node);
        }
        return stack[0];
    }
    // In SerializedFile 26 a type owns a compact tree plus a table of
    // references to subtrees shared by all objects in this file. Resolve
    // them only after the complete type dictionary has been read.
    function compactTrees(little){
        const shared=new Map();
        let available=131072,expanded=131072;
        function collect(r){
            const id=hex(r.raw(16)),source=reader(r.raw(r.length(4*1024*1024)),little);
            require(source.u32()===0x7474686d&&source.u32()===33,'Unknown Unity type tree encoding');
            const rows=typeTree(source,true);
            available-=rows.length;
            require(available>=0,'Type tree budget exceeded');
            const ids=[],count=source.length(32768);
            for(let i=0;i<count;i++)ids.push(hex(source.raw(16)));
            require(!source.remaining(),'Trailing data in compact type tree');
            for(let i=0;i<rows.length;i++){
                const node=rows[i],level=node[0];
                require(i===0?level===0:level>0&&level<=rows[i-1][0]+1,'Invalid type tree depth');
                if(node[5]&32){
                    require(i>0&&node[6]<ids.length&&(!rows[i+1]||rows[i+1][0]<=level),'Invalid shared type index');
                    node[6]=ids[node[6]];
                }
            }
            const prior=shared.get(id);
            if(prior)require(JSON.stringify(prior)===JSON.stringify(rows),'Conflicting shared type trees');
            else shared.set(id,rows);
            return id;
        }
        function expand(id){
            const output=[],active=new Set();
            function visit(key,base){
                const rows=shared.get(key);
                require(rows&&!active.has(key),'Missing or cyclic shared type tree');
                active.add(key);
                for(let i=base<0?0:1;i<rows.length;i++){
                    const [level,t,k,size,align,flags,link]=rows[i],depth=base<0?level:level+base;
                    require(depth<=64&&--expanded>=0,'Expanded type tree budget exceeded');
                    // The referring field retains its own name and alignment.
                    output.push([depth,t,k,size,align,flags&~32]);
                    if(flags&32)visit(link,depth);
                }
                active.delete(key);
            }
            visit(id,-1);
            return output;
        }
        return {collect,expand};
    }
    function metadata(buffer){
        const head=reader(buffer);head.skip(8);
        const format=head.u32();
        require(format===22||format===26,'Expected Unity serialized file version 22 or 26');
        head.skip(4);
        const endian=head.u8();head.skip(3);
        const length=head.u32(),size=head.u64(),offset=head.u64();
        head.skip(8);
        require(endian<2&&size<=buffer.length&&offset<=size&&length<=offset-head.at(),'Invalid serialized file size');
        const r=reader(head.raw(length),!endian);
        const unity=r.string(256),platform=r.i32(),embedded=r.u8(),count=r.length(4096),types=[];
        require(embedded===0||embedded===1,'Invalid embedded type tree flag');
        const compact=format===26&&compactTrees(!endian),pending=[];
        let nodes=0;
        const managed=new Map();
        function type(ref=false){
            let names;
            const id=r.i32(),stripped=r.u8(),script=r.i16();
            if(ref?script>=0:id===114)r.skip(16);
            const hash=hex(r.raw(16)),key=id+'-'+hash;
            const shared=embedded&&compact?compact.collect(r):null;
            const flat=embedded?(shared?null:typeTree(r)):schemas[key];
            if(embedded){
                if(ref)names=[r.string(),r.string(),r.string()];
                else r.skip(4*r.length());
            }
            if(flat){
                nodes+=flat.length;require(nodes<=131072,'Type tree budget exceeded');
            }
            const info={id,stripped,script,hash,key,flat,root:flat&&tree(flat)};
            if(names){
                const identity=JSON.stringify(names);
                require(!managed.has(identity),'Duplicate managed reference schema');
                info.names=names;
                managed.set(identity,info);
            }
            if(!ref&&format===26&&id===114)info.managed=managed;
            if(shared)pending.push([info,shared]);
            return info;
        }
        for(let i=0;i<count;i++)types.push(type());
        const objectCount=r.length(),objects=new Map();
        for(let i=0;i<objectCount;i++){
            r.align(4);
            const key=path(r),start=offset+r.u64(),n=r.u32(),info=types[r.i32()];
            require(info&&key!=='0:0'&&!objects.has(key)&&start<=size&&n<=size-start,'Invalid object table entry');
            objects.set(key,{key,info,bytes:buffer.subarray(start,start+n)});
        }
        const scripts=r.length();
        for(let i=0;i<scripts;i++){r.skip(4);r.align(4);r.skip(8);}
        const files=[null],externals=r.length();
        for(let i=0;i<externals;i++){
            r.string();
            const guid=hex(r.raw(16)),type=r.i32(),name=r.string();
            files.push({guid,type,name});
        }
        const references=r.length(4096);
        for(let i=0;i<references;i++)type(true);
        if(compact){
            const count=r.length(32768);
            for(let i=0;i<count;i++)compact.collect(r);
            for(const [info,id] of pending){
                info.flat=compact.expand(id);
                info.root=tree(info.flat);
            }
        }
        return {format,unity,platform,types,objects,files,little:!endian,embedded};
    }
    const registries=new WeakMap();
    function readObject(row,little=true){
        const data=reader(row.bytes,little),root=row.info.root;
        if(!root)fail('No schema for stripped Unity class '+row.info.key);
        let budget=1048576,references;
        // Version 3 stores the reference registry immediately before the
        // first script field. Read its directory first, then bound each
        // object by the size recorded there. References can point forward.
        function registry(){
            require(!references&&data.i32()===3,'Unsupported managed reference registry');
            const length=data.length(data.remaining()),end=data.at()+length;
            const labels=[],entries=[],ids=new Set();
            function label(){
                const bytes=data.raw(data.length(4096));
                data.align(4);
                return decode(bytes);
            }
            for(let i=data.length(4096);i>0;i--){
                const names=[label(),label(),label()];
                const layout=row.info.managed.get(JSON.stringify(names));
                require(layout&&layout.root,'Unknown managed reference schema');
                labels.push(layout);
            }
            for(let i=data.length(65536);i>0;i--){
                const id=path(data),index=data.i32(),size=data.length(data.remaining());
                require(!ids.has(id),'Duplicate managed reference id');
                ids.add(id);
                if(index===-1){
                    require(id==='4294967294:4294967295'&&size===0,'Invalid null reference');
                    continue;
                }
                require(labels[index]&&id!=='4294967294:4294967295','Invalid managed reference index');
                entries.push({id,size,layout:labels[index]});
            }
            references=[];
            for(const {id,size,layout} of entries){
                const stop=data.at()+size;
                require(stop<=end,'Invalid managed reference size');
                const fields=read(layout.root);
                require(data.at()===stop,'Managed reference size mismatch');
                references.push({id,names:layout.names,fields});
            }
            require(data.at()===end,'Invalid managed reference directory size');
        }
        function scalar({t,k,size}){
            switch(t){
                case 'char':case 'bool':case 'UInt8':return data.u8();
                case 'SInt8':return data.i8();
                case 'SInt16':case 'short':return data.i16();
                case 'UInt16':case 'unsigned short':return data.u16();
                case 'int':case 'SInt32':return data.i32();
                case 'UInt32':case 'unsigned int':return data.u32();
                case 'float':return data.f32();
                case 'double':return data.f64();
                case 'UInt64':case 'unsigned long long':case 'FileSize':return k==='offset'?data.u64():data.pair();
                case 'SInt64':case 'long long':return k==='m_PathID'?path(data):data.pair();
                default:require(size>=0,'Unsupported variable-size field '+t);return data.raw(size);
            }
        }
        function read(node){
            require(--budget>=0,'Serialized object too complex');
            const {t,k,children}=node;
            let value;
            if(t==='string'){
                const bytes=data.raw(data.length(data.remaining()));
                value=root.t==='TextAsset'&&k==='m_Script'?bytes:decode(bytes);
                data.align(4);
            }else if(t==='TypelessData'){
                value=data.raw(data.length(data.remaining()));
            }else if(t==='Array'||(node.flags&1)){
                require(children.length===2,'Invalid array type');
                const item=children[1],n=data.length(data.remaining());
                if((item.t==='UInt8'||item.t==='char')&&!item.align)value=data.raw(n);
                else{
                    require(n<=budget,'Serialized array too large');
                    value=[];
                    for(let i=0;i<n;i++)value.push(read(item));
                }
            }else if(children.length===1&&children[0].t==='Array'){
                value=read(children[0]);
            }else if(children.length){
                value=Object.create(null);
                for(const child of children){
                    if(node===root&&row.info.managed&&(child.flags&16))registry();
                    value[child.k]=read(child);
                }
            }else value=scalar(node);
            if(node.align)data.align(4);
            return value;
        }
        const value=read(root);
        require(data.remaining()===0,'Unexpected trailing bytes on '+root.t);
        if(references)registries.set(value,references);
        return value;
    }
    return {metadata,readObject,references:value=>registries.get(value)};
}
