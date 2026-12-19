// Read unrounded poses after each selected fixed step. Keep the transfer
// in small binary records so device log truncation fails verification.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let trial,nodes,step=0;
    return function(s){
        if(step>100)return;
        if(!step){
            if(!s.physics.world3D)throw Error('Native physics required');
            nodes=Array.from({length:63},(_,i)=>s.find('Hinge '+i));
            trial=s.find('Rotors').scripts[0];
        }else{
            if(trial.steps!==step||trial.initialized!==nodes.length)
                throw Error('Rotor step '+trial.steps+' expected '+step);
            if(step<=4||step%10===0){
                const poses=new Uint8Array(28*nodes.length),view=new DataView(poses.buffer);
                let offset=0;
                for(const node of nodes){
                    const {p,q}=s.world(node);
                    for(const x of [p.x,p.y,p.z,q.x,q.y,q.z,q.w]){
                        if(!Number.isFinite(x))throw Error('Invalid rotor pose');
                        view.setFloat32(offset,x,true);
                        offset+=4;
                    }
                }
                for(let i=0;i<poses.length;i+=384)
                    print('[PolySpecs] Hinge frames '+step+' '+i+' '+Base64.encode(poses.slice(i,i+384)));
            }
            if(step===100){
                s.apiUsage.emit(value=>print('[PolySpecs] '+value));
                print('[PolySpecs] Hinge frames | 63 bodies, 100 fixed steps PASS');
            }
        }
        step++;
        return {frameDelta:step===1?.0001:s.time.fixedDeltaTime};
    };
})();
