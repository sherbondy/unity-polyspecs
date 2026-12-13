// Authoring-time Sprite Library IDs address *catalogue entries*, not the
// artwork. A resolver can switch a whole outfit without changing its clip.
function polyLibraries(M,S){
    const lib='U2D.Animation.SpriteLibrary',asset=lib+'Asset',part='U2D.Animation.SpriteResolver';
    function attach(n,raw){
        if(raw.library){
            const c=n.library=S.attach(n,lib),data=raw.library;
            c.asset=data.copied?data.asset:S.decode(data.asset);
            c.overrides=data.overrides.map(row=>row.slice());
            c.$enabled=data.enabled!==false;
        }
        if(raw.resolver){
            const c=n.resolver=S.attach(n,part);
            c.category=raw.resolver.category;
            c.label=raw.resolver.label;
            c.$enabled=raw.resolver.enabled!==false;
            n.spriteHash=raw.resolver.hash;
        }
    }
    function clone(n,raw){
        if(n.library)raw.library={asset:n.library.asset,copied:true,enabled:n.library.$enabled,overrides:n.library.overrides};
        if(n.resolver)raw.resolver={hash:n.spriteHash,category:n.resolver.category,label:n.resolver.label,enabled:n.resolver.$enabled};
    }
    function parent(n){
        for(let p=n;p;p=S.map[p.parent])if(p.library)return p.library;
        return null;
    }
    const find=(list,cat,label)=>list?.find(row=>row[0]===cat&&row[1]===label);
    const base=c=>c?.$type===asset?c.entries:c?.asset?.entries;
    const lookup=(c,cat,label)=>find(c?.overrides,cat,label)||find(base(c),cat,label);
    const image=row=>row?S.visual.sprites[row[2]]||null:null;
    function resolve(n,hash,byName=false){
        const c=n.resolver;
        if(!c)return 0;
        const library=parent(n);
        n.spriteHash=hash;
        const match=row=>row[3]===hash;
        const row=byName?lookup(library,c.category,c.label):
            library?.overrides.find(match)||base(library)?.find(match);
        if(!row)return 0;
        c.category=row[0];c.label=row[1];n.spriteHash=row[3];
        if(n.kind==='SpriteRenderer'&&n.sprite!==image(row))S.visual.sprite(n,row[2]);
        return 1;
    }
    function refresh(n){
        if(n.resolver)resolve(n,n.spriteHash,n.spriteHash==null);
        for(const child of S.childNodes(n))if(!child.library)refresh(child);
    }
    function call(type,name,c,args){
        const [a,b,d]=args,n=c.$node;
        if(name==='GetSprite')return image(lookup(c,a,b));
        if(type===asset){
            if(name==='GetCategoryNames')return Array.from(new Set(c.entries.map(e=>e[0])));
            if(name==='GetCategoryLabelNames'||name==='GetCategorylabelNames')return c.entries.filter(e=>e[0]===a).map(e=>e[1]);
        }
        if(type===part){
            if(name==='get_spriteLibrary')return parent(n);
            if(name==='GetCategory'||name==='GetLabel'){
                const entry=lookup(parent(n),c.category,c.label);
                return entry&&entry[3]===n.spriteHash?entry[name==='GetCategory'?0:1]:null;
            }
            if(name==='SetCategoryAndLabel'){
                c.category=a;c.label=b;
                return resolve(n,null,true);
            }
            return resolve(n,n.spriteHash,n.spriteHash==null);
        }
        switch(name){
            case 'get_spriteLibraryAsset':return c.asset;
            case 'set_spriteLibraryAsset':c.asset=a;break;
            case 'HasOverride':return +!!find(c.overrides,a,b);
            case 'RemoveOverride':
                c.overrides=c.overrides.filter(e=>e[0]!==a||b!==undefined&&e[1]!==b);
                break;
            case 'AddOverride':{
                const rows=a?.$type===asset?a.entries.filter(e=>e[0]===b&&(d===undefined||d===e[1])):
                    [[b,d,a?a.index:-1,lookup(c,b,d)?.[3]??null]];
                for(const row of rows){
                    const prior=find(c.overrides,row[0],row[1]);
                    if(prior)prior[2]=row[2];
                    else c.overrides.push(row.slice());
                }
                break;
            }
        }
        refresh(n);
    }
    return {attach,clone,refresh,resolve,call};
}
