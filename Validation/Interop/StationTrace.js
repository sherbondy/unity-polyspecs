// External replay for the original XR Interaction Toolkit Examples.
// Supply poses through the tracking input only. Never set a game transform,
// force a selection, invoke a listener or advance the example's state.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const M=polyMath(),intervals=[],samples=[],step={frameDelta:1/30};
    let program,previous,complete=false,index=0,elapsed=0,checks=0;
    function make(s){
        if(!s.physics.world3D)throw Error('The station requires native PhysX');
        // Express the generated hand input in the launch camera's axes.
        // Millimetres keep the trace compact. Hardware tracking is separate.
        const timeline=[],units=s.doc.scale*10;
        const origin=M.vec(s.doc.origin),view=M.inv(M.vec(s.doc.rotation));
        const offset=M.scale(M.vec(s.doc.offset),1000);
        const mm=value=>Math.round(value);
        const record=(slot,point,held,angle)=>{
            const delta=M.sub(M.vec(point),origin);
            const p=M.add(offset,M.scale(M.rotate(view,delta),units));
            samples.push([intervals.length,slot,mm(p.x),mm(p.y),mm(p.z),+held,mm(angle*180/Math.PI)]);
        };
        const phase=(count,tick)=>timeline.push({count,tick});
        const frame=(count,tick)=>phase(count,tick);
        const check=(label,test,value)=>{
            if(!test)throw Error('Station '+station+' '+label+' failed after '+intervals.length+' frames');
            ++checks;
            print('[PolySpecs] Station check '+JSON.stringify([station,checks,intervals.length,label,value]));
        };
        const find=name=>{
            const n=s.find(name);
            if(!n)throw Error('Missing '+name);
            return n;
        };
        const plus=(a,b)=>a.map((x,i)=>x+b[i]);
        const mix=(a,b,t)=>a.map((x,i)=>x+t*(b[i]-x));
        const vector=v=>[v.x,v.y,v.z];
        const loc=n=>vector(s.world(n).p);
        const pt=(n,x,y,z)=>{
            const w=s.world(n);
            return vector(M.add(w.p,M.rotate(w.q,M.v(x,y,z))));
        };
        const distance=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]));
        const selected=(n,side=2)=>n.target.selectors.some(p=>p.config.source===side);
        const pose=(slot,a,held=false,side=false,angle=0)=>{
            record(slot,a,held,angle);
            const [x,y,z]=a;
            const ray=side?[x+.2,y,z,-1,0,0]:[x,y,z-.2,0,0,1];
            const rotation=[Math.sin(angle/2),0,0,Math.cos(angle/2)];
            const joints=[];
            for(let j=0;j<26;j++){
                const offset=j<2?-.11:.02*((j-2)%5-3);
                joints.push(x,y,z+offset,...rotation);
            }
            s.spatial.update({slot,x:.5,y:.5,id:0,held,mode:1,ray,point:a,rotation,
                strength:+held,joints,mask:67108863,estimated:2});
        };
        frame(4,()=>{});
        // ACTIONS
        return timeline;
    }
    return function(s){
        if(complete)return step;
        const now=Number(getRealTimeNanos());
        if(previous!=null)intervals.push(Math.round((now-previous)/1000));
        previous=now;
        if(!program)program=make(s);
        if(index<program.length){
            const stage=program[index];
            const stop=stage.tick(elapsed,stage.count);
            if(++elapsed===stage.count||stop===true){elapsed=0;++index}
            return step;
        }
        complete=true;
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        for(let start=0;start<samples.length;start+=20)
            print('[PolySpecs] Station input '+start+' '+JSON.stringify(samples.slice(start,start+20)));
        for(let start=0;start<intervals.length;start+=70)
            print('[PolySpecs] Station intervals '+start+' '+JSON.stringify(intervals.slice(start,start+70)));
        print('[PolySpecs] Station '+station+' | '+checks+' checks, '+intervals.length+' frames PASS');
        return step;
    };
})();
