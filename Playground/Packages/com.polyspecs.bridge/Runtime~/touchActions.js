// A touch binding may observe several state changes in a single update.
// Observe raw records in event order. Other devices, composites and timed
// interactions stay on the regular action sampling path.
function polyTouchActions(M,S,pipeline,phases,control,read,magnitude){
    const subscriptions=new Map();
    function add(action){
        subscriptions.delete(action);
        const b=action.bindings[0];
        if(action.bindings.length!==1||action.interaction||action.processors||b.interaction||b.processors)return;
        const match=b.path?.match(/^<touchscreen>\/touch(\*|[0-9])(?:\/(.+))?$/i);
        if(!match)return;
        const field=match[2]?.toLowerCase();
        const byIndex=[];
        for(const path of pipeline.expand(b.path)){
            const c=control(path,action);
            byIndex[Number(c.name[5])]={c,interactions:[],value:field?read(c,action):null};
        }
        subscriptions.set(action,{field,byIndex});
    }
    function changed(index){
        if(!subscriptions.size)return;
        for(const [a,{field,byIndex}] of Array.from(subscriptions)){
            if(!a.enabled)continue;
            const entry=byIndex[index];
            if(!entry)continue;
            const current=read(entry.c,a);
            if(!field){phases.touch(a,entry.c,current);continue}
            if(phases.equal(current,entry.value))continue;
            entry.value=current;
            let best=entry,power=magnitude(current);
            if(a.kind!==2){
                for(const other of byIndex)if(other&&other!==entry){
                    const p=magnitude(other.value);
                    if(p>power||p===power&&p>0&&other===a.driving){best=other;power=p}
                }
                if(best!==entry&&a.driving===best)continue;
            }
            phases.advance(a,{entry:best,used:best.c,strength:power,value:best.value,raw:best.value});
        }
    }
    return {add,changed,remove:a=>subscriptions.delete(a),has:a=>subscriptions.has(a)};
}
