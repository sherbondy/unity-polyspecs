// A touch binding may observe several state changes in a single update.
// Observe raw records in event order. Other devices, composites and timed
// interactions stay on the regular action sampling path.
function polyTouchActions(M,S,pipeline,phases,control,read,magnitude){
    const subscriptions=new Map(),mixed=new Set();
    function add(action){
        subscriptions.delete(action);mixed.delete(action);
        if(action.bindings.some(b=>b.part&&/^<touchscreen>\//i.test(b.path)))mixed.add(action);
        const b=action.bindings[0];
        if(action.bindings.length!==1||action.interaction||action.processors||b.interaction||b.processors)return;
        const match=b.path?.match(/^<touchscreen>\/touch(\*|[0-9])(?:\/(.+))?$/i);
        if(!match)return;
        const field=match[2]?.toLowerCase();
        const entries=[];
        if(S.actions?.bindings&&!S.actions.bindings.accepts(action,b))return;
        for(const path of pipeline.expand(b.path,action)){
            const c=control(path,action);
            entries.push({c,index:Number(c.name[5]),interactions:[],value:field?read(c,action):null});
        }
        subscriptions.set(action,{field,entries});
    }
    function changed(index,device){
        // Devices in the low-level queue already step on every packet.
        // A plain panel still needs one composite read per touch transition,
        // including a press and release submitted within a single update.
        if(mixed.size&&!S.actions?.events)for(const a of Array.from(mixed)){
            if(!a.enabled)continue;
            if(!a.plan)a.plan=pipeline.compile(a);
            // A delta or tap-count reset at the beginning of an update
            // must not sample a future mouse position for a composite
            // that only observes press, identity and position.
            if(a.plan.some(e=>e.composite?.custom?.h&&e.parts.some(p=>{
                const c=p.c;
                if(c.device!=='touchscreen'||(c.sourceDevice||null)!==(device||null))return false;
                if(/^touch[0-9]/.test(c.name)&&+c.name[5]!==index)return false;
                return !phases.equal(p.previous,read(c,a));
            })))phases.step(a);
        }
        if(!subscriptions.size)return;
        for(const [a,{field,entries}] of Array.from(subscriptions)){
            if(!a.enabled)continue;
            const entry=entries.find(e=>e.index===index&&(e.c.sourceDevice||null)===(device||null));
            if(!entry||S.actions?.events?.suppressed(entry.c))continue;
            const current=read(entry.c,a);
            if(!field){phases.touch(a,entry.c,current);continue}
            if(phases.equal(current,entry.value))continue;
            entry.value=current;
            let best=entry,power=magnitude(current);
            if(a.kind!==2){
                for(const other of entries)if(other!==entry){
                    const p=magnitude(other.value);
                    if(p>power||p===power&&p>0&&other===a.driving){best=other;power=p}
                }
                if(best!==entry&&a.driving===best)continue;
            }
            phases.advance(a,{entry:best,used:best.c,strength:power,value:best.value,raw:best.value});
        }
    }
    return {add,changed,remove(a){mixed.delete(a);subscriptions.delete(a)},has:a=>subscriptions.has(a)};
}
