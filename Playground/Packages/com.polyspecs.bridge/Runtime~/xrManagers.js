// Interaction managers are scoped to a running scene set. Preserve explicit
// references, isolate concurrent managers, and defer registration for inactive
// objects, prefabs and projects with manual manager settings.
function polyXRManagers(S,live,release){
    const flags=S.doc.xr?.registration||{};
    const managers=new Set(),members=new Set();
    const kinds=['pointer','target','interactionGroup','snapVolume'];
    const valid=m=>m&&!m.$dead&&!m.$node.dead&&!m.$retiring&&!m.$node.retiring;
    let primary=null;
    function add(n,enabled){
        const m=n.manager=S.attach(n,'XR.Interaction.Toolkit.XRInteractionManager');
        m.$enabled=enabled;
        managers.add(m);
    }
    function hydrate(n,remap){
        for(const k of kinds){
            const c=n[k];
            if(!c)continue;
            const id=c.config?.manager;
            c.boundManager=S.map[remap?.[id]||id]?.manager||null;
            members.add(c);
        }
    }
    function current(){
        if(!live(primary))primary=Array.from(managers).find(live)||null;
        return primary;
    }
    function resolve(x,create=true){
        if(valid(x?.boundManager))return x.boundManager;
        if(!live(x))return null;
        if(flags.manual)return null;
        let m=current();
        if(!m&&create&&flags.create!==false){
            const n=S.makeNode({name:'XRInteractionManager',manager:true});
            S.scenes?.keep(n);primary=m=n.manager;
        }
        if(m)x.boundManager=m;
        return m;
    }
    function registered(c,m){return !!(live(c)&&live(m)&&members.has(c)&&resolve(c,false)===m&&(!flags.single||m===current()))}
    function ready(c){
        const m=resolve(c);
        return registered(c,m);
    }
    function paired(p,x){
        const m=resolve(p);
        return !!m&&registered(p,m)&&registered(x,m);
    }
    function activate(n){
        if(n.manager&&flags.single&&current()===n.manager&&!n.parent)S.scenes?.keep(n);
        for(const k of kinds)if(n[k]&&live(n[k]))resolve(n[k]);
    }
    function reassign(c,m){
        if(c.boundManager===m)return;
        if(valid(c.boundManager)&&live(c))release(c.$node,c);
        c.boundManager=m||null;
    }
    function disabled(m,dead=false){
        if(primary===m)primary=null;
        for(const x of Array.from(members))if(x.boundManager===m){
            release(x.$node,x);
            if(dead&&x.boundManager===m)x.boundManager=null;
        }
        if(dead)managers.delete(m);
    }
    function dispose(n){
        if(n.manager)disabled(n.manager,true);
        for(const k of kinds)if(n[k])members.delete(n[k]);
    }
    function detach(x){
        if(x.$node.manager===x){
            disabled(x,true);
            x.$node.manager=null;
        }
        members.delete(x);
    }
    const lists={GetRegisteredInteractionGroups:'interactionGroup',GetRegisteredInteractors:'pointer',
        GetRegisteredInteractables:'target',GetRegisteredSnapVolumes:'snapVolume'};
    function supports(name){return !!lists[name]||name==='IsRegistered'||name==='TryGetInteractableForCollider'}
    function call(name,m,args){
        const [a,b,c]=args;
        if(name==='IsRegistered')return +registered(a,m);
        if(name==='TryGetInteractableForCollider'){
            const volume=registered(a?.snapVolume,m)?a.snapVolume:null;
            let item=volume?.interactable||null;
            if(!item&&a)for(const t of members)if(t.colliders?.includes(a)&&registered(t,m)){item=t;break}
            if(c)S.write(c,volume);
            if(!registered(item,m))item=null;
            S.write(b,item);return +!!item;
        }
        if(!a)throw S.exception('Missing results list','System.ArgumentNullException');
        a.length=0;
        const kind=lists[name];
        for(const t of members)if(t.$node[kind]===t&&registered(t,m))a.push(t);
    }
    return {add,activate,hydrate,resolve,registered,ready,paired,reassign,disabled,dispose,detach,supports,call};
}
