// The signed build reads the native mesh. Offline replays walk the same
// triangles in the portable stream before upload. Both use Unity's samples.
function polyExtension(topic,data){
    if(topic==='confetti.result'&&data!=='12')throw Error('Confetti script checks '+data);
}
polyExtension.beforeTick=(function(){
    let at=-1,worst=0,contacts=0,states=0,values=0;
    const check=(ok,message)=>{if(!ok)throw Error('Confetti '+message)};
    return (s,send,entries)=>{
        if(s.time.frameCount<2||at>=24)return;
        const node=s.find('Folded paper'),fx=node.fx;
        const call=(f,name,...args)=>s.call('ParticleSystem',name,f.c,args);
        const simulate=(f,dt,restart=false)=>call(f,'Simulate',dt,false,restart,false);
        if(at<0){
            check(node.scripts[0].checks===12&&paperReference.checks===12,'script conditions');
            for(const chart of paperReference.contact){
                const f=s.find(chart.name).fx;
                simulate(f,0,true);
                call(f,'Emit',{position:s.v(0,.118,0),velocity:s.v(1,-1,0)},1);
                for(let i=0;i<chart.frames.length;i++){
                    simulate(f,.04);
                    const p=f.items[0];
                    const got=[f.items.length,p?.p.x,p?.p.y,p?.velocity.x,p?.velocity.y,p?.life-p?.age];
                    const expected=chart.frames[i];
                    for(let j=0;j<got.length;j++){
                        const delta=Math.abs(got[j]-expected[j]);
                        check(delta<.0015,chart.name+' '+i+'/'+j+' '+got[j]+' vs '+expected[j]);
                        contacts=Math.max(contacts,delta);values++;
                    }
                }
                call(f,'Clear',false);
            }
            const record=s.find("World 4").scripts[0],floor=s.find("Floor");
            check(record.messages===1&&record.hits===1,'callback count');
            check(record.target.$node===floor&&record.surface.$node===floor,'collision target');
            // Unity reports the particle center, including the oblique
            // sweep inset. The box face itself is at y=0.
            check(Math.abs(record.point.x-.1084423)<.00001&&Math.abs(record.point.y-.0095577)<.00001&&record.normal.y>.999&&Math.abs(record.velocity.y+1)<.00001,'contact data');
            for(const chart of paperReference.modes){
                const f=s.find(chart.name).fx;
                simulate(f,0,true);
                for(let i=0;i<chart.frames.length;i++){
                    const expected=chart.frames[i];
                    if(expected.emit)call(f,'Emit',{position:s.v(i,0,0),velocity:s.v(0,0,1)},1);
                    simulate(f,.1);
                    check(f.items.length===expected.points.length,chart.name+' '+i+' count '+f.items.length+' vs '+expected.points.length);
                    for(const [id,z,life] of expected.points){
                        const p=f.items.find(p=>p.p.x===id);
                        check(p&&Math.abs(p.p.z-z)<.00001&&Math.abs(p.life-p.age-life)<.00001,chart.name+' '+i+' slot '+id);
                        states++;
                    }
                }
                call(f,'Clear',false);
            }
            at=0;
        }
        const sample=paperReference.samples[at];
        let v,ix,stride;
        if(entries){
            const batch=entries[node.id].batches.values().next().value;
            check(batch.visual.enabled,'native mesh missing');
            const mesh=batch.visual.mesh;
            v=mesh.getVertexDataForAttribute('position');ix=mesh.getIndexBuffer();stride=3;
        }else{
            const data=s.particles.geometry(node).values().next().value;
            v=data.vertices;ix=data.indices;stride=12;
        }
        check(ix.length===sample.indices.length,'index count');
        for(let i=0;i<ix.length;i++)for(let j=0;j<3;j++){
            const expected=sample.vertices[3*sample.indices[i]+j]*(j===2?-1:1);
            const actual=v[ix[i]*stride+j];
            const error=Math.abs(expected-actual);
            check(error<.00004,'position '+at+'/'+i+'/'+j+' '+actual+' vs '+expected);
            worst=Math.max(worst,error);
        }
        if(++at<24)simulate(fx,.04);
        else{
            print('[PolySpecs] Confetti errors '+worst.toFixed(7)+' mesh, '+contacts.toFixed(7)+' motion, '+states+' ring positions');
            print('[PolySpecs] Folded particles, 1728 vertex coordinates and '+values+' collision values PASS');
        }
    };
})();
