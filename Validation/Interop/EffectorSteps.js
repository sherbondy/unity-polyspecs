// Each update advances precisely one physics step. This checks simulation
// accuracy. Measure interactive throughput separately with an uncapped clock.
function polyExtension(topic,payload){
    if(topic!=='effector.result')return;
    if(payload!=='10'||polyExtension.checked)throw Error('Effector checks '+payload+'/10');
    polyExtension.checked=true;
    print('[PolySpecs] Effector checks 10/10 PASS');
}
polyExtension.beforeTick=(function(){
    const names=['Wind','Pull','Push','Excluded','Float','Dry','Partly submerged','Bob',
        'Parcel','Jumper','Falling','Conveyor wheel','Offset','Stream'];
    let step=0,nodes;
    return function(s){
        if(step>60)return;
        const counts=s.physics.planar.steps;
        if(counts.native!==step||counts.script!==0)throw Error('Effector solver changed at step '+step);
        if(step===0){
            nodes=names.map(n=>s.find(n));
            print('[PolySpecs] Effector bodies | '+JSON.stringify(names));
        }else{
            const samples=nodes.map(n=>{
                const {p,q}=s.world(n),b=n.body;
                return [p.x,p.y,2*Math.atan2(q.z,q.w)*180/Math.PI,b.velocity.x,b.velocity.y,
                    b.angular.z*180/Math.PI,b.totalForce?.x??0,b.totalForce?.y??0,b.totalTorque??0];
            });
            // Two short records per tick fit in the Simulator log.
            for(let i=0;i<2;i++){
                const data=samples.slice(i*7,i*7+7).map(row=>row.map(n=>Math.round(n*1e6)));
                print('[PolySpecs] Effector points | '+step+' '+i+' '+JSON.stringify(data));
            }
        }
        if(step===60){
            if(!polyExtension.checked)throw Error('Missing C# effector checks');
            print('[PolySpecs] 60 native effector steps, 840 poses PASS');
        }
        step++;
        return {frameDelta:step===1?.0001:.02};
    };
})();
