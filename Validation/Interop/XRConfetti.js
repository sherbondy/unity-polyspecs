// Drive only ParticleSystem.Simulate in the locally installed demo.
// Compare mesh counts and lifetime at the same ten instants as BakeMesh.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let phase=0,systems;
    const check=(yes,which)=>{if(!yes)throw Error("Particle demo "+which+" at "+phase)};
    return (s,submit,entries)=>{
        if(s.time.frameCount<4||phase>10)return;
        if(!systems){
            systems=s.nodes.filter(n=>n.fx?.cfg?.models?.length&&s.active(n));
            check(systems.length===2,"emitters "+systems.length);
        }
        for(const node of systems){
            const f=node.fx;
            if(phase){
                const count=phase===10?50:100;
                check(f.items.length===count,'capacity '+f.items.length);
                const life=f.items[0].life-f.items[0].age;
                check(Math.abs(life-(phase<=5?5-.02*phase:phase<10?9.9-phase:4.9))<.00003,'remaining '+life);
                let vertices=0,indices=0;
                if(entries){
                    for(const item of entries[node.id].batches.values())if(item.visual.enabled){
                        vertices+=item.builder.getVerticesCount();
                        indices+=item.visual.mesh.getIndexBuffer().length;
                    }
                }else{
                    for(const data of s.particles.geometry(node).values()){
                        vertices+=data.vertices.length/12;indices+=data.indices.length;
                    }
                }
                check(vertices===121*count&&indices===600*count,'geometry '+vertices+' / '+indices);
            }
            if(phase<10)s.call('ParticleSystem','Simulate',f.c,[phase<5?.02:1,false,phase===0,false]);
            else s.call('ParticleSystem','Clear',f.c,[false]);
        }
        if(++phase===11)print('[PolySpecs] Two particle systems, 12100 to 6050 vertices each and lifetime PASS');
    };
})();
