// Transforms live in scene space. Copies of a TransformAccessArray share
// the same owner until disposal. Each worker gets a short-lived view into
// a single transform, retaining the original input index.
function polyTransformJobs(M,S){
    const arrayType='Jobs.TransformAccessArray',accessType='Jobs.TransformAccess';
    const ids=new Map();
    const fail=message=>{throw S.exception(message)};
    function identity(transform,id){
        if((transform?.$type==='Transform'||transform?.$type==='RectTransform')&&!transform.$node.dead){
            ids.set(id,transform.$node.id);
            transform.$node.transformId=id;
        }
    }
    function normalize(item){
        if(typeof item==='number')item=S.component(S.map[ids.get(item)],'Transform');
        if(!item||item.$node?.dead)return null;
        if(item.$type!=='Transform'&&item.$type!=='RectTransform')fail('Expected Transform');
        return item;
    }
    function size(n){
        if(!Number.isInteger(n)||n<0||n>1000000)fail('Invalid TransformAccessArray capacity');
        return n;
    }
    function create(input,jobs){
        if(jobs!==undefined&&jobs!==-1&&!(jobs>0))fail('Use -1 or a positive desired job count');
        const initial=Array.isArray(input);
        const capacity=size(initial?input.length:input);
        return {$type:arrayType,$struct:true,store:{items:initial?input.map(normalize):[],capacity}};
    }
    function storage(array){
        const store=S.get(array)?.store;
        if(!store?.items)fail('TransformAccessArray is uninitialized or disposed');
        return store;
    }
    function array(name,self,args){
        const [a,b,c]=args;
        if(name==='.ctor'){
            const value=create(a,b);
            if(self?.$ref)S.write(self,value);
            return value;
        }
        if(name==='Allocate'){S.write(c,create(a,b));return}
        if(name==='get_isCreated')return +!!S.get(self)?.store?.items;
        const data=storage(self),list=data.items;
        if(name==='get_length')return list.length;
        if(name==='get_capacity')return data.capacity;
        if(data.locked)fail('A transform job cannot modify the array while iterating');
        switch(name){
            case 'Dispose':data.items=null;return;
            case 'set_capacity':
                if(size(a)<list.length)fail('Capacity must fit all transforms');
                data.capacity=a;return;
            case 'SetTransforms':
                if(!Array.isArray(a))fail('Expected a Transform array');
                size(a.length);
                data.items=a.map(normalize);
                if(a.length>data.capacity)data.capacity=Math.min(1000000,2*a.length);
                return;
            case 'Add':
                size(list.length+1);
                list.push(normalize(a));
                if(list.length>data.capacity)data.capacity=Math.min(1000000,list.length*2);
                return;
        }
        if(!Number.isInteger(a)||a<0||a>=list.length)fail('TransformAccessArray index out of range');
        switch(name){
            case 'get_Item':return normalize(list[a]);
            case 'set_Item':list[a]=normalize(b);return;
            case 'RemoveAtSwapBack':list[a]=list[list.length-1];list.pop();return;
        }
        throw Error('Unknown TransformAccessArray call '+name);
    }
    function access(name,self,args){
        const item=S.get(self),t=item?.view;
        const transform=t?.live?normalize(t.value):null;
        if(name==='get_isValid')return +!!transform;
        if(!transform)fail('TransformAccess is invalid outside its job or after destruction');
        if(t.readOnly&&(name.startsWith('set_')||name.startsWith('Set')))
            fail('Cannot write a Transform from a read-only job');
        return S.call('Transform',name,transform,args);
    }
    function run(kind,name,id,args){
        const [value,array,batch]=args;
        const scheduled=name.startsWith('Schedule'),readOnly=name.includes('ReadOnly');
        const data=storage(array);
        if(data.locked)fail('TransformAccessArray already in use');
        if(scheduled&&readOnly&&!(batch>0))fail('Expected a positive batch size');
        const job=M.copy(S.get(value)),items=data.items;
        // Unity filters invalid rows from write schedules but visits them on
        // the read-only path so the job itself can inspect isValid.
        const indices=[];
        for(let i=0;i<items.length;i++){
            const t=normalize(items[i]);
            if(readOnly||t)indices.push(i);
        }
        if(!readOnly){
            const depths=new Map();
            function depth(n){
                if(!depths.has(n))depths.set(n,n.parent?1+depth(S.map[n.parent]):0);
                return depths.get(n);
            }
            indices.sort((a,b)=>depth(items[a].$node)-depth(items[b].$node)||a-b);
        }
        const releases=S.jobs.enter(job);
        data.locked=true;
        try{
            for(const i of indices){
                const view={live:true,readOnly,value:items[i]};
                try{S.jobs.execute(id,[job,i,{$type:accessType,$struct:true,view}])}
                finally{view.live=false}
            }
        }finally{data.locked=false;S.jobs.finish(releases)}
        if(scheduled)return S.jobs.done();
    }
    return {identity,array,access,run,forget:n=>ids.delete(n.transformId)};
}
