// Lens Studio test only. Usual physical input adapters stay untouched.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    const depths=[.22,.12,.08,.05,.02,0,-.01,.05,.1,.2];
    function check(value,what){if(!value)throw Error("FAIL XRI reader "+what)}
    return (s,submit)=>{
        if(done||++frame<4)return;
        const probes=s.find("Probes").scripts;
        const observer=probes.find(x=>x.$type.endsWith("PokeDataProbe"));
        const reader=probes.find(x=>x.$type.endsWith("ReaderProbe"));
        const step=(frame-4)>>1;
        if(step<2*depths.length){
            const dest=step<depths.length?observer.pad:observer.key;
            const p=s.world(dest.$node).p,z=p.z-depths[step%depths.length];
            const joints=Array(182).fill(0);
            joints.splice(70,7,p.x,p.y,z,0,0,0,1);
            submit({slot:2,x:.5,y:.5,held:false,strength:.7,ray:[0,0,-2,0,1,0],joints,mask:1<<10});
            submit({slot:1,x:.5,y:.5,held:false,strength:.3,ray:[0,0,-2,0,1,0]});
            return;
        }
        done=true;
        check(reader.pressed&&reader.released&&reader.delayed&&reader.delegated&&reader.manual,"button and value");
        check(Math.abs(reader.directValue-.7)<.001&&Math.abs(reader.linkedValue-.3)<.001,"two hands");
        check(observer.peak>.95&&observer.pressed&&observer.cleared&&!observer.other,"pad enter press exit");
        check(observer.keyPeak>.95&&observer.keyPressed,"key filter");
        print("[PolySpecs] XRI readers and per-target pressure PASS");
    };
})();
