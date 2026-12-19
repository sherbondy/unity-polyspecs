// Turn Unity player records into the same runtime objects used by the
// editor exporter. No deserialized field can install code or choose a
// native entry point. Unsupported objects fail at the load boundary.
function polyBundleAssets(M,S,codec,require){
    const {v,v2,q,color,ar,scale}=M;
    const half=polyPixelFormat(M,S).unhalf;
    let serial=0;
    function texture(value,bytes){
        const settings=value.m_TextureSettings;
        require(value.m_TextureDimension===2&&value.m_ImageCount===1,'Expected a two-dimensional texture');
        const t=S.pixels.call('.ctor',null,[value.m_Width,value.m_Height,value.m_TextureFormat,
            value.m_MipCount,value.m_ColorSpace===0],null,'levels');
        try{
            require(t.data.length===bytes.length,'Texture storage size mismatch');
            t.data.set(bytes);t.name=value.m_Name;
            Object.assign(t,{wrap:settings.m_WrapU,wrapU:settings.m_WrapU,wrapV:settings.m_WrapV,
                wrapW:settings.m_WrapW,aniso:settings.m_Aniso,filter:settings.m_FilterMode,mipMapBias:settings.m_MipBias});
            S.pixels.apply(t,false,!value.m_IsReadable);
            return t;
        }catch(e){S.pixels.destroy(t);throw e;}
    }
    function vertex(data,format,at){
        switch(format){
            case 0:return data.getFloat32(at,true);
            case 1:return half(data.getUint16(at,true));
            case 2:return data.getUint8(at)/255;
            case 3:return Math.max(-1,data.getInt8(at)/127);
            case 4:return data.getUint16(at,true)/65535;
            case 5:return Math.max(-1,data.getInt16(at,true)/32767);
            case 6:return data.getUint8(at);
            case 7:return data.getInt8(at);
            case 8:return data.getUint16(at,true);
            case 9:return data.getInt16(at,true);
            case 10:return data.getUint32(at,true);
            case 11:return data.getInt32(at,true);
        }
    }
    function geometry(raw,source,sprite=false){
        require(!raw.m_MeshCompression&&!raw.m_Shapes?.shapes?.length&&!raw.m_BindPose?.length,
            'Compressed or skinned bundle mesh needs an editor export');
        const input=raw.m_VertexData,n=input.m_VertexCount,strides=[],starts=[];
        const mesh=S.meshes.create(raw.m_Name),info=input.m_Channels;
        const sizes=[4,2,1,1,2,2,1,1,2,2,4,4];
        const attributes=['vertices','normals','tangents','colors','uv','uv2','uv3','uv4','uv5','uv6','uv7','uv8'];
        require(n<=262144&&info.length<=32&&raw.m_SubMeshes.length<=1024,'Bundle mesh too large');
        let work=0;
        for(let j=0;j<info.length;j++){
            const {stream,offset,format,dimension}=info[j],width=dimension&15;
            if(!width)continue;
            require(stream<16&&width<=4&&sizes[format]&&j<attributes.length,'Unsupported vertex attribute');
            require((work+=width*n)<=4194304,'Excessive vertex data');
            strides[stream]=Math.max(strides[stream]||0,offset+sizes[format]*width);
        }
        let cursor=0;
        for(let i=0;i<strides.length;i++){
            starts[i]=cursor;
            cursor=Math.ceil((cursor+n*(strides[i]||0))/16)*16;
        }
        const data=new DataView(source.buffer,source.byteOffset,source.byteLength);
        for(let j=0;j<info.length;j++){
            const {stream,offset,format,dimension}=info[j],width=dimension&15;
            if(!width)continue;
            const stride=strides[stream],first=starts[stream]+offset,size=sizes[format],out=mesh[attributes[j]];
            require(!n||first+stride*(n-1)+width*size<=source.length,'Truncated vertex stream');
            const values=[];
            for(let i=0;i<n;i++){
                for(let k=0;k<width;k++){
                    const x=vertex(data,format,first+i*stride+k*size);
                    require(Number.isFinite(x),'Non-finite vertex');
                    values[k]=x;
                }
                out.push(j<2?v(...values):j===2?q(...values):j===3?color(...values):v2(...values));
            }
        }
        require(mesh.vertices.length===n,'Missing vertex positions');
        const bytes=raw.m_IndexBuffer,indices=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        mesh.vertexCount=n;mesh.format=raw.m_IndexFormat||0;
        const step=mesh.format?4:2;
        let total=0;
        mesh.parts=raw.m_SubMeshes.map(part=>{
            const base=part.baseVertex,mode=part.topology,count=part.indexCount,start=part.firstByte;
            require([0,2,3,4,5].includes(mode)&&start%step===0&&start+count*step<=indices.byteLength&&
                (total+=count)<=1572864,'Invalid index range');
            const out=[];
            for(let i=0;i<count;i++){
                const index=step===4?indices.getUint32(start+i*4,true):indices.getUint16(start+i*2,true);
                require(index+base<n,'Index outside mesh');out.push(index);
            }
            return {base,mode,indices:out};
        });
        if(sprite)S.meshes.measure(mesh);
        else{
            const box=raw.m_LocalAABB;
            mesh.bounds=S.meshes.bounds(v(...ar(box.m_Center)),scale(box.m_Extent,2));
            mesh.readable=+!!raw.m_IsReadable;
        }
        return mesh;
    }
    function sprite(raw,resolve){
        const rd=raw.m_RD,tex=resolve(rd.texture),rect=raw.m_Rect;
        require(tex&&tex.$type==='Texture2D','Sprite texture is not loaded');
        const mesh=geometry(rd,rd.m_VertexData.m_DataSize,true);
        require(mesh.uv.length===mesh.vertexCount&&mesh.vertexCount<=65535&&mesh.parts.every(p=>!p.mode),
            'Invalid sprite geometry');
        const vertices=[],indices=S.meshes.triangles(mesh.parts[0]);
        for(let i=0;i<mesh.vertexCount;i++){
            const p=mesh.vertices[i],uv=mesh.uv[i];
            vertices.push(p.x,p.y,-p.z,0,0,1,uv.x,uv.y);
        }
        const id=':sprite:'+(++serial);
        S.doc.meshes[id]={runtime:{vertices,indices}};
        const result={$type:'Sprite',name:raw.m_Name,runtimeMesh:true,mesh:id,texture:tex.id,
            // Unity expands a planar sprite by 0.1 units on both Z faces.
            center:ar(mesh.bounds.center),size:[mesh.bounds.size.x,mesh.bounds.size.y,Math.fround(.2)],ppu:raw.m_PixelsToUnits,
            pivot:[rect.width*raw.m_Pivot.x,rect.height*raw.m_Pivot.y],
            rect:[rect.x,rect.y,rect.width,rect.height],border:ar(raw.m_Border)};
        return S.visual.addSprite(result);
    }
    function material(raw,resolve){
        const props=raw.m_SavedProperties;
        const read=(items,key)=>items?.find(x=>x.first===key)?.second;
        const c=read(props.m_Colors,'_BaseColor')||read(props.m_Colors,'_Color');
        const image=read(props.m_TexEnvs,'_BaseMap')||read(props.m_TexEnvs,'_MainTex');
        const tex=image&&resolve(image.m_Texture);
        const values=Object.create(null);
        for(const x of props.m_Floats||[])values['@'+x.first]=x.second;
        for(const x of props.m_Colors||[])values['@'+x.first]=ar(x.second);
        return S.visual.asset({name:raw.m_Name,texture:tex?.id,color:c?ar(c):[1,1,1,1],values,
            transparent:raw.m_CustomRenderQueue>=3000||read(props.m_Floats,'_Surface')===1,
            metallic:read(props.m_Floats,'_Metallic'),roughness:1-(read(props.m_Floats,'_Smoothness')??.3),
            uv:image?[...ar(image.m_Scale),...ar(image.m_Offset)]:undefined});
    }
    const bodyKinds={50:'Rigidbody2D',54:'Rigidbody'};
    const shapes={58:'CircleCollider2D',60:'PolygonCollider2D',61:'BoxCollider2D',65:'BoxCollider',
        68:'EdgeCollider2D',70:'CapsuleCollider2D',135:'SphereCollider',136:'CapsuleCollider'};
    // Unity stores physical extents in several layouts. Match the scene
    // compiler's full (diameter, height) sizes, axes and signed layer masks.
    const layers=m=>m?.m_Bits|0;
    function materialRef(c,d2,resolve){
        const mat=c.m_Material&&resolve(c.m_Material);
        if(!mat)return undefined;
        require(mat.$type===(d2?'PhysicsMaterial2D':'PhysicsMaterial'),'Invalid physics material reference');
        return mat;
    }
    function bodyData(c,d2,resolve){
        const body={mass:c.m_Mass,drag:c.m_LinearDamping??c.m_Drag,angularDrag:c.m_AngularDamping??c.m_AngularDrag,
            interpolation:c.m_Interpolate,constraints:c.m_Constraints,continuous:!!c.m_CollisionDetection,
            include:layers(c.m_IncludeLayers),exclude:layers(c.m_ExcludeLayers)};
        require(Number.isFinite(body.mass)&&body.mass>=0&&Number.isFinite(body.drag)&&Number.isFinite(body.angularDrag),
            'Invalid bundled Rigidbody');
        if(d2)return Object.assign(body,{d2:true,bodyType:c.m_BodyType,kinematic:c.m_BodyType!==0,simulated:!!c.m_Simulated,
            fullKinematic:!!c.m_UseFullKinematicContacts,autoMass:!!c.m_UseAutoMass,gravity:c.m_GravityScale,
            sleepMode:c.m_SleepingMode,material2D:materialRef(c,true,resolve)});
        Object.assign(body,{gravity:c.m_UseGravity?1:0,kinematic:!!c.m_IsKinematic,detect:true,
            ccd:c.m_CollisionDetection,massDirty:true});
        const center=ar(c.m_CenterOfMass),inertia=ar(c.m_InertiaTensor),rotation=ar(c.m_InertiaRotation);
        if(!c.m_ImplicitCom){body.customCom=true;body.com=center;}
        else if(center.some(x=>x!==0))body.savedCenter=center;
        if(!c.m_ImplicitTensor){body.customInertia=true;body.inertia=inertia;body.inertiaRotation=rotation;}
        else{
            if(inertia.some(x=>x!==1))body.savedInertia=inertia;
            if(rotation.some((x,i)=>x!==(i===3?1:0)))body.savedInertiaRotation=rotation;
        }
        return body;
    }
    function collider(id,c,resolve){
        const kind=shapes[id],d2=kind.endsWith('2D');
        const result={kind,d2,enabled:!!c.m_Enabled,trigger:!!c.m_IsTrigger,
            include:layers(c.m_IncludeLayers),exclude:layers(c.m_ExcludeLayers),priority:c.m_LayerOverridePriority||0};
        const mat=materialRef(c,d2,resolve);
        if(mat){
            result[d2?'material2D':'material3D']=mat;
            result.bounce=mat.bounciness;
        }
        if(id===58||id===135||id===136){
            const d=2*c.m_Radius;
            require(Number.isFinite(d)&&d>=0,'Invalid bundled collider radius');
            result.size=[d,d,d2?1:d];
            if(id===136){
                require(c.m_Direction>=0&&c.m_Direction<3&&Number.isFinite(c.m_Height),'Invalid capsule');
                result.capsule=c.m_Direction;
                result.size[c.m_Direction]=c.m_Height;
            }else result.sphere=true;
        }else result.size=id===60||id===68?[0,0,1]:d2?[c.m_Size.x,c.m_Size.y,1]:ar(c.m_Size);
        if(!d2)return Object.assign(result,{center:ar(c.m_Center),provides:!!c.m_ProvidesContacts});
        require(!c.m_CompositeOperation,'Composite geometry needs an exported scene');
        Object.assign(result,{center:[c.m_Offset.x,c.m_Offset.y,0],effector:!!c.m_UsedByEffector,
            density:c.m_Density,send:c.m_ForceSendLayers?.m_Bits??-1,receive:c.m_ForceReceiveLayers?.m_Bits??-1,
            capture:c.m_ContactCaptureLayers?.m_Bits??-1,callbacks:c.m_CallbackLayers?.m_Bits??-1,
            compositeOrder:c.m_CompositeOrder||0,autoTiling:!!c.m_AutoTiling});
        for(const k of ['send','receive','capture','callbacks'])result[k]|=0;
        if(id===70)result.capsule=1-c.m_Direction;
        if(c.m_EdgeRadius)result.edge=c.m_EdgeRadius;
        if(id===60||id===68){
            const paths=id===60?c.m_Points.m_Paths:[c.m_Points];
            let budget=65536;
            require(Array.isArray(paths)&&paths.length<=4096,'Invalid collider paths');
            result.paths=paths.map(path=>{
                require(Array.isArray(path)&&(budget-=path.length)>=0,'Too many collider points');
                const values=[];
                for(const p of path){
                    require(Number.isFinite(p.x)&&Number.isFinite(p.y),'Invalid collider point');
                    values.push(p.x,p.y);
                }
                return values;
            });
            if(id===60)result.useDelaunayMesh=!!c.m_UseDelaunayMesh;
            if(id===68)Object.assign(result,{lines:true,useStart:!!c.m_UseAdjacentStartPoint,useEnd:!!c.m_UseAdjacentEndPoint,
                start:ar(c.m_AdjacentStartPoint),end:ar(c.m_AdjacentEndPoint)});
        }
        return result;
    }
    function prefab(root,record,resolve,binding){
        const pending=[],ids=new Set(),created=[];
        function collect(go,source,parent,level){
            require(level<128&&pending.length<4096&&!ids.has(source),'Invalid prefab graph');
            ids.add(source);
            const comps=go.m_Component.map(p=>record(p.component));
            const tr=comps.find(x=>x.id===4)?.value;
            require(tr,'Expected a Transform');
            const props={name:go.m_Name,prefab:true,active:!!go.m_IsActive,layer:go.m_Layer,
                p:ar(tr.m_LocalPosition),q:ar(tr.m_LocalRotation),s:ar(tr.m_LocalScale),shapes:[]};
            if(go.m_Tag)props.tag=({1:'Respawn',2:'Finish',3:'EditorOnly',5:'MainCamera',6:'Player',7:'GameController'})[go.m_Tag];
            for(const {id,value:c,row} of comps){
                if(id===4)continue;
                if(id===114){
                    const entry=binding.describe(row);
                    (props.scripts||(props.scripts=[])).push(entry);
                    continue;
                }
                if(id===33){
                    props.filter=true;props.runtimeMesh=resolve(c.m_Mesh);continue;
                }
                if(bodyKinds[id]){
                    require(!props.body,'Multiple bodies on '+go.m_Name);
                    props.body=bodyData(c,id===50,resolve);continue;
                }
                if(shapes[id]){
                    props.shapes.push(collider(id,c,resolve));continue;
                }
                if(id===23||id===212){
                    props.order=c.m_SortingOrder||0;
                    props.kind=id===23?'MeshRenderer':'SpriteRenderer';props.visible=!!c.m_Enabled;
                    props.parts=c.m_Materials.map((m,slot)=>{
                        const mat=resolve(m);
                        return {slot,color:mat?ar(mat.color):[1,1,1,1],texture:mat?.texture,lit:!!mat?.lit,
                            transparent:!!mat?.transparent,metallic:mat?.metallic,roughness:mat?.roughness};
                    });
                    if(!props.parts.length)props.parts.push({color:[1,1,1,1]});
                    if(id===212){
                        props.sprite=resolve(c.m_Sprite)?.index??-1;
                        props.parts[0].color=ar(c.m_Color);
                        props.flipX=!!c.m_FlipX;props.flipY=!!c.m_FlipY;
                    }
                    continue;
                }
                require(false,'Unsupported bundled component '+id+' on '+go.m_Name);
            }
            const index=pending.push({props,source,comps,parent})-1;
            for(const p of tr.m_Children){
                const child=record(p);
                require(child.id===4,'Invalid transform reference');
                const object=record(child.value.m_GameObject);
                require(object.id===1,'Invalid child GameObject');
                collect(object.value,object.row,index,level+1);
            }
        }
        collect(root,binding.root,-1,0);
        try{
            const scripts=[];
            for(const {props,source,comps,parent} of pending){
                if(parent!==-1)props.parent=created[parent].id;
                const node=S.makeNode(props);
                created.push(node);
                binding.link(source,node.components.GameObject);
                let shape=0,script=0;
                for(const {id,row} of comps){
                    let value;
                    if(id===114){
                        value=node.scripts[script++];
                        scripts.push({row,value});
                    }else if(shapes[id])value=node.shapes[shape++]?.component;
                    else value=node.components[componentTypes[id]];
                    require(value,'Missing prefab component '+id);
                    binding.link(row,value);
                }
            }
            // Link the entire hierarchy before decoding any field. Child
            // objects can refer back to their parent or to a sibling script.
            for(const {row,value} of scripts)binding.assign(row,value);
            return created[0].components.GameObject;
        }catch(e){if(created.length)S.dispose(created[0]);throw e;}
    }
    const componentTypes={...bodyKinds,4:'Transform',23:'MeshRenderer',33:'MeshFilter',212:'SpriteRenderer'};
    const types={1:'GameObject',21:'Material',28:'Texture2D',43:'Mesh',49:'TextAsset',62:'PhysicsMaterial2D',134:'PhysicsMaterial',213:'Sprite',290:'AssetBundleManifest'};
    function make(id,value,stream,record,resolve,binding){
        switch(id){
            case 1:return prefab(value,record,resolve,binding);
            case 21:return material(value,resolve);
            case 28:return texture(value,stream(value.m_StreamData,value['image data']));
            case 43:return geometry(value,stream(value.m_StreamData,value.m_VertexData.m_DataSize));
            case 49:{
                const bytes=value.m_Script.slice();
                return S.files.asset({name:value.m_Name,size:bytes.length,bytes,
                    get text(){return codec.decode(bytes,'utf-8',true)}},false);
            }
            case 62:return S.physics.material({name:value.m_Name,friction:value.friction,bounciness:value.bounciness,
                frictionCombine:value.m_FrictionCombine??1,bounceCombine:value.m_BounceCombine??4});
            case 134:return S.physics.surfaceMaterial({name:value.m_Name,dynamicFriction:value.m_DynamicFriction,
                staticFriction:value.m_StaticFriction,bounciness:value.m_Bounciness,frictionCombine:value.m_FrictionCombine,
                bounceCombine:value.m_BounceCombine});
            case 213:return sprite(value,resolve);
            case 290:return {$type:'AssetBundleManifest',name:value.m_Name,manifest:value};
        }
        require(false,'Unsupported AssetBundle class '+id);
    }
    function release(item){
        if(item.$dead)return;
        if(item.$node)return S.dispose(item.$node);
        if(S.doc?.types?.$archives?.fields[item.$type]){
            S.invoke(item,'OnDisable');
            S.invoke(item,'OnDestroy');
        }
        if(item.$type==='Sprite'){
            if(S.spriteAssets)S.spriteAssets.dispose(item,true);
            else{
                delete S.doc.meshes[item.mesh];
                delete S.visual.sprites[item.index];
                for(const n of S.nodes)if(!n.dead&&n.sprite===item)S.visual.sprite(n,-1);
            }
            S.adapter.forgetMesh?.(item.mesh);
        }
        if(item.$type==='Texture2D')S.pixels.destroy(item);
        if(item.$type==='Mesh'){item.$clone=true;S.meshes.destroy(item);}
        item.$dead=true;
    }
    const component=id=>id===114||!!(componentTypes[id]||shapes[id]);
    return {types,component,make,release};
}
