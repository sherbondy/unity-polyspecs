// Structure-of-arrays views are created on first access and kept for the
// duration of a single main-thread job. Custom channels live on the particle
// itself, so deaths, reordering and ring-buffer reuse do not mix particles.
function polyParticleJobs(M,S){
    const {v,q,ar,axes,copy,add,sub,unit,color,clamp}=M;
    const prefix='ParticleSystemJobs.';
    function expose(ctx,key){
        if(!ctx?.live)throw S.exception('Particle data outside the job');
        if(key==='count')return ctx.items.length;
        if(ctx.views[key])return copy(ctx.views[key]);
        const data=ctx.items;
        function column(read,write,stride=4){
            const xs=data.map(read);
            const buffer=S.buffers.borrow(xs,stride);
            ctx.columns.push({buffer,xs,write});
            return buffer;
        }
        function triple(a,b,c){
            return {$type:prefix+'ParticleSystemNativeArray3',$struct:true,x:a,y:b,z:c};
        }
        let result;
        switch(key){
            case 'positions':case 'velocities':{
                const position=key==='positions',k=position?'p':'velocity';
                result=triple(...axes.slice(0,3).map(axis=>column(p=>p[k][axis],(p,value)=>{
                    if(!position&&p.total)p.total[axis]+=value-p.velocity[axis];
                    p[k][axis]=value;
                    if(!position)p.d=unit(p.velocity);
                })));
                break;
            }
            case 'axisOfRotations':
                result=triple(...axes.slice(0,3).map(axis=>column(p=>p.axis?.[axis]??0,(p,x)=>{
                    (p.axis??=v())[axis]=x;
                })));break;
            case 'sizes':
                result=triple(...['width','height','depth'].map(name=>column(p=>p[name]??p.width,(p,x)=>{p[name]=x})));
                break;
            case 'rotations':case 'rotationalSpeeds':{
                const fields=key==='rotations'?['spinX','spinY','spin']:['angularX','angularY','angular'];
                result=triple(...fields.map(name=>column(p=>p[name]||0,(p,x)=>{p[name]=x})));
                break;
            }
            case 'customData1':case 'customData2':{
                result={$type:prefix+'ParticleSystemNativeArray4',$struct:true};
                for(const axis of axes)result[axis]=column(p=>p[key]?.[axis]??0,(p,value)=>{
                    if(p[key]||value)(p[key]??=q(0,0,0,0))[axis]=value;
                });
                break;
            }
            case 'startColors':
                result=column(p=>color(...ar(p.base).map(t=>Math.round(clamp(t)*255))),
                    (p,c)=>{p.base=color(...ar(c).map(t=>t/255))});break;
            case 'randomSeeds':
                result=column(p=>p.seed??(p.k*4294967296>>>0),(p,x)=>{p.seed=x>>>0;p.k=p.seed/4294967296});break;
            case 'meshIndices':
                result=column(p=>p.meshIndex??0,(p,x)=>{p.meshIndex=x});break;
            case 'inverseStartLifetimes':
                result=column(p=>1/p.life,(p,x)=>{if(x>0){p.age=p.age/(p.life*x);p.life=1/x}else if(x===0)p.life=Infinity});break;
            case 'aliveTimePercent':
                result=column(p=>100*p.age/p.life,(p,x)=>{p.age=p.life===Infinity?0:p.life*x/100});break;
            default:throw Error('Unknown particle job channel '+key);
        }
        ctx.views[key]=result;
        return copy(result);
    }
    function member(type,name,x,args){
        if(type===prefix+'ParticleSystemJobData')return expose(x.context,name.slice(4));
        const [index,value]=args;
        const width=type.endsWith('4')?4:3;
        if(name==='get_Item')return M.vec(axes.slice(0,width).map(k=>S.buffers.call(x[k].$type,'get_Item',x[k],[index])));
        for(let i=0;i<width;i++){
            const k=axes[i];
            S.buffers.call(x[k].$type,'set_Item',x[k],[index,value[k]]);
        }
    }
    function run(kind,name,id,args){
        const [source,system,width]=args;
        const job=M.copy(S.get(source));
        const items=system?.$node?.fx?.items;
        if(!items)throw S.exception('A particle job requires a ParticleSystem');
        if(kind!=='IJobParticleSystem'&&!(width>0))throw S.exception('Expected a positive particle batch size');
        const releases=S.jobs.enter(job);
        const ctx={$type:'$particleWork',items,columns:[],live:true,views:Object.create(null)};
        const data={$type:prefix+'ParticleSystemJobData',$struct:true,context:ctx};
        try{
            if(kind==='IJobParticleSystem')S.jobs.execute(id,[job,data]);
            else{
                const batch=kind==='IJobParticleSystemParallelForBatch';
                for(let i=0;i<items.length;i+=batch?width:1)
                    S.jobs.execute(id,batch?[job,data,i,Math.min(items.length-i,width)]:[job,data,i]);
            }
            for(const {buffer,xs,write} of ctx.columns)if(buffer.block.dirty)
                for(let i=0;i<items.length;i++)write(items[i],xs[i]);
        }finally{
            ctx.live=false;
            for(const {buffer} of ctx.columns){buffer.block.live=false;buffer.block.data=null}
            ctx.views=null;ctx.columns=null;ctx.items=null;
            S.jobs.finish(releases);
        }
        return S.jobs.done();
    }
    return {run,member};
}
