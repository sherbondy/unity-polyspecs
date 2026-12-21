// Unity owns one lightmap table. Each loaded scene contributes slots that
// survive an active-scene change. A script assigning the table copies the
// entries, never the texture objects themselves.
function polyLightmaps(M,S){
    const lists=new Map(),decode=new Map(),owned=new Map();
    let table=[],mode=S.doc.illumination?.directional?1:0;
    function append(scene){
        if(scene?.entry?.runtime)return;
        const env=scene?.entry?.illumination||(!scene||scene.entry===S.doc.scenes[0]?S.doc.illumination:null);
        const maps=env?.lightmaps||[];
        const indices=[];
        for(const m of maps){
            if(m?.color)decode.set(m.color,m);
            // The same lighting asset can be shared by additive instances.
            let id=-1;
            if(m?.color)id=table.findIndex(r=>r?.color===m.color&&r?.direction===m.direction&&r?.mask===m.mask);
            if(id<0){
                id=table.indexOf(undefined);
                if(id<0)id=table.length;
                table[id]=m||null;
            }
            indices.push(id);
            owned.set(id,(owned.get(id)||0)+1);
        }
        if(scene)lists.set(scene,indices);
        if(maps.length&&owned.size===new Set(indices).size)mode=env.directional?1:0;
    }
    function remove(scene){
        const indices=lists.get(scene);
        if(!indices)return;
        lists.delete(scene);
        for(const i of indices){
            const count=owned.get(i)-1;
            if(count>0){owned.set(i,count);continue}
            if(count===0){owned.delete(i);if(i<table.length)table[i]=undefined}
        }
        while(table.length&&table[table.length-1]===undefined)table.pop();
    }
    function index(n){
        if(n.lightmapIndex!=null)return n.lightmapIndex;
        const local=n.raw?.lightmapIndex??-1;
        if(local<0||local===65534||!S.scenes)return local;
        return lists.get(S.scenes.of(n))?.[local]??local;
    }
    function asset(id){
        const x=id&&S.visual.texture(id);
        return x&&!x.$dead?x:null;
    }
    function data(m){
        return {$type:'LightmapData',lightmapColor:asset(m?.color),lightmapDir:asset(m?.direction),shadowMask:asset(m?.mask)};
    }
    function id(tex){return !tex||tex.$dead?null:tex.id}
    function capture(record){
        if(!record)return null;
        const color=id(record.lightmapColor),source=decode.get(color);
        return {color,direction:id(record.lightmapDir),mask:id(record.shadowMask),
            factor:source?.factor??1,power:source?.power??0};
    }
    function call(type,name,target,a){
        if(type==='LightmapData'){
            if(name==='.ctor')return data();
            const key=name.slice(4);
            if(name.startsWith('get_'))return target[key]?.$dead?null:target[key]??null;
            target[key]=a;
            return;
        }
        switch(name){
            case 'get_lightmaps':return table.map(data);
            case 'set_lightmaps':table=(a||[]).map(capture);return;
            case 'get_lightmapsMode':return mode;
            case 'set_lightmapsMode':mode=a;return;
        }
        throw Error('Unsupported lightmap setting '+name);
    }
    if(!S.doc.scenes)append(null);
    return {append,remove,index,call,lookup:i=>table[i],get directional(){return mode===1}};
}
