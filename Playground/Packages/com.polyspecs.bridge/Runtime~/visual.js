// Small immutable image catalog. Per-renderer material instances and override
// blocks have independent state. Reusing a shared material updates every user.
function polyVisual(M,S){
    const {vec,v2,copy,color,ar,scale,add,sub}=M;
    const textures=Object.create(null),shared=Object.create(null);
    const sprites=(S.doc.sprites||[]).map((raw,index)=>Object.assign({index,$type:'Sprite'},raw));
    const users=Object.create(null);
    const ids=Object.assign(Object.create(null),S.doc.shaderProperties||{});
    const names=Object.create(null);
    for(const key in ids)names[ids[key]]=key;
    let nextId=-2000000000;
    function texture(id){
        if(!id)return null;
        if(!textures[id])textures[id]=Object.assign({$type:'Texture2D',id,name:id},S.doc.textureInfo&&S.doc.textureInfo[id]);
        return textures[id];
    }
    function sprite(n,id){
        const image=sprites[id]||null;
        n.sprite=image;
        if(!image)return;
        const part=n.parts[0];
        part.mesh=image.mesh;part.texture=image.texture;part.transparent=true;
        n.bounds={center:image.center,size:image.size};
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
        const m={$type:'Material',name:x.name||'Material',lit:!!x.lit,transparent:!!x.transparent,overlay:!!x.overlay,
            texture:x.texture,metallic:x.metallic||0,roughness:x.roughness===undefined?.7:x.roughness,
            uv:x.uv?x.uv.slice():[1,1,0,0],color:Array.isArray(x.color)?color(...x.color):copy(x.color),
            users:new Set(),values:Object.assign(Object.create(null),x.values||{})};
        if(!clone&&id!==undefined){shared[id]=m;m.id=id}
        return m;
    }
    function init(n,raw){
        n.bounds=raw.bounds;
        if(raw.kind==='SpriteRenderer'&&raw.sprite!==undefined)sprite(n,raw.sprite);
        if(!n.parts)return;
        for(let i=0;i<n.parts.length;i++){
            const p=n.parts[i],id=p.materialId;
            if(id===undefined)continue;
            p.source=raw.parts[i];
            if(!users[id])users[id]=new Set();
            users[id].add(p);
            if(shared[id])set(p,shared[id],false);
        }
    }
    function release(n){
        if(n.parts)for(const p of n.parts){
            if(p.material)p.material.users.delete(p);
            if(p.materialId!==undefined&&users[p.materialId])users[p.materialId].delete(p);
        }
    }
    function apply(p){
        const m=p.material,o=p.overrides||{};
        p.color=o.color||m.color;
        p.metallic=o.metallic===undefined?m.metallic:o.metallic;
        p.roughness=o.roughness===undefined?m.roughness:o.roughness;
        p.texture=o.texture===undefined?m.texture:o.texture;
        p.uv=m.uv;p.lit=m.lit;p.transparent=m.transparent;p.overlay=m.overlay;
    }
    function set(p,m,instance){
        if(!m)throw Error('Material assignment requires an exported material');
        if(p.material)p.material.users.delete(p);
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
        if(m.id!==undefined&&users[m.id])for(const p of users[m.id]){
            if(!p.material)set(p,m,false);
        }
        for(const p of m.users)apply(p);
    }
    function uniform(key){
        if(typeof key==='number')key=names[key]||String(key);
        switch(key){
            case '_Color':case '_BaseColor':return 'color';
            case '_BaseMap':case '_MainTex':return 'texture';
            case '_Metallic':return 'metallic';
            case '_Smoothness':case '_Glossiness':return 'roughness';
            default:return '@'+key;
        }
    }
    function updateBlock(p,values){
        get(p,false);
        p.overrides=values&&Object.assign(Object.create(null),values);
        apply(p);
    }
    function call(type,name,x,args){
        const [a,b]=args;
        if(type==='Shader'){
            if(ids[a]===undefined){ids[a]=nextId++;names[ids[a]]=a}
            return ids[a];
        }
        if(type==='Rect')return rectangle(name,x,a);
        if(type==='Texture')return name==='get_width'?x.sourceWidth||x.width:x.sourceHeight||x.height;
        if(type==='Sprite'){
            switch(name){
                case 'get_texture':return texture(x.texture);
                case 'get_bounds':return box(vec(x.center),vec(x.size));
                case 'get_pixelsPerUnit':return x.ppu;
                case 'get_rect':return rect(x.rect);
                case 'get_pivot':return vec(x.pivot);
            }
        }
        if(type==='SpriteRenderer'){
            if(name==='get_sprite')return x.$node.sprite||null;
            return sprite(x.$node,a?a.index:-1);
        }
        if(type==='Renderer'){
            const n=x.$node,parts=n.parts||[];
            if(name==='HasPropertyBlock')return +parts.some(p=>p.overrides&&Object.keys(p.overrides).length);
            if(name==='GetPropertyBlock'){
                const p=parts[b||0];
                a.values=Object.assign(Object.create(null),p&&p.overrides||{});return;
            }
            if(name==='SetPropertyBlock'){
                for(let i=0;i<parts.length;i++)if(b===undefined||b===i)updateBlock(parts[i],a&&a.values);
                return;
            }
            const clone=!name.includes('shared'),many=name.endsWith('s');
            if(name.startsWith('get_'))return many?parts.map(p=>get(p,clone)):get(parts[0],clone);
            const list=many?a:[a];
            for(let i=0;i<list.length&&i<parts.length;i++)set(parts[i],list[i],false);
            return;
        }
        const block=type==='MaterialPropertyBlock';
        if(name==='.ctor')return block?{$type:type,values:Object.create(null)}:asset(a,true);
        if(name==='Clear'){x.values=Object.create(null);return}
        if(name==='get_isEmpty')return +!Object.keys(x.values).length;
        if(name.endsWith('TextureScale')||name.endsWith('TextureOffset')){
            const index=name.endsWith('Scale')?0:2;
            if(name.startsWith('get')||name.startsWith('Get'))return v2(x.uv[index],x.uv[index+1]);
            const value=b||a;x.uv=x.uv.slice();x.uv[index]=value.x;x.uv[index+1]=value.y;
            return refresh(x);
        }
        const property=name.endsWith('_color')?'color':name.endsWith('_mainTexture')?'texture':uniform(a);
        const record=block||property.startsWith('@')?x.values:x;
        if(name==='HasProperty')return +(property in record);
        if(name.startsWith('get')||name.startsWith('Get')){
            const value=record[property];
            if(name.endsWith('Texture'))return texture(value);
            if(name.endsWith('Color')||name.endsWith('_color'))return value?copy(value):color(0,0,0,0);
            return value===undefined?0:property==='roughness'?1-value:value;
        }
        const value=name.startsWith('set_')?a:b;
        record[property]=name.endsWith('Texture')?value&&value.id:property==='roughness'?1-value:copy(value);
        if(!block)refresh(x);
    }
    return {init,sprite,sprites,asset,texture,call,release};
}
