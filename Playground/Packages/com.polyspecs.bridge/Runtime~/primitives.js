// Decode draw calls once at submission. A recorded command retains its buffer
// references, so indirect arguments and index data are resolved on execution.
function polyPrimitives(M,S){
    const fail=(message,type='System.ArgumentException')=>{throw S.exception(message,type)};
    const unsupported=message=>fail(message,'System.NotSupportedException');
    const storage=()=>S.compute?.storage||unsupported('Procedural drawing needs graphics buffers');
    const isBuffer=x=>x?.$type==='GraphicsBuffer'||x?.$type==='ComputeBuffer';
    function requireBuffer(x,flags){
        const b=storage().requireBuffer(x);
        if(flags===2&&(b.$type!=='GraphicsBuffer'||!(b.flags&2)||b.stride!==2&&b.stride!==4))
            fail('Use a GraphicsBuffer with Target.Index and two- or four-byte elements');
        if(flags===256&&!(b.flags&256))fail('Use an indirect arguments buffer');
        return b;
    }
    const natural=(n,field)=>{
        if(!Number.isInteger(n)||n<0||n>0xffffffff)fail('Invalid draw '+field,'System.ArgumentOutOfRangeException');
        return n;
    };
    const usesMesh=name=>name==='RenderMeshPrimitives'||name==='RenderMeshIndirect'||
        name==='DrawMeshInstancedProcedural'||name==='DrawMeshInstancedIndirect';
    function meshDraw(name,items,recorded){
        const modern=name.startsWith('Render'),indirect=name.endsWith('Indirect');
        let i=0,commands=1,start=0,offset=0,count=0,instances=1,pass=-1,base=0;
        const params=modern?S.get(items[i++]):null;
        const mesh=items[i++],part=modern&&indirect?0:items[i++];
        if(!mesh||mesh.$dead||!mesh.parts?.length)fail('Missing procedural mesh');
        if(!Number.isInteger(part)||!mesh.parts[part])fail('Invalid mesh submesh index');
        const sub=mesh.parts[part];
        const material=modern?params.material:items[i++];
        if(!material||material.$dead)fail('Missing procedural material','System.ArgumentNullException');
        let bounds=modern?params.worldBounds:null;
        if(recorded)pass=items[i++];
        else if(!modern)bounds=items[i++];
        let argumentsBuffer;
        if(indirect){
            argumentsBuffer=items[i++];
            const source=requireBuffer(argumentsBuffer,256);
            if(modern){
                commands=natural(items[i++]??1,'command count');
                offset=natural(items[i++]??0,'start command')*20;
            }else offset=natural(items[i++]??0,'argument offset');
            if(offset%4||offset+commands*20>source.data.length)fail('Indirect mesh draws need 20 bytes per command at a word-aligned offset');
        }else{
            count=sub.indices.length;
            instances=natural(items[i++]??1,'instance count');
            start=S.meshes.buffers.indexStart(mesh,part);base=sub.base??0;
        }
        let block=modern?params.matProps:items[i++],layer=0,cast=0,receive=false,view;
        if(modern){
            layer=params.layer??0;cast=params.shadowCastingMode??0;receive=params.receiveShadows;view=params.camera;
        }else if(!recorded){
            cast=items[i++]??1;receive=items[i++]??true;layer=items[i++]??0;view=items[i++];
        }
        if(layer<0||layer>31)fail('Layer must be between 0 and 31');
        const topology=sub.mode??0;
        if(![0,2,3,4,5].includes(topology))fail('Invalid mesh topology');
        return {mesh,modern,indirect,topology,pass,base,material,params,bounds,block,view:view?.$node,
            layer,cast,receive,instances,count,argumentsBuffer,offset,commands,start};
    }
    function meshView(mesh){
        const buffers=S.meshes.buffers;
        const actual=buffers.graphics(mesh),bytes=buffers.indexData(actual),stride=actual.format?4:2;
        return {count:bytes.length/stride,stride,mesh:actual,view:new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)};
    }
    function decode(name,items,recorded){
        if(usesMesh(name))return meshDraw(name,items,recorded);
        const modern=name.startsWith('RenderPrimitives'),now=name.endsWith('Now');
        const indirect=name.includes('Indirect');
        let i=0,pass=-1,params=null,topology,material,bounds,block,view,layer=0,matrix,index=null,
            cast=1,receive=true,offset=0,start=0,commands=1,argumentsBuffer=null,count=0,instances=1;
        if(recorded){
            if(isBuffer(items[0])||items[0]==null)index=items[i++];
            matrix=items[i++];material=items[i++];pass=items[i++];topology=items[i++];
        }else if(modern){
            params=S.get(items[i++]);topology=items[i++];
            if(name.includes('Indexed'))index=items[i++];
            material=params.material;bounds=params.worldBounds;block=params.matProps;
            layer=params.layer??0;view=params.camera;cast=params.shadowCastingMode??0;receive=params.receiveShadows;
        }else{
            if(!now){material=items[i++];bounds=items[i++];}
            topology=items[i++];
            if(indirect?isBuffer(items[i+1]):isBuffer(items[i]))index=items[i++];
        }
        if(![0,2,3,4,5].includes(topology))fail('Invalid mesh topology');
        if(!now&&(!material||material.$dead))fail('Missing material for '+name,'System.ArgumentNullException');
        if(index!==null)requireBuffer(index,2);
        else if(name.includes('Indexed')||recorded&&items[0]==null||!modern&&indirect&&items[now?1:3]==null)fail('Missing index buffer','System.ArgumentNullException');
        if(indirect){
            argumentsBuffer=items[i++];
            const buffer=requireBuffer(argumentsBuffer,256),stride=index?20:16;
            if(modern){
                commands=natural(items[i++]??1,'command count');
                start=natural(items[i++]??0,'start command');
                offset=start*stride;
            }else offset=natural(items[i++]??0,'argument offset');
            if(offset%4||offset+commands*stride>buffer.data.length)fail('Draw arguments exceed the buffer or are not word-aligned');
        }else{
            count=natural(items[i++],'element count');
            if(modern&&index)start=natural(items[i++]??0,'start index');
            instances=natural(items[i++]??1,'instance count');
        }
        if(recorded)block=items[i];
        else if(!modern&&!now){
            view=items[i++];block=items[i++];cast=items[i++]??1;receive=items[i++]??true;layer=items[i++]??0;
        }
        if(layer<0||layer>31)fail('Layer must be between 0 and 31');
        return {topology,modern,now,indirect,matrix,pass,material,block,view:view?.$node,params,layer,cast,receive,bounds,
            index,argumentsBuffer,count,instances,start,commands,offset};
    }
    function ranges(draw,multiplier=1){
        const {commands,argumentsBuffer,offset,count,instances,start,topology}=draw;
        const index=draw.index||draw.mesh;
        const buffer=draw.mesh?meshView(draw.mesh):index&&requireBuffer(index,2),args=argumentsBuffer&&requireBuffer(argumentsBuffer,256);
        const width=topology===0?3:topology===2?4:topology===3?2:1,stride=index?20:16;
        const list=[];
        let total=0;
        for(let i=0;i<commands;i++){
            const command=offset+i*stride;
            const word=j=>args.view.getUint32(command+j*4,true);
            // An indirect buffer supplies the final GPU instance count.
            // SetInstanceMultiplier scales only explicitly recorded counts.
            const size=args?word(0):count,copies=args?word(1):instances*multiplier;
            if(!size||!copies)continue;
            const first=args?word(2):index?start:0,base=args&&index?args.view.getInt32(command+12,true):(draw.base??0);
            const instance=args?word(index?4:3):0;
            if(size%width||topology===4&&size<2)fail('Draw count is incompatible with topology');
            if(index&&first+size>buffer.count)fail('Index range exceeds the index buffer');
            if(!index&&first+size>0x100000000||instance+copies>0x100000000)fail('Draw range overflows uint32');
            if(size*copies>262144-total||list.length>=1024)
                unsupported('A submission can expand up to 262144 vertices in 1024 nonempty commands');
            const batch={count:size,instances:copies,first,base,instance,command:draw.modern?command/stride:0,offset:command};
            if(index){
                batch.indices=new Uint32Array(size);
                batch.mesh=buffer.mesh;
                const read=buffer.stride===2?'getUint16':'getUint32';
                for(let j=0;j<size;j++){
                    const value=buffer.view[read]((first+j)*buffer.stride,true)+base;
                    batch.indices[j]=natural(value,'base vertex');
                    if(buffer.mesh&&value>=buffer.mesh.vertexCount)fail('Index outside the vertex stream');
                }
            }
            list.push(batch);
            total+=size*copies;
        }
        return list;
    }
    const attributes={POSITION:'vertices',NORMAL:'normals',TANGENT:'tangents',COLOR:'colors',TEXCOORD0:'uv',
        TEXCOORD1:'uv2',TEXCOORD2:'uv3',TEXCOORD3:'uv4',TEXCOORD4:'uv5',TEXCOORD5:'uv6',TEXCOORD6:'uv7',TEXCOORD7:'uv8'};
    function stream(mesh,key,make){
        const semantic=key.slice('_PolyStream'.length),property=attributes[semantic];
        if(!mesh||!property)unsupported('Vertex program requires a mesh '+semantic+' stream');
        const b=make(mesh.vertexCount,16),bytes=new Float32Array(b.data.buffer,b.data.byteOffset,4*mesh.vertexCount);
        const data=mesh[property],fallback=property==='colors'?[1,1,1,1]:[0,0,0,1];
        for(let i=0;i<mesh.vertexCount;i++){
            const item=data?.[i],v=item?M.ar(item):fallback,p=i*4;
            bytes[p]=v[0];bytes[p+1]=v[1]??0;bytes[p+2]=v[2]??0;bytes[p+3]=v[3]??1;
        }
        return {buffer:b};
    }
    function read(draw,key,type,optional=false){
        const {material,block}=draw;
        const query=(target,value,op)=>S.visual.call(target,op,value,[key]);
        if(block&&(query('MaterialPropertyBlock',block,'Has'+type)||type.endsWith('Array')&&query('MaterialPropertyBlock',block,'Get'+type)!=null))
            return query('MaterialPropertyBlock',block,'Get'+type);
        if(optional&&!query('Material',material,'HasProperty')&&
                !(type==='Matrix'&&query('Material',material,'HasMatrix'))&&!type.endsWith('Array'))return null;
        return query('Material',material,'Get'+type);
    }
    function field(draw,f){
        const {key}=f;
        const type=f.columns>1?'Matrix':f.rows>1?'Vector':f.type==='f'?'Float':'Integer';
        if(f.count>1)return read(draw,key,type==='Integer'?'FloatArray':type+'Array',true);
        let value=read(draw,key,type,true);
        if(value==null&&type==='Integer')value=read(draw,key,'Float',true);
        if(value==null&&key.endsWith('_ST')&&type==='Vector'){
            const main=key.slice(0,-3);
            const uv=k=>S.visual.call('Material','GetTexture'+k,draw.material,[main]);
            const p=uv('Scale'),t=uv('Offset');
            value=M.q(p.x,p.y,t.x,t.y);
        }
        return value;
    }
    function expand(program,index,draw,batch,properties,gpu={m11:1,m22:-.5,m23:.5}){
        const {count,instances,indices,first,instance,command}=batch;
        const size=count*instances,desc=program.kernels[index];
        if(!desc)unsupported('The requested shader pass has no vertex program');
        const compute=S.compute;
        if(!compute?.supported())unsupported('A native compute device is required for ID-driven vertex programs');
        const values=new Map(Object.entries(properties));
        const kernel={...desc,bound:new Map()};
        const x={kernels:new Map([[index,kernel]]),keywords:program.keywords,
            local:new Set((program.keywordInfo||[]).filter(k=>!(k[2]&1)).map(k=>k[0])),
            keys:draw.material.keywords||new Set(),values};
        const v=compute.variant(x,kernel);
        const temporary=[];
        function make(length,stride){
            const b=compute.storage.call('GraphicsBuffer','.ctor',null,[16,length,stride]);
            temporary.push(b);
            return b;
        }
        const override=name=>draw.block?.values?.[name]??draw.material.values?.[name];
        try{
            const vertices=make(size,48);
            values.set('_PolyVerticesTotal',size);values.set('_PolyElements',count);
            values.set('_PolyIndexed',+!!indices);values.set('_PolyFirst',first);
            values.set('_PolyFirstInstance',instance);values.set('unity_BaseCommandID',command);
            for(const s of v.slots){
                const key=s.name;
                if(s.kind==='b'){
                    if(s.write&&key!=='_PolyVertices')unsupported('Vertex programs cannot write additional storage');
                    let b;
                    if(key==='_PolyVertices'){
                        if(s.stride!==48||!s.write)fail('Invalid vertex output layout');
                        b={buffer:vertices};
                    }else if(key==='_PolyIndices'){
                        const address=make(indices?.length||1,4);
                        if(indices)new Uint32Array(address.data.buffer,address.data.byteOffset,indices.length).set(indices);
                        b={buffer:address};
                    }else if(key.startsWith('_PolyStream'))b=stream(batch.mesh,key,make);
                    else if(key==='unity_IndirectDrawArgs'){
                        if(!draw.modern||!draw.indirect)unsupported('UnityIndirect needs an indirect rendering command');
                        const src=storage().requireBuffer(draw.argumentsBuffer);
                        // ByteAddressBuffer views read the wire format independently of the asset stride.
                        b={buffer:{...src,flags:src.$type==='ComputeBuffer'?src.flags|1:src.flags|32}};
                    }else b=override('$buffer:'+key);
                    if(b)kernel.bound.set(key,b);
                }else if(s.kind==='c'){
                    const constant=override('$constant:'+key);
                    if(constant){values.set(key,constant);continue}
                    for(const f of s.fields)if(!values.has(f.key)){
                        const value=field(draw,f);
                        if(value!=null)values.set(f.key,value);
                    }
                }else if(s.kind==='t'){
                    const image=read(draw,key,'Texture',true);
                    if(image)compute.shader('SetTexture',x,[index,key,image]);
                }else if(s.kind!=='s')unsupported('Unknown vertex program resource '+key);
            }
            compute.dispatch(x,index,[Math.ceil(size/64),1,1]);
            // Copy typed components into the transient stream. All staging
            // storage, including a failed submission, is released below.
            const data=new Float32Array(vertices.data.buffer,vertices.data.byteOffset,size*12);
            const points=[];
            for(let i=0;i<size;i++){
                const k=i*12;
                if(!Number.isFinite(data[k]+data[k+1]+data[k+2]+data[k+3]+data[k+4]+data[k+5]+data[k+6]+data[k+7]+data[k+8]+data[k+9]))
                    fail('Nonfinite output from procedural vertex program');
                const clip=M.q(data[k],data[k+1]/gpu.m11,(data[k+2]-gpu.m23*data[k+3])/gpu.m22,data[k+3]);
                points.push({clip,tint:M.color(data[k+4],data[k+5],data[k+6],data[k+7]),coords:[],
                    all:M.v(data[k+8],data[k+9],data[k+10])});
            }
            return points;
        }finally{for(const t of temporary)compute.storage.release(t)}
    }
    const matrix=(op,t,...args)=>S.values.call('Matrix4x4',op,t,args);
    const identity=()=>matrix('get_identity',null);
    const mul=(a,b)=>matrix('op_Multiply',null,a,b);
    function projection(view,object,into){
        const info=view.projection;
        const screen=S.cameras.pixels(info);
        const gpu=m=>S.targets.call('GL','GetGPUProjectionMatrix',null,[m,into]);
        const projection=gpu(S.cameras.projection(info)),basis=S.cameras.view(view);
        const transform=object||identity(),inv=matrix('Inverse',null,transform);
        const t=S.time.time,dt=S.time.deltaTime,stable=S.time.smoothDeltaTime||dt;
        const phase=fn=>M.q(fn(t/8),fn(t/4),fn(t/2),fn(t));
        const remap=gpu(identity()),ratio=info.near?info.far/info.near:0;
        const invFar=info.far?1/info.far:0,depth=remap.m22<0?ratio-1:1-ratio,bias=remap.m22<0?1:ratio;
        const vp=mul(projection,basis),inverse=m=>matrix('Inverse',null,m);
        const values={unity_ObjectToWorld:transform,unity_WorldToObject:inv,UNITY_MATRIX_VP:vp,
            UNITY_MATRIX_V:basis,UNITY_MATRIX_P:projection,_WorldSpaceCameraPos:S.cameras.motion(view).p,
            unity_MatrixInvV:inverse(basis),unity_MatrixInvP:inverse(projection),unity_MatrixInvVP:inverse(vp),
            unity_WorldTransformParams:M.q(0,0,0,matrix('get_determinant',transform)<0?-1:1),
            _ProjectionParams:M.q(remap.m11,info.near,info.far,invFar),
            _ZBufferParams:M.q(depth,bias,depth*invFar,bias*invFar),
            unity_OrthoParams:M.q(info.size*info.aspect,info.size,0,+!!info.ortho),
            _ScreenParams:M.q(screen.width,screen.height,1+1/screen.width,1+1/screen.height),
            _Time:M.q(t/20,t,2*t,3*t),unity_DeltaTime:M.q(dt,dt?1/dt:0,stable,stable?1/stable:0),
            _SinTime:phase(Math.sin),_CosTime:phase(Math.cos)};
        return {values,gpu:remap};
    }
    function paint(draw,desc){
        const [src,dst,srcAlpha,dstAlpha,op,opAlpha,mask,cull,depth,write]=desc.states.map(value=>
            typeof value==='string'?read(draw,value,'Float'):value);
        const main=desc.texture?read(draw,desc.texture,'Texture'):null;
        const material=S.visual.asset({name:'Procedural surface',transparent:!!dst||!write,
            texture:main?.id,color:M.color(),values:{
                '@_Cull':cull,'@_ZWrite':write,'@_ZTest':depth,'@_SrcBlend':src,'@_DstBlend':dst}});
        return {material,blend:{writeMask:mask,sourceColorBlendMode:src,destinationColorBlendMode:dst,
            sourceAlphaBlendMode:srcAlpha,destinationAlphaBlendMode:dstAlpha,colorBlendOperation:op,alphaBlendOperation:opAlpha}};
    }
    function listed(material){
        return !!S.doc.primitives?.[material?.shader?.name];
    }
    function visible(draw,camera){
        if(!camera?.projection||camera.dead||!((camera.projection.mask??-1)&(1<<draw.layer)))return false;
        const bounds=draw.bounds;
        if(!bounds?.center||!bounds.extents)return true;
        const clip=mul(S.cameras.projection(camera.projection),S.cameras.view(camera));
        for(let i=0;i<3;i++)for(const d of [1,-1]){
            const k=j=>clip['m3'+j]+d*clip['m'+i+j];
            const x=k(0),y=k(1),z=k(2),c=bounds.center,r=bounds.extents;
            if(x*c.x+y*c.y+z*c.z+k(3)+Math.abs(x)*r.x+Math.abs(y)*r.y+Math.abs(z)*r.z<0)return false;
        }
        return true;
    }
    function execute(name,args,context,currentMaterial,currentPass=0){
        const draw=decode(name,args,!!context);
        if(draw.now){
            draw.material=currentMaterial;
            draw.pass=currentPass;
            if(!currentMaterial||currentMaterial.$dead)fail('Call Material.SetPass before an immediate procedural draw');
        }
        const id=S.doc.primitives?.[draw.material?.shader?.name];
        const program=S.doc.compute?.shaders?.[id];
        if(!program)unsupported('No ID-driven vertex program was exported for '+(draw.material?.shader?.name||'this material'));
        if(draw.pass < -1||draw.pass>=Object.keys(program.kernels).length)fail('Invalid shader pass');
        const sequence=draw.pass===-1?Object.keys(program.kernels).map(Number):[draw.pass];
        const selected=ranges(draw,context?.multiplier);
        if(!selected.length)return [];
        const direct=!!context||draw.now;
        const single=direct?S.gl.destination(context):draw.view;
        const cameras=single?[single]:direct?[]:S.cameras.all();
        if(direct&&!single)fail('Procedural drawing needs a camera or a color target');
        const results=[];
        for(const view of cameras){
            if(!direct&&!visible(draw,view))continue;
            const {values,gpu}=projection(view,draw.matrix,!!view.projection.target);
            for(const pass of sequence){
                const desc=program.kernels[pass],surface=paint(draw,desc);
                for(const batch of selected){
                    const points=expand(program,pass,draw,batch,values,gpu);
                    const n=S.gl.geometry(view,draw.topology,points,batch.count,surface.material,direct);
                    if(!n)continue;
                    n.stateBlock.blendState={blendState0:surface.blend};n.stateBlock.mask|=1;
                    if(!direct)n.layer=draw.layer;
                    n.renderFlags=[draw.cast,!!draw.receive,false,0,0];
                    results.push(n);
                }
            }
        }
        return results;
    }
    return {decode,ranges,expand,execute,listed,usesMesh};
}
