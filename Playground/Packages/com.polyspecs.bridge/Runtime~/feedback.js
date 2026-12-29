// Optional XRI feedback streams. Publish once per input tick, after group
// arbitration. Multiple fingertips on one target compete by depth.
function polyXRFeedback(M,S){
    const {v,copy,sub,add,scale,clamp}=M;
    const tracking=new Map(),regions=new Set(),strengths=new Set();
    const supported=new Set(['get_pokeStateData','GetPokeStateDataForTarget','get_selectionRegion','GetInteractionStrength',
        'get_largestInteractionStrength','IsPokeInteractingWithUI','IsPokeSelectingWithUI','TryGetPokeStateDataForInteractor']);
    const handles=(type,name)=>supported.has(name)||type.endsWith('.PokeStateData');
    function data(target=null,point=v(),aligned=v(),normal=v(),strength=0,pressed=false){
        return {$type:'XR.Interaction.Toolkit.Filtering.PokeStateData',$struct:true,
            target,pokeInteractionPoint:copy(point),axisAlignedPokeInteractionPoint:copy(aligned),
            axisNormal:copy(normal),interactionStrength:strength,meetsRequirements:+pressed};
    }
    function contact(x,tip,axis,origin,distance,depth,armed,pressed,depthOffset=x.filter.offset){
        const amount=armed?clamp(distance/Math.max(.00001,depth)):1;
        const offset=amount<1&&!pressed?depthOffset||0:0;
        const position=add(origin,scale(axis,clamp(amount*depth+offset,0,depth)));
        return data(S.component(x.$node,'Transform'),tip,position,axis,1-amount,pressed);
    }
    const dead=x=>x?.$node?.dead;
    function stream(provider,target){
        let group=tracking.get(provider);
        if(!group)tracking.set(provider,group=new Map());
        if(!group.has(target))group.set(target,S.reactive.variable(data()));
        return group.get(target);
    }
    function strength(x,p){
        return x.inputStrengths?.get(p)??rawStrength(x,p);
    }
    function rawStrength(x,p){
        if(!p||!x)return 0;
        const held=p.selected===x||p.cells?.has(x);
        if(!held&&p.hovered!==x&&!p.visitors?.has(x))return 0;
        if(p.config.inputInteractor){
            if(p.selectInput&&S.readers)return S.readers.read(p.selectInput,'ReadValue');
            return S.spatial.slots[p.config.source]?.Strength??+!!held;
        }
        if(held)return 1;
        if(p.config.inputInteractor===false||p.config.socket)return 0;
        if(p.pokeSample&&p.config.nativePoke)return p.pokeSample.interactionStrength;
        return S.spatial.slots[p.config.source]?.Strength||0;
    }
    function uiSample(slot){
        const hit=slot?.direct&&slot.hit;
        if(!hit)return null;
        const depth=slot.owner?.config.depth||.035;
        const d=clamp(hit.signed,0,depth),target=hit.n;
        const pos=sub(hit.point,scale(hit.normal,hit.signed));
        const aligned=sub(hit.point,scale(hit.normal,d));
        return data(S.component(target,'Transform'),pos,aligned,scale(hit.normal,-1),1-d/depth,slot.poke);
    }
    function parentOf(parent,n){
        for(let item=n;item;item=S.map[item.parent])if(item===parent)return true;
        return false;
    }
    function update(pointers,targets,filters){
        // One evaluation per active pair. Accessors and the largest-value
        // signal read the same result even for stateful managed filters.
        if(filters&&targets)for(const x of targets){
            x.inputStrengths?.clear();
            if(!x.filterLists?.interactionStrength?.items.length)continue;
            const values=x.inputStrengths||(x.inputStrengths=new Map());
            for(const list of [x.selectors,x.hovers])for(const p of list.slice()){
                if(!values.has(p))values.set(p,filters.test(x,'interactionStrength',p,x,rawStrength(x,p)));
            }
        }
        for(const c of regions){
            if(dead(c)){regions.delete(c);continue}
            S.reactive.set(c.selectionRegion,c.selected?(c.near?1:2):0);
        }
        for(const x of strengths){
            if(dead(x)){strengths.delete(x);continue}
            let high=0;
            if(x.$node.pointer===x){
                for(const target of targets||[])high=Math.max(high,strength(target,x));
            }else for(const p of pointers)high=Math.max(high,strength(x,p));
            S.reactive.set(x.largestInteractionStrength,high);
        }
        if(!tracking.size)return;
        const samples=[];
        for(const slot of S.ui?.slots||[]){
            const event=uiSample(slot);
            if(!event)continue;
            let n=event.target.$node;
            while(n&&!n.raycaster)n=S.map[n.parent];
            samples.push({caster:n?.raycaster,pointer:slot.owner,event});
        }
        for(const p of pointers)if(p.config.nativePoke&&p.hovered&&p.pokeSample&&p.pokeSample.target?.$node===p.hovered.$node)
            samples.push({caster:p.hovered.provider,pointer:p,event:p.pokeSample});
        for(const [owner,group] of tracking){
            if(dead(owner)){tracking.delete(owner);continue}
            for(const [target,signal] of group){
                if(dead(target)){group.delete(target);continue}
                let best=null;
                if(owner.$enabled&&S.active(owner.$node))for(const sample of samples){
                    if(owner!==sample.caster&&owner!==sample.pointer)continue;
                    const item=sample.event;
                    if(target&&!parentOf(target.$node,item.target.$node))continue;
                    if(!best||item.interactionStrength>best.interactionStrength)best=item;
                }
                if(best||signal.Value.target)S.reactive.set(signal,best||data());
            }
        }
    }
    function call(type,name,x,args){
        const [a,b]=args;
        if(name==='get_pokeStateData'||name==='GetPokeStateDataForTarget'){
            const service='XR.Interaction.Toolkit.Filtering.'+(name==='get_pokeStateData'?'IPokeStateDataProvider':'IMultiPokeStateDataProvider');
            const method=S.serviceMethod(service,x,name);
            if(method!=null)return S.run(method,[x,...args]);
        }
        switch(name){
            case 'get_pokeStateData':return stream(x,null);
            case 'GetPokeStateDataForTarget':return stream(x,a);
            case 'get_selectionRegion':
                if(!x.selectionRegion){regions.add(x);x.selectionRegion=S.reactive.variable(x.selected?(x.near?1:2):0)}
                return x.selectionRegion;
            case 'GetInteractionStrength':return x.$node.pointer===x?strength(a,x):strength(x,a);
            case 'get_largestInteractionStrength':
                if(!x.largestInteractionStrength){strengths.add(x);x.largestInteractionStrength=S.reactive.variable(0)}
                return x.largestInteractionStrength;
            case 'IsPokeInteractingWithUI':case 'IsPokeSelectingWithUI':case 'TryGetPokeStateDataForInteractor':{
                const slot=S.ui?.slots[a?.config.source],event=slot?.owner===a?uiSample(slot):null;
                if(name==='TryGetPokeStateDataForInteractor')S.write(b,event||data());
                return name==='IsPokeSelectingWithUI'?+!!event?.meetsRequirements:+!!event;
            }
            case 'Equals':return +!!(a&&x.target===a.target&&x.interactionStrength===a.interactionStrength&&
                x.meetsRequirements===a.meetsRequirements&&['axisNormal','pokeInteractionPoint','axisAlignedPokeInteractionPoint'].every(k=>
                    M.len(sub(x[k],a[k]))<1e-6));
        }
        const key=name.slice(4);
        if(name.startsWith('set_')){x[key]=copy(a);return}
        return copy(x[key]??data()[key]);
    }
    return {handles,call,contact,update,strength};
}
