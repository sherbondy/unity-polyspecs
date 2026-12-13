// The executable program can switch the supported material inputs locally.
// Only the fixed passes compiled into this particular Lens can be selected.
function polyMaterialOps(M,doc){
    const shaders=new Map();
    const litProperties=new Set(['_Color','_BaseColor','_BaseMap','_MainTex','_Metallic','_Smoothness','_Glossiness',
        '_GlossMapScale','_BumpMap','_BumpScale','_MetallicGlossMap','_OcclusionMap','_OcclusionStrength',
        '_Cutoff','_AlphaClip','_EmissionMap','_EmissionColor','_SmoothnessTextureChannel','_SpecularHighlights','_EnvironmentReflections']);
    function shader(name,lit,transparent){
        if(!shaders.has(name)){
            const value={$type:'Shader',name,lit,transparent,color:M.color(1,1,1,1),roughness:lit ? .5 : .7,
                queue:transparent?3000:2000};
            value.schema=doc.materialSchemas?.[name];
            if(lit)value.values={'@_EmissionColor':M.color(0,0,0,1),'@_BumpScale':1,'@_OcclusionStrength':1,'@_Cutoff':.5};
            shaders.set(name,value);
        }
        return shaders.get(name);
    }
    function features(m){
        const on=k=>m.keywords.has(k);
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
    function init(m,x,id){
        const data=doc.materialDefaults?.[id];
        m.shader=x.$type==='Shader'?x:typeof x.shader==='object'?x.shader:
            shader(data?.shader||x.shader||(m.lit?'Universal Render Pipeline/Lit':'Unlit/Texture'),m.lit,m.transparent);
        m.keywords=new Set(data?.keywords||x.keywords||[]);
        m.declared=x.declared||data?.properties;
        m.queue=x.queue??data?.queue??(m.transparent?3000:2000);
        m.customQueue=x.customQueue;
        if(data?.values)Object.assign(m.values,data.values);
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
                m.shader=a;m.lit=a.lit;m.transparent=a.transparent;m.highlight=m.falloff=m.depthOnly=m.legacyLine=false;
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
                m.keywords=new Set(a.keywords);m.values=Object.assign(Object.create(null),a.values);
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
    return {init,edit,field,shader};
}
