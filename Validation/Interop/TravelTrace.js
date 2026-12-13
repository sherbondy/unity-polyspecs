// Private simulator input through a normal XR Ray Interactor. Check both the
// managed virtual body and the rendered Lens relative to its physical stage.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let step=0,end=false,start=0;
    const M=polyMath();
    function check(ok,what){if(!ok)throw Error('FAIL teleport '+what)}
    return (s,submit)=>{
        if(end)return;
        const probe=s.find("Origin").scripts.find(c=>c.$type.endsWith('TravelProbe'));
        const send=held=>submit({slot:2,x:.5,y:.5,ray:[.2,1.6,-.125,0,0,1],held});
        if(step>=2&&step<4)send(false);
        if(step>=4&&step<7)send(true);
        if(step===7){
            check(!probe.requested,'early trigger');
            start=s.time.time;send(false);
        }
        if(step>7&&probe.ended){
            check(probe.requested===1&&probe.started===1&&probe.ended===1,'callbacks');
            check(s.time.time-start>=.079,'delay');
            const view=s.world(s.map[s.doc.camera]);
            check(M.len(M.sub(view.p,M.v(2,1.9,2)))<.001,'eye height');
            check(M.dot(M.rotate(view.q,M.v(0,0,1)),M.v(1,0,0))>.9999,'heading');
            const mark=global.PolySpecs.object(s.find("Marker").id);
            const stage=mark.getParent().getParent();
            const local=stage.getTransform().getInvertedWorldTransform().multiplyPoint(mark.getTransform().getWorldPosition());
            check(Math.abs(local.x)<.15&&Math.abs(local.y)<.15&&Math.abs(local.z+200)<.15,'rendered destination');
            print('[PolySpecs] Teleport eye, heading and Lens placement PASS');
            end=true;submit({slot:2,cancel:true});
        }
        if(++step>140)throw Error('FAIL missing teleport');
    };
})();
