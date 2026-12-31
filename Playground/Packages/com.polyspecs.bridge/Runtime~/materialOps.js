// The executable program can switch the supported material inputs locally.
// Only the fixed passes compiled into this particular Lens can be selected.
function polyMaterialOps(M,doc,S){
    const shaders=new Map();
    const litProperties=new Set(['_Color','_BaseColor','_BaseMap','_MainTex','_Metallic','_Smoothness','_Glossiness',
        '_GlossMapScale','_BumpMap','_BumpScale','_MetallicGlossMap','_OcclusionMap','_OcclusionStrength',
        '_Cutoff','_AlphaClip','_EmissionMap','_EmissionColor','_SmoothnessTextureChannel','_SpecularHighlights','_EnvironmentReflections']);
    // A render channel is a shader choice, never the identity of a
    // serialized property. For example, Standard owns two independent
    // smoothness values and switches between them with the map keywords.
    function slots(shader){
        const schema=shader.schema;
        if(!schema)return;
        const rows=doc.shaderInfo?.[shader.name]?.props||doc.materialSlots?.[shader.name]||[];
        const flag=bit=>rows.find(p=>p[2]&bit)?.[0];
        const color=flag(256)||(schema._BaseColor?'_BaseColor':schema._MainColor&&!schema._Color?'_MainColor':'_Color');
        const image=flag(128)||(schema._BaseMap?'_BaseMap':schema._CombinedFingerIndexHighlightMask?'_CombinedFingerIndexHighlightMask':'_MainTex');
        const gloss=schema._Smoothness?'_Smoothness':schema._Glossiness?'_Glossiness':null;
        const scale=schema._GlossMapScale&&!schema._Smoothness?'_GlossMapScale':gloss;
        return {color,image,gloss,scale};
    }
    function smoothness(m){
        const slots=m.shader?.slots;
        return slots&&((m.channels&36)?slots.scale:slots.gloss);
    }
    function surface(m){
        if(!m.meshShader){
            const name=smoothness(m);
            if(name){
                const scalar=m.values['@'+name];
                if(typeof scalar==='number')m.roughness=1-scalar;
            }
        }
    }
    function rememberChannel(m){
        const info=m.shader?.slots;
        if(!info||m.meshShader)return;
        const data=m.values;
        data['@'+info.color]=M.copy(m.color);
        data['@'+info.image]=m.texture;
        data['@'+info.image+'_ST']=M.q(...m.uv);
        const gloss=smoothness(m);
        if(gloss&&data['@'+gloss]===undefined)data['@'+gloss]=1-m.roughness;
    }
    function restoreChannel(m){
        const info=m.shader?.slots;
        if(!info||m.meshShader)return;
        const data=m.values;
        if(data['@'+info.color]!==undefined)m.color=M.copy(data['@'+info.color]);
        if(('@'+info.image) in data)m.texture=data['@'+info.image];
        const uv=data['@'+info.image+'_ST'];
        if(uv)m.uv=uv.x!==undefined?[uv.x,uv.y,uv.z,uv.w]:[uv.r,uv.g,uv.b,uv.a];
    }
    function surfaceDefaults(value){
        const layout=value.slots;
        if(!layout)return;
        const defaults=value.values||(value.values=Object.create(null));
        for(const [name,type,,,a,b,c,d] of doc.shaderInfo?.[value.name]?.props||doc.materialSlots?.[value.name]||[]){
            if(name===layout.gloss||name===layout.scale)defaults['@'+name]=a;
            if(type===0&&(name===layout.color||name==='_BaseColor'||name==='_Color'||name==='_MainColor')){
                const tint=M.color(a,b,c,d);
                if(name===layout.color)value.color=tint;
                else defaults['@'+name]=tint;
            }
        }
    }
    function shader(name,lit,transparent){
        if(!shaders.has(name)){
            const value={$type:'Shader',name,lit,transparent,color:M.color(1,1,1,1),roughness:lit ? .5 : .7,
                queue:transparent?3000:2000};
            value.schema=doc.materialSchemas?.[name];
            value.slots=slots(value);
            value.queue=doc.shaderInfo?.[name]?.queue??value.queue;
            if(lit)value.values={'@_EmissionColor':M.color(0,0,0,1),'@_BumpScale':1,'@_OcclusionStrength':1,'@_Cutoff':.5};
            const sprite=doc.spriteShaders?.[name],mesh=doc.spatialShaders?.[name];
            const id=mesh||sprite?.sprite?.shader||sprite?.batch?.shader,graph=id&&doc.panelShaders[id];
            if(graph){
                const defaults=graph.defaults;
                if(defaults)Object.assign(value,defaults);
                if(mesh)value.meshShader=mesh;
                value.lit=!!graph.forward;
                value.queue=doc.shaderInfo?.[name]?.queue??(value.transparent?3000:2000);
                value.values=Object.assign(Object.create(null),defaults?.values);
                for(const key in value.values){
                    const a=value.values[key];
                    if(Array.isArray(a))value.values[key]=defaults.vectors?.includes(key)?
                        M.q(a[0],a[1],a[2]??0,a[3]??0):M.color(...a);
                }
            }
            if(!graph)surfaceDefaults(value);
            shaders.set(name,value);
        }
        return shaders.get(name);
    }
    function features(m){
        // Unity retains serialized keywords across shader changes. Keep
        // those names visible to scripts, but a straight-line surface has
        // no keyword branches and must never request extra texture passes.
        m.basicForward=doc.forwardShaders?.[m.shader.name]===true;
        const on=k=>!m.basicForward&&(m.keywords.has(k)||!!S.shaderKeys?.active(m,k));
        let mask=0;
        if(on('_NORMALMAP'))mask|=1;
        if(on('_EMISSION'))mask|=2;
        if(on('_METALLICSPECGLOSSMAP')||on('_METALLICGLOSSMAP'))mask|=4;
        if(on('_OCCLUSIONMAP')||m.shader.name==='Standard'&&m.values['@_OcclusionMap'])mask|=8;
        if(on('_ALPHATEST_ON'))mask|=16;
        if(on('_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A'))mask|=32;
        m.channels=mask;m.pbr=!!mask;surface(m);
        m.noHighlights=on('_SPECULARHIGHLIGHTS_OFF');
        m.noEnvironment=on('_ENVIRONMENTREFLECTIONS_OFF')||on('_GLOSSYREFLECTIONS_OFF');
    }
    function metadata(m,data){
        const details=doc.shaderInfo?.[m.shader?.name];
        m.tags=Object.assign(Object.create(null),data?.tags);
        m.disabled=new Set((data?.disabled?Array.from(data.disabled):[]).map(s=>s.toLowerCase()));
        m.instanced=!!data?.instanced;m.doubleSided=!!data?.doubleSided;
        m.gi=data?.gi??details?.gi??0;
    }
    // Unity can assign several typed uniforms at one property ID. Keep
    // the names with their actual storage slots, including runtime arrays.
    // The exported catalog is immutable and shared between materials.
    const kinds={f:0,i:1,v:2,m:3,t:4};
    function remember(m,key,kind,slot,local=true){
        const type=kinds[kind];
        if(type===undefined||typeof key!=='string')return;
        const tables=m.uniforms||(m.uniforms=[]),table=tables[type]||(tables[type]=new Map());
        table.set(key,{slot,local});
    }
    function names(m,type,info){
        const entries=(m.labels?.[type]??info?.labels?.[type]??[]).slice();
        const table=m.uniforms?.[type];
        if(table)for(const key of table.keys())if(!entries.includes(key))entries.push(key);
        return entries;
    }
    function has(m,key,kind){
        const fieldType=field(m,key);
        if(fieldType&&(!kind||kind===fieldType))return true;
        const labels=m.labels||doc.shaderInfo?.[m.shader.name]?.labels;
        if(kind)return !!(m.uniforms?.[kinds[kind]]?.has(key)||labels?.[kinds[kind]]?.includes(key));
        return !!(m.uniforms?.some(xs=>xs?.has(key))||labels&&Object.keys(labels).some(i=>labels[i].includes(key)));
    }
    function query(type,name,x,args,propertyId){
        const [a,b,c]=args;
        const info=doc.shaderInfo?.[type==='Shader'?x?.name:x?.shader?.name];
        const passes=info?.passes,rows=info?.props;
        switch(name){
            case 'get_passCount':return passes?.length??1;
            case 'FindPass':return passes?.findIndex(p=>p.toLowerCase()===a?.toLowerCase())??-1;
            case 'GetPassName':
                if(passes?.[a]===undefined)throw S.exception('Invalid material pass index');
                return passes[a];
            case 'GetShaderPassEnabled':return +!x.disabled.has(a.toLowerCase());
            case 'SetShaderPassEnabled':
                if(b)x.disabled.delete(a.toLowerCase());else x.disabled.add(a.toLowerCase());
                return null;
            case 'get_doubleSidedGI':return +!!x.doubleSided;
            case 'set_doubleSidedGI':x.doubleSided=!!a;return null;
            case 'get_globalIlluminationFlags':return x.gi;
            case 'set_globalIlluminationFlags':x.gi=a;return null;
            case 'GetTag':{
                const k=a.toLowerCase();
                return x.tags[k]||info?.tags?.[k]||c||'';
            }
            case 'SetOverrideTag':
                if(b)x.tags[a.toLowerCase()]=b;else delete x.tags[a.toLowerCase()];
                return null;
            case 'GetPropertyNames':
                return names(x,a,info);
            case 'GetTexturePropertyNames':case 'GetTexturePropertyNameIDs':{
                const entries=(info?.textures||[]).map(t=>name.endsWith('IDs')?propertyId(t):t);
                if(!a)return entries;
                a.length=0;
                for(const value of entries)a.push(value);
                return null;
            }
        }
        if(type!=='Shader')return;
        if(name==='get_renderQueue')return info?.queue??x.queue;
        if(name==='get_subshaderCount')return info?.subshaders?.length??0;
        if(name==='GetPassCountInSubshader'||name==='FindSubshaderTagValue'||name==='FindPassTagValue'){
            const explicit=name!=='FindPassTagValue'||args.length===3;
            const source=explicit?info?.passGroups?.[a]:info?.activePasses;
            if(!source)throw S.exception('Invalid subshader index');
            if(name==='GetPassCountInSubshader')return source.length;
            const tags=name==='FindSubshaderTagValue'?info.subshaders[a]:source[explicit?b:a];
            if(!tags)throw S.exception('Invalid shader pass index');
            const key=args[args.length-1]?.name?.toLowerCase();
            return {$type:'Rendering.ShaderTagId',$struct:true,name:tags[key]??''};
        }
        if(name==='GetPropertyCount')return rows?.length??0;
        if(name==='FindPropertyIndex')return rows?.findIndex(r=>r[0]===a)??-1;
        if(!name.startsWith('GetProperty'))return;
        const p=rows?.[a];
        if(!p)throw S.exception('Invalid shader property index');
        switch(name){
            case 'GetPropertyName':return p[0];
            case 'GetPropertyNameId':return propertyId(p[0]);
            case 'GetPropertyType':return p[1];
            case 'GetPropertyAttributes':return (info.attributes?.[a]||[]).slice();
            case 'GetPropertyDefaultIntValue':if(p[1]===5)return p[4];break;
            case 'GetPropertyFlags':return p[2];
            case 'GetPropertyDescription':return p[3];
            case 'GetPropertyDefaultFloatValue':if(p[1]===2||p[1]===3)return p[4];break;
            case 'GetPropertyDefaultVectorValue':if(p[1]===0||p[1]===1)return M.q(p[4],p[5],p[6],p[7]);break;
            case 'GetPropertyRangeLimits':if(p[1]===3)return M.v2(p[5],p[6]);break;
            case 'GetPropertyTextureDimension':if(p[1]===4)return p[4];break;
            case 'GetPropertyTextureDefaultName':if(p[1]===4)return p[5];break;
        }
        throw S.exception('Wrong shader property type for '+p[0]);
    }
    function disabled(m){
        const name=doc.shaderInfo?.[m.shader.name]?.main;
        return !!(name&&m.disabled.has(name));
    }
    function init(m,x,id){
        const data=doc.materialDefaults?.[id];
        m.shader=x.$type==='Shader'?x:typeof x.shader==='object'?x.shader:
            shader(data?.shader||x.shader||doc.unlitBlits?.[id]||(m.lit?'Universal Render Pipeline/Lit':'Unlit/Texture'),m.lit,m.transparent);
        if(doc.shaderInfo)metadata(m,data||x);
        m.keywords=new Set(data?.keywords||x.keywords||[]);
        m.declared=x.declared||data?.properties;
        m.queue=x.queue??data?.queue??(m.transparent?3000:2000);
        m.rawQueue=data?.rawQueue??x.rawQueue??-1;
        m.customQueue=x.customQueue??(m.rawQueue>=0?m.rawQueue-2000:undefined);
        m.labels=data?.labels||x.labels;
        if(data?.values){
            // The mesh compiler has the channel-aware image IDs. The
            // reflection catalog may also have a generic sRGB readback.
            const bound=m.textureProgram||x.meshShader||doc.spriteShaders?.[m.shader.name]?{...m.values}:null;
            Object.assign(m.values,data.values,bound);
        }
        if(data?.numericLanes)for(const [key,index,kind] of data.numericLanes){
            const value=kind===0?NaN:kind*Infinity;
            if(index<0)m.values[key]=value;
            else{
                if(m.values[key]===data.values[key])m.values[key]=m.values[key].slice();
                m.values[key][index]=value;
            }
        }
        if(m.lit&&(data||x.channels!==undefined||x.$type==='Shader'))features(m);
    }
    function field(m,name){
        if(m.shader.schema)return m.shader.schema[name];
        if(m.declared&&!m.declared.includes(name))return;
        if(m.lit&&litProperties.has(name))return /Map$|Tex$/.test(name)?'t':/Color$/.test(name)?'v':'f';
    }
    // Do the intersection in shader space. Two different shader inputs
    // can use the same render channel without being the same property.
    function matching(m,src,uniform){
        if(!src)throw S.exception('A source material is required');
        if(m===src)return;
        const to=doc.shaderInfo?.[m.shader.name];
        const slot=(x,key)=>x.meshShader&&doc.panelShaders[x.meshShader].mainColor?'@'+key:uniform(key,x);
        for(const [key] of to?.props||[]){
            const kind=field(m,key);
            if(!kind||field(src,key)!==kind)continue;
            let source=slot(src,key),dest=slot(m,key);
            if(kind==='i'){source='$i'+source;dest='$i'+dest}
            const output=dest[0]==='@'||kind==='i'?m.values:m;
            const input=source[0]==='@'||kind==='i'?src.values:src;
            let v=input[source];
            if(source==='roughness'&&v!==undefined)v=1-v;
            output[dest]=dest==='roughness'&&v!==undefined?1-v:M.copy(v);
            if(kind==='t'){
                const id='@'+key+'_ST',uv=src.values[id];
                const value=uv?M.copy(uv):source==='texture'?M.q(...src.uv):M.q(1,1,0,0);
                m.values[id]=value;
                if(dest==='texture')m.uv=value.x!==undefined?[value.x,value.y,value.z,value.w]:[value.r,value.g,value.b,value.a];
                const size='@'+key+'_TexelSize';
                if(src.values[size])m.values[size]=M.copy(src.values[size]);
                else delete m.values[size];
            }
        }
        // A non-serialized property also matches when both materials
        // already contain it. Do not introduce source-only uniforms.
        if(m.uniforms)for(let type=0;type<m.uniforms.length;type++){
            const t=m.uniforms[type],s=src.uniforms?.[type];
            if(!s||!t)continue;
            for(const [name,dest] of t){
                const entry=s.get(name);
                if(!entry)continue;
                const from=entry.local?src.values:src;
                const into=dest.local?m.values:m;
                const value=from[entry.slot];
                into[dest.slot]=Array.isArray(value)?value.map(M.copy):M.copy(value);
            }
        }
        m.keywords=new Set(src.keywords);
        m.doubleSided=src.doubleSided;m.instanced=src.instanced;m.gi=src.gi;
        m.rawQueue=src.rawQueue;m.customQueue=src.customQueue;
        m.queue=m.rawQueue>=0?m.rawQueue:m.shader.queue;
    }
    function edit(m,op,a,b,t,uniform){
        switch(op){
            case 'EnableKeyword':m.keywords.add(a);break;
            case 'DisableKeyword':m.keywords.delete(a);break;
            case 'set_shaderKeywords':m.keywords=new Set(a||[]);break;
            case 'set_shader':
                if(!a||a.$type!=='Shader')throw Error('A supported shader is required');
                rememberChannel(m);
                m.meshShader=doc.spatialShaders?.[a.name];
                m.shader=a;m.lit=m.meshShader?!!doc.panelShaders[m.meshShader].forward:a.lit;m.transparent=a.transparent;m.highlight=m.falloff=m.depthOnly=m.legacyLine=false;
                if(m.meshShader){
                    m.preserve=a.preserve;m.cull=a.cull;m.zwrite=a.zwrite;m.ztest=a.ztest;m.blend=a.blend;
                }
                m.declared=null;m.queue=a.queue;m.customQueue=undefined;m.rawQueue=-1;m.labels=undefined;
                m.values=Object.assign(Object.create(null),a.values||{},m.values);
                restoreChannel(m);
                break;
            case 'set_renderQueue':
                m.queue=a<0?m.shader.queue:Math.min(5000,a);
                m.rawQueue=a<0?-1:m.queue;
                m.customQueue=a<0?undefined:m.queue-2000;
                return true;
            case 'CopyMatchingPropertiesFromMaterial':matching(m,a,uniform);break;
            case 'CopyPropertiesFromMaterial':
                m.color=M.copy(a.color);m.uv=a.uv.slice();m.metallic=a.metallic;m.roughness=a.roughness;
                m.texture=a.texture;m.queue=a.queue;m.customQueue=a.customQueue;
                m.rawQueue=a.rawQueue;m.labels=m.shader===a.shader?a.labels:undefined;
                m.uniforms=a.uniforms?.map(t=>new Map(t));
                if(doc.shaderInfo)metadata(m,a);
                m.keywords=new Set(a.keywords);m.values=Object.assign(Object.create(null),a.values);
                for(const key in m.values)if(key.startsWith('$array:'))m.values[key]=m.values[key].map(M.copy);
                break;
            case 'Lerp':{
                const weight=M.clamp(t);
                m.color=M.tint('Lerp',[a.color,b.color,weight]);
                m.metallic=M.mix(a.metallic,b.metallic,weight);m.roughness=M.mix(a.roughness,b.roughness,weight);
                for(const k in a.values){
                    const x=a.values[k],y=b.values[k];
                    if(typeof x==='number'&&typeof y==='number')m.values[k]=M.mix(x,y,weight);
                    else if((x?.r!==undefined||x?.w!==undefined)&&(y?.r!==undefined||y?.w!==undefined)){
                        if(x.r!==undefined&&y.r!==undefined)m.values[k]=M.tint('Lerp',[x,y,weight]);
                        else{
                            const from=M.ar(x),to=M.ar(y);
                            const q=from.map((v,i)=>M.mix(v,to[i],weight));
                            m.values[k]=x.r!==undefined?M.color(...q):M.q(...q);
                        }
                    }
                }
                surface(m);
                return true;
            }
            default:return false;
        }
        if(m.lit)features(m);
        return true;
    }
    return {init,edit,field,shader,query,disabled,features,has,remember,smoothness,surface};
}
