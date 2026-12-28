// The executable program can switch the supported material inputs locally.
// Only the fixed passes compiled into this particular Lens can be selected.
function polyMaterialOps(M,doc,S){
    const shaders=new Map();
    const litProperties=new Set(['_Color','_BaseColor','_BaseMap','_MainTex','_Metallic','_Smoothness','_Glossiness',
        '_GlossMapScale','_BumpMap','_BumpScale','_MetallicGlossMap','_OcclusionMap','_OcclusionStrength',
        '_Cutoff','_AlphaClip','_EmissionMap','_EmissionColor','_SmoothnessTextureChannel','_SpecularHighlights','_EnvironmentReflections']);
    function shader(name,lit,transparent){
        if(!shaders.has(name)){
            const value={$type:'Shader',name,lit,transparent,color:M.color(1,1,1,1),roughness:lit ? .5 : .7,
                queue:transparent?3000:2000};
            value.schema=doc.materialSchemas?.[name];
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
        m.channels=mask;m.pbr=!!mask;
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
        if(name==='GetPropertyCount')return rows?.length??0;
        if(name==='FindPropertyIndex')return rows?.findIndex(r=>r[0]===a)??-1;
        if(!name.startsWith('GetProperty'))return;
        const p=rows?.[a];
        if(!p)throw S.exception('Invalid shader property index');
        switch(name){
            case 'GetPropertyName':return p[0];
            case 'GetPropertyNameId':return propertyId(p[0]);
            case 'GetPropertyType':return p[1];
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
            shader(data?.shader||x.shader||(m.lit?'Universal Render Pipeline/Lit':'Unlit/Texture'),m.lit,m.transparent);
        if(doc.shaderInfo)metadata(m,data||x);
        m.keywords=new Set(data?.keywords||x.keywords||[]);
        m.declared=x.declared||data?.properties;
        m.queue=x.queue??data?.queue??(m.transparent?3000:2000);
        m.customQueue=x.customQueue;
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
    function edit(m,op,a,b,t){
        switch(op){
            case 'EnableKeyword':m.keywords.add(a);break;
            case 'DisableKeyword':m.keywords.delete(a);break;
            case 'set_shaderKeywords':m.keywords=new Set(a||[]);break;
            case 'set_shader':
                if(!a||a.$type!=='Shader')throw Error('A supported shader is required');
                m.meshShader=doc.spatialShaders?.[a.name];
                m.shader=a;m.lit=m.meshShader?!!doc.panelShaders[m.meshShader].forward:a.lit;m.transparent=a.transparent;m.highlight=m.falloff=m.depthOnly=m.legacyLine=false;
                if(m.meshShader){
                    m.preserve=a.preserve;m.cull=a.cull;m.zwrite=a.zwrite;m.ztest=a.ztest;m.blend=a.blend;
                }
                m.declared=null;m.queue=a.queue;m.customQueue=undefined;
                m.values=Object.assign(Object.create(null),a.values||{},m.values);
                break;
            case 'set_renderQueue':
                m.queue=a<0?m.shader.queue:Math.min(5000,a);
                m.customQueue=a<0?undefined:m.queue-2000;
                return true;
            case 'CopyPropertiesFromMaterial':
                m.color=M.copy(a.color);m.uv=a.uv.slice();m.metallic=a.metallic;m.roughness=a.roughness;
                m.texture=a.texture;m.queue=a.queue;m.customQueue=a.customQueue;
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
                    else if(x?.r!==undefined&&y?.r!==undefined)m.values[k]=M.tint('Lerp',[x,y,weight]);
                }
                return true;
            }
            default:return false;
        }
        if(m.lit)features(m);
        return true;
    }
    return {init,edit,field,shader,query,disabled,features};
}
