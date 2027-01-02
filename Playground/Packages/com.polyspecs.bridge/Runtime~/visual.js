// Small immutable image catalog. Per-renderer material instances and override
// blocks have independent state. Reusing a shared material updates every user.
function polyVisual(M,S){
    const {vec,v2,copy,color,ar,scale,add,sub}=M;
    const ops=S.doc.materialOps&&typeof polyMaterialOps==='function'?polyMaterialOps(M,S.doc,S):null;
    const textures=Object.create(null),shared=Object.create(null);
    const sprites=(S.doc.sprites||[]).map((raw,index)=>Object.assign({index,$type:'Sprite'},raw));
    const users=Object.create(null);
    const litSprite={lit2D:true},plainSprite={};
    // Authored sprites have fixed, non-negative indices and -1 is null.
    // Runtime handles are never reused. Removing a negative property leaves
    // the array and all exported indices intact, even after many reloads.
    let nextSprite=-1;
    function addSprite(asset){
        asset.index=--nextSprite;
        sprites[asset.index]=asset;
        return asset;
    }
    const ids=Object.assign(Object.create(null),S.doc.shaderProperties||{});
    const names=Object.create(null);
    for(const key in ids)names[ids[key]]=key;
    let nextId=-2000000000;
    function texture(id){
        if(!id)return null;
        if(id.startsWith(':rt:'))return S.targets?.pool[id]||null;
        if(id.startsWith(':volume:'))return S.compute.images.asset(id);
        if(id.startsWith(':camera:'))return S.ar?.camera?.lookup(id)||null;
        if(S.video&&S.video.textures.has(id))return S.video.textures.get(id);
        if(id.startsWith(':pixels:'))return S.pixels?.pool[id]||null;
        if(!textures[id])textures[id]=Object.assign({$type:S.doc.textureInfo?.[id]?.target?'RenderTexture':'Texture2D',id,name:id},S.doc.textureInfo&&S.doc.textureInfo[id]);
        return textures[id];
    }
    const skinType='U2D.Animation.SpriteSkin';
    function bindSprite(n){
        const rig=n.spriteRig,image=n.sprite;
        n.skin=null;
        if(!image||!image.joints||!rig||!n.components[skinType].$enabled)return;
        let ids=rig.bones;
        if(rig.auto&&image.index!==rig.initial&&image.boneNames&&rig.names&&
            (image.boneNames.length!==rig.names.length||image.boneNames.some((name,i)=>name!==rig.names[i]))){
            // A replacement can use more joints than its initial sprite.
            // Keep the explicit references, then resolve additional unique
            // names strictly inside this instance's own root bone.
            let underRoot;
            ids=image.boneNames.map(key=>{
                const i=rig.names.indexOf(key);
                if(i>=0)return i===rig.names.lastIndexOf(key)?rig.bones[i]:0;
                if(!key||!S.map[rig.root])return 0;
                if(!underRoot){
                    underRoot=new Map();
                    const pending=[S.map[rig.root]];
                    while(pending.length){
                        const node=pending.pop();
                        if(node.dead)continue;
                        underRoot.set(node.name,underRoot.has(node.name)?0:node.id);
                        for(const child of S.childNodes(node))pending.push(child);
                    }
                }
                return underRoot.get(key)||0;
            });
        }
        if(ids.length!==image.joints||ids.includes(0)){
            if(!rig.warned&&S.adapter.log)S.adapter.log('SpriteSkin could not rebind '+n.name+' to '+image.name);
            rig.warned=true;
            return;
        }
        n.skin={root:rig.root,bones:image.originJoint?ids.concat(n.id):ids};
    }
    function sprite(n,id,enabled){
        const driver=n.components&&n.components[skinType];
        if(driver&&enabled!==undefined)driver.$enabled=!!enabled;
        const image=sprites[id]||null;
        const changed=n.sprite!==image;
        n.sprite=image;
        if(S.spriteBlend&&n.kind==='SpriteRenderer')S.spriteBlend.bind(n);
        if(n.spriteRig)bindSprite(n);
        if(!image){
            n.bounds={center:[0,0,0],size:[0,0,0]};
            if(changed)S.spriteAssets?.change(n);
            return;
        }
        const part=n.parts[0];
        part.mesh=image.mesh;part.texture=image.texture;part.transparent=true;
        n.bounds={center:image.center,size:image.size};
        if(S.slices&&n.slice)S.slices.build(n);
        if(changed)S.spriteAssets?.change(n);
    }
    function box(c,size){
        const extents=scale(size,.5);
        return {center:c,size,extents,min:sub(c,extents),max:add(c,extents)};
    }
    function rect(r){return {x:r[0],y:r[1],width:r[2],height:r[3]}}
    function rectangle(name,x,a){
        switch(name){
            case 'get_xMin':return x.x;
            case 'get_yMin':return x.y;
            case 'get_xMax':return x.x+x.width;
            case 'get_yMax':return x.y+x.height;
            case 'get_center':return v2(x.x+x.width*.5,x.y+x.height*.5);
            case 'get_size':return v2(x.width,x.height);
            case 'Contains':return +(a.x>=x.x&&a.y>=x.y&&a.x<x.x+x.width&&a.y<x.y+x.height);
            default:return x[name.slice(4)];
        }
    }
    function asset(x,clone=false){
        if(!x)return null;
        const id=x.materialId;
        if(!clone&&id!==undefined&&shared[id])return shared[id];
        if(id!==undefined&&S.doc.paints?.[id])x=S.doc.paints[id];
        const m={$type:'Material',name:x.name||'Material',lit:!!x.lit,transparent:!!x.transparent,blend:x.blend,overlay:!!x.overlay,
            legacyLine:x.legacyLine,highlight:x.highlight,falloff:x.falloff,hdr:x.hdr,linear:x.linear,pbr:!!x.pbr,basicForward:!!x.basicForward,noEnvironment:x.noEnvironment,noHighlights:x.noHighlights,depthOnly:x.depthOnly,texture:x.texture,metallic:x.metallic||0,roughness:x.roughness===undefined?.7:x.roughness,
            uv:x.uv?x.uv.slice():[1,1,0,0],color:Array.isArray(x.color)?color(...x.color):copy(x.color),
            instanced:!!x.instanced,users:new Set(),values:Object.assign(Object.create(null),x.values||{})};
        if(x.$skyKey!==undefined||id!==undefined)m.$skyKey=x.$skyKey??id;
        if(x.distanceField||S.doc.materialDefaults?.[id]?.distanceField)m.distanceField=true;
        if(x.meshShader){
            m.meshShader=x.meshShader;m.preserve=x.preserve;m.cull=x.cull;m.zwrite=x.zwrite;m.ztest=x.ztest;
            m.keywords=new Set(x.keywords||[]);
        }
        if(x.copyPass||x.$copyMaterial)m.$copyMaterial=true;
        if(S.customTextures)S.customTextures.material(m,x,id);
        if(ops)ops.init(m,x,id);
        else if(S.doc.spriteShaders)m.panelName=x.panelName||x.shader;
        if(S.features)S.features.initColor(m,x,id);
        for(const key in m.values){
            const a=m.values[key];
            // Material(source) copies serialized properties only. The separate
            // CopyPropertiesFromMaterial path includes runtime-only uniforms.
            if(clone&&x.$type==='Material'){
                if(key.startsWith('$array:')||key.startsWith('$matrix:')||
                    key.startsWith('$i@')&&x.shader?.schema&&x.shader.schema[key.slice(3)]!=='i'||
                    key.startsWith('@')&&x.shader?.schema&&!x.shader.schema[key.slice(1)])
                    delete m.values[key];
                else m.values[key]=copy(a);
            }else if(Array.isArray(a))m.values[key]=x.vectors?.includes(key)?M.q(a[0],a[1],a[2]??0,a[3]??0):color(...a);
        }
        if(!clone&&id!==undefined){shared[id]=m;m.id=id}
        if(S.doc.materialDefaults?.[id]?.checksum!==undefined){
            m.capturedHash=S.doc.materialDefaults[id].checksum;
            m.baseHash=checksum(m);
        }else if(x.baseHash!==undefined){m.baseHash=x.baseHash;m.capturedHash=x.capturedHash}
        return m;
    }
    function init(n,raw){
        n.bounds=raw.bounds;
        n.renderingLayerMask=raw.renderingLayerMask??1;
        if(raw.spriteRig){
            n.spriteRig=Object.assign({},raw.spriteRig);
            S.attach(n,skinType).$enabled=raw.spriteRig.enabled!==false;
        }
        if(raw.slice)n.slice=raw.slice.slice();
        if(raw.spriteWeights)n.spriteWeights=raw.spriteWeights.slice();
        if((raw.kind==='SpriteRenderer'||raw.kind==='SpriteMask')&&raw.sprite!==undefined)sprite(n,raw.sprite);
        if(raw.paint!==undefined){
            const source=S.doc.paints[raw.paint];
            // Renderer material properties are independent from the Sprite,
            // Tilemap or ParticleSystem color supplied by its vertex stream.
            n.paint={source};n.paintParts=[n.paint];
            if(S.doc.spriteShaders)n.paint.layout=raw.kind==='SpriteRenderer'||raw.ui?'sprite':'batch';
            set(n.paint,asset(source),false);
        }
        if(!n.parts)return;
        if(n.paintParts&&raw.particles?.trails&&n.parts[1])n.paintParts.push(n.parts[1]);
        for(let i=0;i<n.parts.length;i++){
            const p=n.parts[i],id=p.materialId;
            if(raw.line&&raw.paint===undefined&&S.doc.spriteShaders)p.layout='batch';
            if(p.slot!==undefined){
                if(!n.slots)n.slots=n.parts.slice(0,i);
                if(!n.slots[p.slot])n.slots[p.slot]=p;
            }else if(n.slots)n.slots[i]=p;
            if(id===undefined)continue;
            p.source=raw.parts[i];
            if(!users[id])users[id]=new Set();
            users[id].add(p);
            if(shared[id])set(p,shared[id],false);
            else if(p.layout&&S.doc.paints?.[id]||S.doc.paints?.[id]?.meshShader)set(p,asset(p.source),false);
        }
        if(raw.materialCount!==undefined)n.materialCount=raw.materialCount;
        if(raw.nullMaterials?.length){
            n.emptySlots=new Set(raw.nullMaterials);
            for(let i=0;i<n.parts.length;i++){
                const p=n.parts[i];
                p.materialMissing=n.emptySlots.has(Math.min(p.slot??i,n.materialCount-1));
            }
        }
        if(raw.block||raw.indexed){
            const unpack=values=>{
                const out=Object.create(null);
                for(const key in values)out[key]=Array.isArray(values[key])?(key==='@_FadeCenter'||key==='@_FadeScale'?M.q(...values[key]):color(...values[key])):copy(values[key]);
                return out;
            };
            if(raw.block)updateBlock(n,undefined,unpack(raw.block));
            if(raw.indexed)for(const slot in raw.indexed)updateBlock(n,+slot,unpack(raw.indexed[slot]));
        }
    }
    function cloneParts(from,to){
        if(from.paint?.material){
            if(!to.paint&&(to.ui||to.kind==='SpriteRenderer')){
                to.paint={layout:'sprite'};to.paintParts=[to.paint];
            }
            if(to.paint)set(to.paint,from.paint.material,false);
        }
        if(from.ui&&to.ui){
            if(from.ui.materials)to.ui.materials=from.ui.materials.slice();
            if(from.ui.popMaterials)to.ui.popMaterials=from.ui.popMaterials.slice();
            if('graphicMaterial' in from.ui)to.ui.graphicMaterial=from.ui.graphicMaterial;
        }
        if(!to.parts)return;
        for(let i=0;i<from.parts.length;i++){
            const src=from.parts[i],dst=to.parts[i];
            if(dst&&src.material)set(dst,src.material,false);
        }
    }
    const bound=S.shaderKeys?new Set():null;
    function unbind(p){
        const m=p?.material;
        if(m&&m.users.delete(p)&&!m.users.size)bound?.delete(m);
    }
    function globalKeyword(key,enabled){
        if(enabled)S.shaderKeys?.define(key);
        if(keywords.has(key)===enabled)return;
        if(enabled)keywords.add(key);else keywords.delete(key);
        if(bound)for(const m of bound)if(S.shaderKeys.overrides(m,key)){
            if(m.lit)ops.features(m);
            refresh(m);
        }
    }
    function release(n){
        unbind(n.paint);
        if(n.parts)for(const p of n.parts){
            unbind(p);
            if(p.materialId!==undefined&&users[p.materialId])users[p.materialId].delete(p);
        }
    }
    // Unity accepts Color and Vector4 through one four-float property.
    // Normalize only the main render channel. Raw uniforms and property
    // blocks must retain the write type for linear-space shader reads.
    const tintValue=value=>value?.x!==undefined?color(value.x,value.y,value.z,value.w):value;
    function apply(p){
        const m=p.material,o=p.overrides||{};
        const info=m.shader?.slots;
        p.color=tintValue(channel(m,o,info?.color,'color'));
        if(S.doc.shaderInfo&&ops)p.passDisabled=ops.disabled(m);
        p.metallic=channel(m,o,'_Metallic','metallic');
        p.roughness=channel(m,o,ops?.smoothness(m),'roughness');
        p.texture=p.layerImage!=null&&!("texture" in o)&&!hasNames(o,'texture')?
            p.layerImage:channel(m,o,info?.image,'texture');
        if(p.highlight||m.highlight||p.depthOnly||m.depthOnly){
            p.highlight=m.highlight;p.depthOnly=m.depthOnly;
            p.falloff=m.falloff;p.hdr=m.hdr;p.linear=m.linear;
        }
        if(m.lit){
            p.mapVersion=(p.mapVersion||0)+1;
            p.noEnvironment=m.noEnvironment;p.noHighlights=m.noHighlights;
        }
        if(p.layout){
            // Immutable renderer records can be shared by prefab instances.
            // Keep the selected program and its pass requirements per slot.
            const name=m.shader?.name??m.panelName;
            p.view=S.doc.spriteShaders?.[name]?.[p.layout]??
                (name?.includes('Sprite-Lit')||name?.includes('Sprite-Light')?litSprite:plainSprite);
        }
        p.meshShader=m.meshShader;p.preserve=m.preserve;
        p.distanceField=m.distanceField;
        p.legacyLine=m.legacyLine;p.customQueue=m.customQueue;p.channels=m.channels;
        const primary=p.meshShader?S.doc.panelShaders[p.meshShader].mainTexture:info?.image;
        const slot=primary&&'@'+primary+'_ST';
        const st=slot?o[slot]??m.values[slot]:
            o['@_BaseMap_ST']??o['@_MainTex_ST']??m.values?.['@_BaseMap_ST']??m.values?.['@_MainTex_ST'];
        if(st&&(st.x!==undefined||st.r!==undefined)){
            const uv=ar(st);
            if(!p.uv||uv.some((value,i)=>p.uv[i]!==value))p.uv=uv;
        }else p.uv=m.uv;
        // Graphs consume raw mesh UVs and apply each property's own ST
        // exactly once at the corresponding texture sample.
        if(p.meshShader){p.graphUV=p.uv;p.uv=null}
        p.lit=m.lit;p.pbr=!m.basicForward&&(m.pbr||!!(m.lit&&(o['@_BumpMap']||o['@_MetallicGlossMap']||o['@_OcclusionMap']||o['@_AlphaClip']||o['@_EmissionMap'])));p.transparent=m.transparent;p.blend=m.blend;p.overlay=m.overlay;
    }
    // Snapshot pass inputs without retaining a listener on a live material.
    // Textures and meshes stay shared. Scalar overrides belong to this draw.
    function captured(part,replacement){
        if(!part)return part;
        const p={...part};
        if(p.overrides)p.overrides={...p.overrides};
        if(replacement||p.material){
            const src=p.material||get(part,false),shader=src.shader;
            const m=p.material={...src,values:{...src.values},users:new Set()};
            if(replacement){
                const {value,tag}=replacement;
                if(!ops||!value||value.$dead)throw S.exception('Missing replacement shader');
                if(tag){
                    const category=src.tags?.[tag]||S.doc.shaderInfo?.[shader?.name]?.tags?.[tag];
                    const info=S.doc.shaderInfo?.[value.name];
                    if(!category||!(info?.subshaders||[info?.tags]).some(tags=>tags?.[tag]===category)){
                        p.materialMissing=true;
                        return p;
                    }
                }
                ops.edit(m,'set_shader',value);
                apply(p);
            }
        }
        if(p.color)p.color=copy(p.color);
        if(p.uv)p.uv=p.uv.slice();
        if(p.graphUV)p.graphUV=p.graphUV.slice();
        return p;
    }
    function set(p,m,instance){
        if(!m)throw Error('Material assignment requires an exported material');
        unbind(p);
        if(bound&&!m.users.size){
            bound.add(m);
            if(m.lit&&ops)ops.features(m);
        }
        p.instance=!!instance;p.material=m;m.users.add(p);
        apply(p);
        return m;
    }
    function get(p,instance){
        if(!p)throw Error('Renderer has no material');
        let m=p.material||set(p,asset(p.source||p),false);
        if(instance&&!p.instance)m=set(p,asset(m,true),true);
        return m;
    }
    // Link a material to any matching newly instantiated and existing parts.
    function refresh(m){
        m.color=tintValue(m.color);
        if(m.id!==undefined&&users[m.id])for(const p of users[m.id]){
            if(!p.material)set(p,m,false);
        }
        for(const p of m.users)apply(p);
    }
    function hasNames(o,key){
        if(key==='roughness')return '@_Glossiness' in o||'@_GlossMapScale' in o||'@_Smoothness' in o;
        if(key==='color')return '@_Color' in o||'@_BaseColor' in o||'@_MainColor' in o;
        if(key==='texture')return '@_BaseMap' in o||'@_MainTex' in o||'@_CombinedFingerIndexHighlightMask' in o;
        if(key==='metallic')return '@_Metallic' in o;
        return false;
    }
    function channel(m,o,name,key){
        if(name&&hasNames(o,key)){
            const typed=key==='color'?'$v@':key==='texture'?'$t@':'$f@';
            const value=(typed+name) in o?o[typed+name]:o['@'+name];
            if(value===undefined)return m[key];
            if((key==='roughness'||key==='metallic')&&typeof value!=='number'||key==='color'&&(typeof value!=='object'||!value))return m[key];
            return key==='roughness'?1-value:value;
        }
        return o[key]===undefined?m[key]:o[key];
    }
    function uniform(key,m){
        if(typeof key==='number')key=names[key]||String(key);
        const info=m?.shader?.slots;
        if(info){
            if(key===info.color)return 'color';
            if(key===info.image)return 'texture';
            if(key==='_Metallic')return 'metallic';
            return '@'+key;
        }
        switch(key){
            case '_Color':case '_BaseColor':case '_MainColor':return 'color';
            case '_BaseMap':case '_MainTex':case '_CombinedFingerIndexHighlightMask':return 'texture';
            case '_Metallic':return 'metallic';
            case '_Smoothness':case '_Glossiness':case '_GlossMapScale':return 'roughness';
            default:return '@'+key;
        }
    }
    // The renderer-wide block and indexed blocks are independent.
    // A per-material block takes precedence, even when it is empty.
    function updateBlock(n,index,values){
        const data=values&&Object.assign(Object.create(null),values);
        if(index===undefined)n.block=data;
        const parts=n.paintParts||n.parts;
        for(let i=0;i<parts.length;i++){
            const p=parts[i];
            if(index!==undefined){
                if((p.slot??i)!==index)continue;
                p.localBlock=data;
            }
            get(p,false);
            p.overrides=p.localBlock||n.block;
            apply(p);
        }
    }
    // Unity writes a component of the renderer-wide MaterialPropertyBlock.
    // Unkeyed channels come from that block (zero if absent), never from
    // a shared Material or an indexed override. Preserve unrelated entries.
    function animation(n,kind,name,part,value){
        const block={values:n.block||Object.create(null)};
        const type=kind==='c'?'Color':kind==='v'?'Vector':'Float';
        const current=call('MaterialPropertyBlock','Get'+type,block,[name]);
        const old=part?current[part]:current;
        if(value===undefined)return old;
        if(value===old&&n.block&&call('MaterialPropertyBlock','Has'+type,block,[name]))return;
        if(part)current[part]=value;
        call('MaterialPropertyBlock','Set'+type,block,[name,part?current:value]);
        n.block=block.values;
        for(const p of n.paintParts||n.parts||[]){
            if(p.localBlock)continue;
            get(p,false);
            p.overrides=n.block;
            apply(p);
        }
    }
    function readSlot(n,index,clone){
        if(index>=n.materialCount||n.emptySlots?.has(index))return null;
        const p=(n.paintParts||n.slots||n.parts)?.[index];
        if(!p)return null;
        const m=get(p,clone);
        if(clone&&(n.slots||n.materialCount<n.parts?.length)&&!n.paintParts){
            const last=(n.materialCount??Infinity)-1;
            for(let i=0;i<n.parts.length;i++){
                const other=n.parts[i];
                if(other!==p&&Math.min(other.slot??i,last)===index&&other.material!==m)set(other,m,true);
            }
        }
        return m;
    }
    function dropPart(p){
        unbind(p);
        if(p.materialId!==undefined)users[p.materialId]?.delete(p);
    }
    // A logical material may span several 16-bit mesh chunks. Reuse the
    // final submesh for additional passes, keeping its actual buffers shared.
    function resizeSlots(n,count){
        if(n.drawMesh)n.drawMesh.draws=null;
        if(n.paintParts){
            const base=n.paintBase??(n.paintBase=n.paintParts.length);
            while(n.paintParts.length>Math.max(base,count))dropPart(n.paintParts.pop());
            while(n.paintParts.length<count)n.paintParts.push({});
            return;
        }
        const parts=n.parts||(n.parts=[]);
        if(!parts.length&&count)parts.push({color:color(),roughness:.7,metallic:0});
        if(!parts.length)return;
        const lastBase=parts.findIndex(p=>p.pass>0);
        const base=lastBase<0?parts.length:lastBase;
        const index=base-1;
        const sub=parts[index].slot??index;
        const extra=Math.max(0,count-sub-1);
        let start=index;
        while(start>0&&parts[start-1].slot===sub)start--;
        const span=base-start;
        if(span*extra>1000000)throw S.exception('Too many material draws');
        while(parts.length>base+span*extra)dropPart(parts.pop());
        while(parts.length<base+span*extra){
            const i=parts.length-base,src=parts[start+i%span];
            const pass=1+Math.floor(i/span);
            const p={...src,slot:sub+pass,pass,material:null,materialId:undefined,
                instance:false,localBlock:null,overrides:n.block};
            parts.push(p);
        }
        if(n.slots||extra){
            n.slots=[];
            for(let i=0;i<parts.length;i++)n.slots[parts[i].slot??i]??=parts[i];
        }
    }
    function assignMaterials(n,list,single){
        const old=n.materialCount??(n.paintParts||n.slots||n.parts||[]).length;
        const count=single?Math.max(1,old):list.length;
        if(!single||!old)resizeSlots(n,count);
        n.materialCount=count;
        if(!single)n.emptySlots?.clear();
        for(let i=0;i<list.length;i++){
            if(!list[i])(n.emptySlots??=new Set()).add(i);
            else n.emptySlots?.delete(i);
        }
        const parts=n.paintParts||n.parts||[];
        for(let i=0;i<parts.length;i++){
            const p=parts[i],slot=Math.min(p.slot??i,count-1);
            if(single&&slot>0)continue;
            const m=list[slot];
            p.materialMissing=!m;
            if(m)set(p,m,false);
            else{unbind(p);p.material=null}
        }
    }
    function writeSlot(n,index,key,value){
        const p=(n.paintParts||n.slots||n.parts)?.[index];
        if(!p)return;
        if(!p.localBlock)updateBlock(n,index,p.overrides===n.block?{}:p.overrides||{});
        property(p,key,value);
        if(n.slots)for(const other of n.parts)if(other.slot===index&&other!==p)apply(other);
    }
    // Uniforms have scene lifetime. Names and PropertyToID tokens select
    // the same slot. Arrays are copied and cannot grow after the first write.
    const globals=new Map(),references=new Map(),keywords=new Set();
    function arrayResult(old,out){
        if(out===undefined)return old?old.map(copy):null;
        if(!Array.isArray(out))throw S.exception('Pass a list for the results');
        out.length=0;
        if(old)for(const value of old)out.push(copy(value));
    }
    // Scalar and array accessors share one typed property. A later write
    // replaces only the supplied prefix. Never mutate the prior array, as
    // an already submitted draw can still hold the previous property block.
    function uniformArray(old,source,single){
        if(!source?.length)throw S.exception('A shader array cannot be empty');
        const values=old?old.slice():Array(single?1:source.length);
        for(let i=0;i<Math.min(values.length,source.length);i++)values[i]=copy(source[i]);
        return values;
    }
    function uniformSlot(kind,id){
        return '$array:'+(kind==='m'?'m':kind==='f'?'f':'')+'@'+id;
    }
    function setFirst(values,kind,id,value){
        const key=uniformSlot(kind,id),array=values[key];
        if(array)values[key]=uniformArray(array,[value],true);
    }
    function propertyArray(type,name,x,a,b){
        const scalar=name.slice(3,-5),kind=scalar==='Matrix'?'m':scalar==='Float'?'f':'v';
        const id=propertyName(a),key=uniformSlot(kind,id);
        const prior=x.values[key];
        const single=!prior&&call(type,'Has'+scalar,x,[a]);
        if(name.startsWith('Get')){
            let values=prior||(single?[call(type,'Get'+scalar,x,[a])]:null);
            if(kind==='v'&&values){
                const rgba=scalar==='Color';
                values=values.map(v=>rgba?color(...ar(v)):M.q(...ar(v)));
            }
            return arrayResult(values,b);
        }
        const values=uniformArray(prior,b,single);
        // Keep the first element in the exact slot used by rendering,
        // including aliases, integer vs float and linear color handling.
        call(type,'Set'+scalar,x,[a,values[0]],true);
        x.values[key]=values;
    }
    function shaderValue(name,a,b){
        const kind=name.slice(9),array=kind.endsWith('Array');
        const storage=array?kind.slice(0,-5):kind==='Color'?'Vector':kind==='Int'?'Float':kind;
        const id=propertyName(a),key=storage+':'+id,slot=storage+'Array:'+id;
        const old=globals.get(key),list=globals.get(slot);
        if(name.startsWith('Set')){
            if(array){
                const values=uniformArray(list,b,old!==undefined);
                globals.set(slot,values);
                globals.set(key,values[0]);
            }else{
                const value=kind==='Color'?M.q(...ar(b)):kind==='Texture'?b:copy(b);
                if(list)globals.set(slot,uniformArray(list,[value],true));
                globals.set(key,value);
            }
            return;
        }
        if(array)return arrayResult(list||(old!==undefined?[old]:null),b);
        if(kind==='Texture')return old&&!old.$dead?old:null;
        if(kind==='Color')return old?color(...ar(old)):color(0,0,0,0);
        if(kind==='Vector')return old?copy(old):M.q(0,0,0,0);
        if(kind==='Matrix')return old?copy(old):S.values.call('Matrix4x4','get_identity',null,[]);
        if(kind==='Integer'||kind==='Int')return old|0;
        return old||0;
    }
    function referenceShader(name,fromFind=false){
        const retained=typeof name==="string"&&Object.prototype.hasOwnProperty.call(S.doc.materialSchemas||{},name);
        if(references.has(name)){
            const value=references.get(name);
            return fromFind&&!retained&&value.supported===false?null:value;
        }
        const lit=name==='Standard'||name==='Universal Render Pipeline/Lit'||name==='Universal Render Pipeline/Simple Lit'||
            S.doc.forwardShaders?.[name]===true;
        const transparent=['Unlit/Transparent','Unlit/Transparent Cutout','UI/Default','Sprites/Default','Hidden/Internal-Colored'].includes(name);
        const supported=!!S.doc.spriteShaders?.[name]||!!S.doc.spatialShaders?.[name]||!!S.doc.compositors?.[name]||!!S.doc.blitKernels?.[name]?.passes||lit||transparent||
            ['Unlit/Texture','Unlit/Color','Universal Render Pipeline/Unlit'].includes(name);
        if(!supported&&fromFind&&!retained)return null;
        const result=ops?ops.shader(name,lit,transparent):{$type:'Shader',name,lit,transparent,color:color(1,1,1,1)};
        result.supported=supported;
        references.set(name,result);
        return result;
    }
    function propertyId(a){
        if(ids[a]===undefined){ids[a]=nextId++;names[ids[a]]=a}
        return ids[a];
    }
    // Preserve Unity's original CRC. For changes on the Lens provide a
    // stable CRC-32 over the exposed material state, independent of the
    // order setters ran. Never include cache, users or instance identity.
    let crcTable;
    function checksum(m){
        // Two little-endian octets per UTF-16 code unit, including surrogates.
        // Build once, only for projects that need material checksums.
        if(!crcTable){
            crcTable=new Int32Array(256);
            for(let i=0;i<256;i++){
                let bits=i;
                for(let j=0;j<8;j++)bits=(bits>>>1)^(bits&1?0xedb88320:0);
                crcTable[i]=bits;
            }
        }
        const values=Object.keys(m.values).sort().map(k=>[k,m.values[k]]);
        const inputs=[m.shader?.name,m.queue,m.color,m.texture,m.metallic,m.roughness,m.uv,m.instanced,m.gi,
            m.doubleSided,Array.from(m.keywords||[]).sort(),Array.from(m.disabled||[]).sort(),
            Object.keys(m.tags||{}).sort().map(k=>[k,m.tags[k]]),values];
        let crc=-1;
        const text=JSON.stringify(inputs);
        for(let i=0;i<text.length;i++){
            const code=text.charCodeAt(i);
            crc=(crc>>>8)^crcTable[(crc^code)&255];
            crc=(crc>>>8)^crcTable[(crc^(code>>>8))&255];
        }
        return ~crc;
    }
    function call(type,name,x,args,arrayWrite=false){
        const [a,b]=args;
        if(type==='Material'&&name==='ComputeCRC'){
            const hash=checksum(x);
            return hash===x.baseHash?x.capturedHash:hash;
        }
        if(S.doc.shaderInfo&&ops&&(type==='Shader'||type==='Material')&&x){
            const r=ops.query(type,name,x,args,propertyId);
            if(r!==undefined){if(name==='SetShaderPassEnabled')refresh(x);return r}
        }
        if(type==='Shader'){
            if(name==='Find')return referenceShader(a,true);
            if(name==='PropertyIDToName')return names[a]??null;
            if(name==='TryConvertPropertyIDToName'){
                S.write(b,names[a]??null);return +(names[a]!==undefined);
            }
            if(name==='get_isSupported')return +(x.supported!==false);
            if(name==='EnableKeyword')return globalKeyword(a,true);
            if(name==='DisableKeyword')return globalKeyword(a,false);
            if(name==='IsKeywordEnabled')return +keywords.has(a);
            if(name.startsWith('SetGlobal')||name.startsWith('GetGlobal'))return shaderValue(name,a,b);
            return propertyId(a);
        }
        if(type==='Rect')return rectangle(name,x,a);
        if(type==='Texture'){
            if(name==='get_texelSize')return v2(1/(x.sourceWidth??x.width),1/(x.sourceHeight??x.height));
            if(name==='get_width')return x.sourceWidth??x.width;
            if(name==='get_height')return x.sourceHeight??x.height;
            if(name==='get_isReadable')return x.$volume?+x.readable:+!!(x.data||x.readable);
            if(name==='get_updateCount')return x.updateCount||0;
            if(name==='IncrementUpdateCount'){x.updateCount=((x.updateCount||0)+1)>>>0;return}
            if(name==='get_mipmapCount')return x.mipmapCount??1;
            if(name==='get_graphicsFormat')return x.graphicsFormat??0;
            if(name==='get_isDataSRGB')return +(x.sRGB!==false);
            if(name==='get_dimension')return x.dimension??2;
            if(name==='set_width'||name==='set_height'||name==='set_dimension'){
                if(!x.target)throw S.exception('Change dimensions only on a released RenderTexture');
                return S.targets.call('RenderTexture',name,x,args);
            }
            const property=name.slice(4),key=property==='filterMode'?'filter':property.replace('wrapMode','wrap');
            if(name.startsWith('get_')){
                if(key==='wrap')return x.wrapU??x.wrap??0;
                return x[key]??(key.startsWith('wrap')?x.wrap??0:key==='anisoLevel'?1:0);
            }
            if(key==='wrap'){delete x.wrapU;delete x.wrapV;delete x.wrapW}
            if(x[key]!==a)x.revision=(x.revision||0)+1;
            x[key]=a;return;
        }
        if(type==='Sprite'){
            switch(name){
                case 'get_texture':return x.texture?(texture(x.texture)?.$dead?null:texture(x.texture)):null;
                case 'get_bounds':return box(vec(x.center),vec(x.size));
                case 'get_pixelsPerUnit':return x.ppu;
                case 'get_rect':return rect(x.rect);
                case 'get_pivot':return vec(x.pivot);
                case 'get_border':return M.q(...(x.border||[0,0,0,0]));
                default:return S.spriteAssets.call(name,x,args);
            }
        }
        if(type==='SpriteRenderer'){
            if(name==='get_sprite')return x.$node.sprite||null;
            return sprite(x.$node,a?a.index:-1);
        }
        if(type==='Renderer'){
            const n=x.$node,parts=n.paintParts||n.parts||[],slots=n.paintParts||n.slots||parts;
            if(name==='HasPropertyBlock')return +(!!n.block||parts.some(p=>p.localBlock||p.overrides));
            if(name==='GetPropertyBlock'){
                const values=b===undefined?n.block:slots[b]?.localBlock;
                a.values=Object.assign(Object.create(null),values||{});return;
            }
            if(name==='SetPropertyBlock'){
                if(parts.length)updateBlock(n,b,a?.values);
                return;
            }
            const clone=!/shared/i.test(name),many=name.endsWith('s');
            const getter=name.startsWith('get_')||name.startsWith('Get');
            const list=name.startsWith('Get')||name.startsWith('Set');
            if(list&&a==null)throw S.exception('Missing material list','System.ArgumentNullException');
            if(getter){
                if(clone&&n.prefab)throw S.exception('Use shared materials on prefab assets','System.InvalidOperationException');
                if(!many)return readSlot(n,0,clone);
                const count=n.materialCount??slots.length;
                const out=list?a:new Array(count);
                if(list){
                    out.$capacity=Math.max(out.$capacity??out.length,count);
                    out.$version=(out.$version||0)+1;out.length=count;
                }
                for(let i=0;i<count;i++)out[i]=readSlot(n,i,clone);
                if(!list)return out;
                return;
            }
            return assignMaterials(n,many?a||[]:[a],!many);
        }
        const block=type==='MaterialPropertyBlock';
        if(name==='.ctor')return block?{$type:type,values:Object.create(null)}:asset(a,true);
        if(block&&(name==='CopySHCoefficientArraysFrom'||name==='CopyProbeOcclusionArrayFrom'))
            return S.harmonics.copyProbeArrays(x,name==='CopySHCoefficientArraysFrom',args);
        if(!block){
            if(name==='get_enableInstancing')return +!!x.instanced;
            if(name==='set_enableInstancing'){x.instanced=!!a;return}

        }
        if(x.$grade||x.$screenPasses)S.features.colorEdit(x,name,a);
        if(ops&&!block){
            if(name==='get_shader')return x.shader;
            if(name==='get_renderQueue')return x.queue;
            if(name==='get_rawRenderQueue')return x.rawQueue??-1;
            if(name==='IsKeywordEnabled'){
                const keys=S.doc.shaderInfo?.[x.shader.name]?.keywords;
                return +(x.keywords.has(a)&&(!keys||keys.some(row=>row[0]===a)));
            }
            if(name==='get_shaderKeywords')return Array.from(x.keywords);
            if(ops.edit(x,name,a,b,args[2],uniform)){
                if(name==='set_shader'&&S.doc.attachmentPasses)S.features?.initParameters(x,{});
                return refresh(x);
            }
        }
        if(name==='Clear'){x.values=Object.create(null);return}
        if(name==='get_isEmpty')return +!Object.keys(x.values).length;
        if(name.endsWith('TextureScale')||name.endsWith('TextureOffset')){
            const index=name.endsWith('Scale')?0:2;
            const image=x.meshShader?S.doc.panelShaders[x.meshShader].mainTexture:x.shader?.slots?.image;
            const map=name[0]==='G'||name[0]==='S'?propertyName(a):image||'_MainTex',key='@'+map+'_ST';
            const main=image?image===map:map==='_MainTex'||map==='_BaseMap';
            const uv=x.values?.[key]?ar(x.values[key]):main?x.uv.slice():[1,1,0,0];
            if(name.startsWith('get')||name.startsWith('Get'))return v2(uv[index],uv[index+1]);
            const value=b||a;uv[index]=value.x;uv[index+1]=value.y;
            if(main)x.uv=uv;
            if(!main||x.values[key]||x.meshShader)x.values[key]=M.q(...uv);
            return refresh(x);
        }
        if(name.endsWith('Array'))return propertyArray(type,name,x,a,b);
        if(name.endsWith('Matrix')){
            const key='$matrix:@'+propertyName(a);
            if(name==='HasMatrix')return +(key in x.values);
            if(name==='SetMatrix'){
                x.values[key]=copy(b);
                if(!arrayWrite)setFirst(x.values,'m',propertyName(a),b);
                if(!block)ops?.remember(x,propertyName(a),'m',key);
                return;
            }
            return copy(x.values[key])||S.values.call('Matrix4x4','get_identity',null,[]);
        }
        const graph=x.meshShader&&S.doc.panelShaders[x.meshShader];
        const property=graph?.mainColor?
            '@'+(name.endsWith('_color')?graph.mainColor:name.endsWith('_mainTexture')?graph.mainTexture:propertyName(a)):
            name.endsWith('_color')?'color':name.endsWith('_mainTexture')?'texture':uniform(a,x);
        // Preserve both spellings while a block is unbound. A renderer may
        // share it between a built-in shader and a graph with independent
        // _BaseMap and _MainTex properties.
        const exact=block&&!property.startsWith('@')?'@'+propertyName(a):null;
        let record=block||property.startsWith('@')?x.values:x,key=property;
        // Unity stores true integers separately from the legacy SetInt
        // (a float slot). A block can carry several types at the same ID.
        const desired=name.endsWith('Integer')?'i':name.endsWith('Texture')?'t':
            name.endsWith('Vector')||name.endsWith('Color')||name.endsWith('_color')?'v':'f';
        if(exact&&(name.startsWith('Set')||exact in record||hasNames(record,property)))key=exact;
        const raw=record[key];
        const primary=raw===undefined?undefined:raw===null||typeof raw==='string'?'t':typeof raw==='number'?'f':'v';
        if(!block&&ops&&x.shader.schema&&name.startsWith('Has'))
            return +ops.has(x,propertyName(a),name==='HasProperty'?null:desired);
        if(name==='HasProperty'){
            if(key in record||('$matrix:@'+propertyName(a)) in x.values||!block&&ops?.field(x,propertyName(a)))return 1;
            return +(['i','f','v','t'].some(k=>('$'+k+(exact||property)) in x.values));
        }
        if(desired==='i'||primary&&desired!==primary){
            record=x.values;key='$'+desired+(exact||property);
        }
        if(name.startsWith('Has')){
            const field=!block&&ops?.field(x,propertyName(a));
            return +(field===desired||key in record&&
                (record[key]!==undefined||desired==='t'&&property==='texture'));
        }
        if(name.startsWith('get')||name.startsWith('Get')){
            const value=record[key];
            if(desired==='t')return texture(value);
            if(name.endsWith('Vector')){
                if(value?.r===undefined)return value?copy(value):M.q(0,0,0,0);
                if(block&&(S.doc.blockLinear||S.doc.forward?.linear)){
                    const linear=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
                    return M.q(linear(value.r),linear(value.g),linear(value.b),value.a);
                }
                return M.q(...ar(value));
            }
            if(desired==='v')return value?.x!==undefined?color(...ar(value)):value?copy(value):color(0,0,0,0);
            if(name==='GetInt'||name==='GetInteger')return value|0;
            return value===undefined?0:key==='roughness'?1-value:value;
        }
        const value=name.startsWith('set_')?a:b;
        if(!arrayWrite&&(desired==='f'||desired==='v')&&name.startsWith('Set'))
            setFirst(x.values,desired,propertyName(a),value);
        record[key]=desired==='t'?value&&value.id:key==='roughness'?1-value:
            key==='color'&&!block&&name==='SetVector'?tintValue(value):copy(value);
        if(exact&&key===exact){
            // Preserve a fallback for simple, unreflected surfaces. Named slots
            // above remain independent, including typed writes at the same ID.
            const channelType=property==='color'?'v':property==='texture'?'t':'f';
            if(desired===channelType)x.values[property]=property==='roughness'?1-value:record[key];
        }
        if(!block){
            if(name.startsWith('Set')){
                const id=propertyName(a);
                if(ops)ops.remember(x,id,desired,key,record===x.values);
                else if(S.doc.panelShaders){
                    // Small programs can omit the Material reflection tables.
                    // Keep the explicit type writes distinct from baked defaults.
                    (x.localUniforms||(x.localUniforms=new Set())).add(desired+id);
                }
            }
            if(desired==='f')ops?.surface(x);
            refresh(x);
        }
    }
    function propertyName(k){return typeof k==='number'?names[k]||String(k):k}
    function property(p,key,value){
        const m=p.material||(ops&&p.materialId!==undefined?asset(p.source||p):null);
        const graph=p.meshShader&&S.doc.panelShaders[p.meshShader];
        const name=propertyName(key),exact='@'+name;
        const k=graph?.mainColor?exact:uniform(name,m);
        if(value!==undefined){
            const values=p.overrides||(p.overrides=Object.create(null));
            values[k]=k==='roughness'?1-value:copy(value);
            if(exact!==k)values[exact]=copy(value);
            get(p,false);apply(p);
        }
        const o=p.overrides;
        let result;
        if(o&&exact in o)result=o[exact];
        else{
            result=o&&k in o&&!hasNames(o,k)?o[k]:
                graph?.mainColor?m?.values[k]:p[k]??m?.[k]??m?.values?.[k]??p.values?.[k];
            if(result!==undefined&&k==='roughness')result=1-result;
            if(result===undefined&&m&&ops?.smoothness(m)===name)result=1-m.roughness;
        }
        if(Array.isArray(result))result=color(...result);
        return result;
    }
    function globalParameter(key,width,material){
        if(material){
            const type=width===0?4:width===1?0:2;
            const entry=material.uniforms?.[type]?.get(key);
            if(entry)return (entry.local?material.values:material)[entry.slot];
            if(material.localUniforms?.has((type===4?'t':type===0?'f':'v')+key))
                return material.values['@'+key];
        }
        if(width===0){
            const slot='Texture:'+key;
            if(!globals.has(slot))return undefined;
            const t=globals.get(slot);
            return t&&!t.$dead?t.id:null;
        }
        if(width===1)return globals.get('Float:'+key)??globals.get('Integer:'+key);
        if(width>=2&&width<=4)return globals.get('Vector:'+key);
        for(const kind of ['Float','Integer','Vector','Matrix','FloatArray','VectorArray','MatrixArray']){
            const slot=kind+':'+key;
            if(globals.has(slot))return globals.get(slot);
        }
        return undefined;
    }
    function unload(obj){
        if(obj.$type==='Texture2D'&&textures[obj.id]===obj){
            S.pixels?.unload(obj);
            delete textures[obj.id];
        }else if(obj.$type==='Sprite'&&sprites[obj.index]===obj){
            const i=obj.index;
            if(i<0)return false;
            S.spriteAssets?.dispose(obj,true);
            sprites[i]=Object.assign({index:i,$type:'Sprite'},S.doc.sprites[i]);
            for(const n of S.nodes)if(n.sprite===obj)sprite(n,null);
        }else if(obj.$type==='Material'&&shared[obj.id]===obj){
            delete shared[obj.id];
            for(const p of Array.from(obj.users))set(p,asset({materialId:obj.id}),false);
        }else return false;
        return true;
    }
    return {captured,globalParameter,keyword:k=>keywords.has(k),init,sprite,sprites,addSprite,asset,texture,call,textures,shared,unload,unbind,setMaterial:set,getMaterial:get,referenceShader,shaderValue,release,cloneParts,bindSprite,propertyName,property,writeSlot,animation};
}
