// IXRFilterList has two views while Process is on the stack. The current
// pass sees its snapshot. Queries include pending adds and removes. Nested
// passes share the same snapshot until the outermost call returns.
function polyXRFilters(S,live,poke){
    const ns='XR.Interaction.Toolkit.Filtering.';
    const contracts={hover:ns+'IXRHoverFilter',select:ns+'IXRSelectFilter',interactionStrength:ns+'IXRInteractionStrengthFilter'};
    const error=(message,type)=>{throw S.exception(message,'System.'+type+'Exception')};
    const prefix=k=>'starting'+k[0].toUpperCase()+k.slice(1)+'Filters';
    const list=(o,k)=>(o.filterLists??=Object.create(null))[k]??={
        $type:ns+'IXRFilterList`1',kind:k,items:[],depth:0,next:null
    };
    const current=r=>r.next||r.items;
    function change(r){
        return !r.depth?r.items:(r.next??=r.items.slice());
    }
    function add(r,v){
        if(!v||v.$dead||v.$node?.dead)error('Expected a live filter','ArgumentNull');
        if(current(r).includes(v))return;
        const items=change(r);
        const i=r.items.indexOf(v);
        if(i<0){items.push(v);return}
        // Removing and re-adding a member before the flush cancels removal
        // and preserves its original place in the snapshot.
        const at=items.findIndex(x=>!r.items.includes(x)||r.items.indexOf(x)>i);
        items.splice(at<0?items.length:at,0,v);
    }
    function remove(r,v){
        const i=current(r).indexOf(v);
        if(i<0)return 0;
        change(r).splice(i,1);return 1;
    }
    function modify(r,name,[v,i]){
        const values=current(r);
        switch(name){
            case 'get_count':return values.length;
            case 'GetAll':
                if(!v)error('Expected a result list','ArgumentNull');
                v.length=0;for(const item of values)v.push(item);return;
            case 'GetAt':
                if(v<0||v>=values.length)error('Filter index out of range','ArgumentOutOfRange');
                return values[v];
            case 'Add':return add(r,v);
            case 'Remove':return remove(r,v);
            case 'Clear':if(values.length)change(r).length=0;return;
            case 'MoveTo':{
                if(r.next&&(values.length!==r.items.length||values.some((x,i)=>x!==r.items[i])))
                    error('A registration change is pending','InvalidOperation');
                const old=values.indexOf(v);
                if(old===i)return;
                if(i<0||i>values.length-+(old>=0))error('Filter index out of range','ArgumentOutOfRange');
                if(old>=0)values.splice(old,1);
                values.splice(i,0,v);return;
            }
        }
        error('Unknown filter list operation '+name,'NotSupported');
    }
    function register(x,config,remap){
        if(!x||!config)return;
        for(const k in contracts){
            const key=prefix(k);
            if(!config[key])continue;
            const initial=x[key]=config[key].map(item=>S.decode(item,remap));
            for(const item of initial)if(item)add(list(x,k),item);
        }
    }
    function provider(x,f){
        if(!x)return;
        if(x.provider){
            remove(list(x,'select'),x.provider);
            remove(list(x,'interactionStrength'),x.provider);
        }
        x.provider=f;
        if(f){
            add(list(x,'select'),f);
            add(list(x,'interactionStrength'),f);
        }
    }
    function hydrate(n,remap){
        register(n.manager,n.raw,remap);
        register(n.pointer,n.pointer?.config,remap);
        register(n.target,n.target?.config,remap);
        if(n.target?.provider)provider(n.target,n.target.provider);
    }
    function invoke(v,k,name,p,x,value){
        if(v.$dead||v.$node?.dead)return name==='get_canProcess'?0:1;
        if(v.$node?.pokeProvider===v){
            if(name==='get_canProcess')return +live(v);
            if(!p?.config.nativePoke)return value??1;
            if(k==='interactionStrength')return Math.max(value,p.pokeSample?.target?.$node===x.$node?p.pokeSample.interactionStrength:0);
            return poke(v,p,x);
        }
        const id=S.serviceMethod(contracts[k],v,name);
        if(id==null)error('No '+contracts[k]+'.'+name+' on '+v.$type,'MissingMethod');
        return S.run(id,name==='get_canProcess'?[v]:value===undefined?[v,p,x]:[v,p,x,value]);
    }
    function test(o,k,p,x,value){
        const r=o?.filterLists?.[k];
        if(!r?.items.length)return value??1;
        r.depth++;
        try{
            for(const v of r.items){
                if(!S.truth(invoke(v,k,'get_canProcess')))continue;
                const result=invoke(v,k,'Process',p,x,value);
                if(k==='interactionStrength')value=result;
                else if(!S.truth(result))return 0;
            }
            return value??1;
        }finally{
            if(--r.depth===0&&r.next){r.items=r.next;r.next=null}
        }
    }
    function handles(t,name){
        return t.startsWith(ns+'IXRFilterList')||
            /^(get_|set_|Process)(starting(Hover|Select|InteractionStrength)|hover|select|interactionStrength|Hover|Select|InteractionStrength)Filters$/.test(name)||
            (name==='Process'||name==='get_canProcess')&&t.startsWith(ns)&&
             ['XRPokeFilter','IXRPokeFilter','IXRHoverFilter','IXRSelectFilter','IXRInteractionStrengthFilter'].includes(t.slice(ns.length));
    }
    function call(t,name,o,args){
        if(t.startsWith(ns+'IXRFilterList'))return modify(o,name,args);
        if(name==='Process'||name==='get_canProcess'){
            const k=t===contracts.hover?'hover':t===contracts.interactionStrength||args.length===3?'interactionStrength':'select';
            if(o.$node?.pokeProvider===o&&args.length===3){
                const s=S.feedback?.call(t,'get_pokeStateData',o,[])?.Value;
                return Math.max(args[2],args[0]?.config?.nativePoke?s?.interactionStrength||0:0);
            }
            return invoke(o,k,name,...args);
        }
        const prop=name.slice(4),k=name.includes('Hover')||name.includes('hover')?'hover':
            name.includes('Select')||name.includes('select')?'select':'interactionStrength';
        if(name.startsWith('Process')){
            const p=o.$node.pointer===o?o:args[0],x=o.$node.target===o?o:args[o.$node.manager===o?1:0];
            return test(o,k,p,x,k==='interactionStrength'?args[1]:undefined);
        }
        if(name.startsWith('set_')){o[prop]=args[0];return}
        if(prop.startsWith('starting'))return Object.prototype.hasOwnProperty.call(o,prop)?o[prop]:(o[prop]=[]);
        return list(o,k);
    }
    return {hydrate,provider,test,handles,call};
}
