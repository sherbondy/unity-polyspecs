// Replay a constrained grab and a climb through an ordinary ray. Use
// XRI manual value readers to drive a custom move provider and snap turn.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const M=polyMath();
    let frame=0,phase=0,probe,eye,start,peak=0,finished=false;
    function check(ok,name){if(!ok)throw Error("FAIL motion "+name)}
    return (s,submit)=>{
        if(finished||++frame<4)return;
        const ray=(x,y,held)=>submit({slot:2,x:.5,y:.5,held,ray:[x,y,-.35,0,0,1]});
        const origin=s.find("Origin");
        const head=()=>s.world(s.map[s.doc.camera]);
        if(!probe)probe=origin.scripts.find(t=>t.$type.endsWith('MotionProbe'));
        if(frame===4){
            check(!s.find('Comfort').visible&&!s.comfort.effect(),'vignette at rest');
            ray(.4,1.35,false);
        }
        if(frame===5)ray(.4,1.35,true);
        if(frame===6)ray(.6,1.62,true);
        if(frame===7){
            const block=s.world(s.find("Track"));
            check(probe.constraint.linked===1&&probe.constraint.grabs===1&&probe.constraint.processed>=1,"transformer");
            check(Math.abs(block.p.x-.6)<.001&&Math.abs(block.p.y-1.35)<.001&&Math.abs(block.s.y-.25)<.001,"pose override");
            ray(.6,1.62,false);
        }
        if(frame===8)ray(-.4,1.36,false);
        if(frame===9)ray(-.4,1.36,true);
        if(frame===10)ray(-.47,1.16,true);
        if(frame===11){
            check(Math.abs(origin.p.y-.2)<.001&&Math.abs(origin.p.x)<.001,"climb axis");
            ray(-.47,1.36,false);phase=1;return;
        }
        if(phase===1&&probe.gravity.isGrounded){
            probe.step.leftHandMoveInput.manualValue=M.v2(1,0);phase=2;start=s.time.time;
        }else if(phase===2&&s.time.time-start>.16){
            check(s.comfort.effect()?.amount>.99,'moving vignette');
            check(probe.step.awake&&probe.starts===1&&probe.step.decisions>0,"derived move");
            check(Math.abs(origin.p.x-(s.time.time-start))<.005,"move speed");
            probe.step.leftHandMoveInput.manualValue=M.v2();
            probe.snap.rightHandTurnInput.manualValue=M.v2(1,0);phase=3;eye=head().p;
        }else if(phase===3){
            probe.snap.rightHandTurnInput.manualValue=M.v2();
            check(probe.ends===1,"stop");
            if(M.rotate(head().q,M.v(0,0,1)).x>.999){
                check(M.len(M.sub(head().p,eye))<.001,"turn pivot");
                probe.jump.jumpInput.manualPerformed=true;phase=4;
            }
        }else if(phase===4){
            peak=Math.max(peak,origin.p.y);
            if(probe.jumped&&probe.gravity.isGrounded&&peak>.1){
                check(peak>.65&&peak<.75&&Math.abs(origin.p.y)<.02,"jump");
                check(!s.comfort.effect(),'vignette release');
                finished=true;print("[PolySpecs] Grab override, climb, move, snap and jump PASS");
            }
        }
        check(frame<320,"timeout phase "+phase);
    };
})();
