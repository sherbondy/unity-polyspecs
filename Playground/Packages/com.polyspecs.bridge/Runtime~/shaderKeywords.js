// A LocalKeyword identifies a slot in one shader's keyword space. Read
// metadata from Unity, but store enabled bits on each material or kernel.
// Only exported variants are executable. Enabling a key never compiles one.
function polyShaderKeywords(M,S){
    const local='Rendering.LocalKeyword',space='Rendering.LocalKeywordSpace',global='Rendering.GlobalKeyword',
        quality='Rendering.MaterialQualityUtilities';
    const registry=new Map(),tables=new Map(),levels=['MATERIAL_QUALITY_LOW','MATERIAL_QUALITY_MEDIUM','MATERIAL_QUALITY_HIGH'];
    function handles(type){return type===local||type===space||type===global||type===quality}
    function zero(type){return {$type:type,$struct:true,owner:null,index:type===local?0:-1,name:null}}
    function define(name){
        if(!registry.has(name))registry.set(name,registry.size);
        return registry.get(name);
    }
    function catalog(id,rows){
        const slots=new Map();
        rows.forEach(([name,,flags],index)=>{
            slots.set(name,index);
            if(flags&1)define(name);
        });
        tables.set(id,{slots,rows,order:tables.size+1});
    }
    for(const [k,v] of Object.entries(S.doc.shaderInfo||{}))if(v.keywords)catalog('s'+k,v.keywords);
    for(const [k,v] of Object.entries(S.doc.compute?.shaders||{}))if(v.keywordInfo)catalog('c'+k,v.keywordInfo);
    function id(x){
        if(x?.$type==='Material')x=x.shader;
        return x?.$type==='ComputeShader'?'c'+x.id:x?'s'+x.name:null;
    }
    function slot(owner,name){
        const index=tables.get(owner)?.slots.get(name)??-1;
        return {$type:local,$struct:true,owner,index,name};
    }
    function key(name,create=false){
        return {$type:global,$struct:true,index:create?define(name):registry.get(name)??-1,name};
    }
    const first=v=>v&1?0:v&2?1:v&4?2:-1;
    function materialQuality(name,a,b){
        switch(name){
            case 'FromIndex':return 1<<a;
            case 'ToFirstIndex':return first(a);
            case 'GetHighestQuality':return a&4?4:a&2?2:a&1;
            case 'GetClosestQuality':{
                if(!a)return 1;
                const i=first(b);
                for(let n=i;n>=0;n--)if(a&(1<<n))return 1<<n;
                for(let n=i+1;n<3;n++)if(a&(1<<n))return 1<<n;
                return 0;
            }
            case 'SetGlobalShaderKeywords':
                for(let i=0;i<3;i++){
                    const set=a&(1<<i);
                    if(b)S.commands.call('Rendering.CommandBuffer',set?'EnableShaderKeyword':'DisableShaderKeyword',b,[levels[i]]);
                    else S.visual.call('Shader',set?'EnableKeyword':'DisableKeyword',null,[levels[i]]);
                }
                return;
        }
        throw S.exception('Unsupported material quality operation '+name);
    }
    function unbox(x){return x?.$box?x.value:x}
    function call(type,name,target,args){
        const x=unbox(S.get(target)),a=unbox(S.get(args[0])),b=S.get(args[1]);
        if(type===quality)return materialQuality(name,a,b);
        if(name==='.ctor'||name==='Create'){
            const value=type===global?key(a,name==='Create'):slot(id(a),b);
            if(target?.$ref)S.write(target,value);
            return value;
        }
        if(name==='ToString'||name==='get_name')return x.name;
        if(name==='Equals'||name==='op_Equality'||name==='op_Inequality'){
            const l=name==='Equals'?x:a,r=name==='Equals'?a:b;
            const same=r?.$type===type&&r.owner===l.owner&&(type===space||r.index===l.index);
            return +(name==='op_Inequality'?!same:same);
        }
        const table=tables.get(x.owner),row=table?.rows[x.index];
        switch(name){
            case 'GetHashCode':return (Math.imul(table?.order||0,397)^(x.index||0))|0;
            case 'get_isValid':return +!!row;
            case 'get_isOverridable':return (row?.[2]||0)&1;
            case 'get_isDynamic':return ((row?.[2]||0)>>1)&1;
            case 'get_type':return row?.[1]||0;
            case 'get_keywordCount':return table?.rows.length||0;
            case 'get_keywords':return table?.rows.map(r=>slot(x.owner,r[0]))||[];
            case 'get_keywordNames':return table?.rows.map(r=>r[0])||[];
            case 'FindKeyword':return slot(x.owner,a);
        }
        throw S.exception('Unsupported keyword operation '+name);
    }
    function overrides(x,k){
        const table=tables.get(id(x));
        return !!(table?.rows[table.slots.get(k)]?.[2]&1);
    }
    function active(x,k){return overrides(x,k)&&!!S.visual?.keyword(k)}
    function select(type,name,x,args){
        const a=S.get(args[0]),owner=id(x),scope=type==='Shader';
        if(name==='get_keywordSpace')return {$type:space,$struct:true,owner};
        if(name==='get_globalKeywords'||name==='get_enabledGlobalKeywords'){
            const values=[];
            for(const n of registry.keys())if(name==='get_globalKeywords'||S.visual.keyword(n))values.push(key(n));
            return values;
        }
        if(name==='get_enabledKeywords'){
            const set=type==='ComputeShader'?x.keys:x.keywords;
            return (tables.get(owner)?.rows||[]).filter(r=>set.has(r[0])).map(r=>slot(owner,r[0]));
        }
        if(name==='set_enabledKeywords'){
            const keys=(a||[]).filter(k=>k?.owner===owner&&k.index>=0).map(k=>k.name);
            return S.call(type,'set_shaderKeywords',x,[keys]);
        }
        const valid=scope?a?.$type===global&&a.index>=0:a?.owner===owner&&a.index>=0;
        if(!valid)return name==='IsKeywordEnabled'?0:undefined;
        const op=name==='SetKeyword'?(args[1]?'EnableKeyword':'DisableKeyword'):name;
        return S.call(type,op,x,[a.name]);
    }
    function typed(name,a){
        return name==='get_keywordSpace'||name==='get_globalKeywords'||name==='get_enabledGlobalKeywords'||
            name==='get_enabledKeywords'||name==='set_enabledKeywords'||name==='SetKeyword'||
            (name==='EnableKeyword'||name==='DisableKeyword'||name==='IsKeywordEnabled')&&typeof a!=='string';
    }
    return {zero,handles,call,typed,select,active,overrides,define};
}
