// Unity player SerializedFile metadata and type trees. Object references
// keep both words of the path ID even on runtimes without BigInt. The
// loader never treats asset names or field strings as executable code.
function polySerializedFile(api,decode,fail,schemas={}){
    const {require,reader}=api;
    // Unity common string offsets used by the player object decoder.
    const common={
        0:'AABB',49:'Array',55:'Base',60:'BitField',76:'bool',81:'char',86:'ColorRGBA',106:'data',117:'double',
        155:'first',161:'float',172:'GameObject',208:'GUID',222:'int',231:'long long',241:'map',245:'Matrix4x4f',
        263:'MonoBehaviour',277:'MonoScript',349:'m_Enabled',374:'m_GameObject',387:'m_Index',427:'m_Name',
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
    function typeTree(r){
        const count=r.length(32768),length=r.length(1048576);
        require(count>0,'No root in type tree');
        const flat=[];
        for(let i=0;i<count;i++){
            r.skip(2);
            const level=r.u8(),flags=r.u8(),t=r.u32(),k=r.u32(),size=r.i32();
            r.skip(4);
            const align=r.i32()&16384;
            r.skip(8);
            flat.push([level,t,k,size,!!align,flags]);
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
    function metadata(buffer){
        const head=reader(buffer);head.skip(8);
        require(head.u32()===22,'Expected Unity serialized file version 22');
        head.skip(4);
        const endian=head.u8();head.skip(3);
        const length=head.u32(),size=head.u64(),offset=head.u64();
        head.skip(8);
        require(endian<2&&size<=buffer.length&&offset<=size&&length<=offset-head.at(),'Invalid serialized file size');
        const r=reader(head.raw(length),!endian);
        const unity=r.string(256),platform=r.i32(),embedded=r.u8(),count=r.length(4096),types=[];
        let nodes=0;
        function type(ref=false){
            const id=r.i32(),stripped=r.u8(),script=r.i16();
            if(ref?script>=0:id===114)r.skip(16);
            const hash=hex(r.raw(16)),key=id+'-'+hash;
            const flat=embedded?typeTree(r):schemas[key];
            if(embedded){
                if(ref){r.string();r.string();r.string();}
                else r.skip(4*r.length());
            }
            if(flat){
                nodes+=flat.length;require(nodes<=131072,'Type tree budget exceeded');
            }
            return {id,stripped,script,hash,key,flat,root:flat&&tree(flat)};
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
        return {unity,platform,types,objects,files,little:!endian,embedded};
    }
    function readObject(row,little=true){
        const data=reader(row.bytes,little),root=row.info.root;
        if(!root)fail('No schema for stripped Unity class '+row.info.key);
        let budget=1048576;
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
                for(const child of children)value[child.k]=read(child);
            }else value=scalar(node);
            if(node.align)data.align(4);
            return value;
        }
        const value=read(root);
        require(data.remaining()===0,'Unexpected trailing bytes on '+root.t);
        return value;
    }
    return {metadata,readObject};
}
