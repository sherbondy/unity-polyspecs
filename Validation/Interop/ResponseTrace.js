// Deterministic samples for the portable runner and Lens Studio Preview.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let phase=0,started=0,ended=false;
    function requireState(ok,what){if(!ok)throw Error('FAIL XRI feedback '+phase+' '+what)}
    return (s,submit)=>{
        if(ended)return;
        const n=s.find('Press'),probe=n.scripts[0],t=s.time.time;
        const send=(x,held=false)=>submit({slot:2,x:.5,y:.5,ray:[x,0,-2,0,0,1],held});
        const next=()=>{phase++;started=t};
        const check=(index,k,channel)=>{
            requireState(probe.targetState===index&&probe.pointerState===index,'state '+probe.targetState+'/'+probe.pointerState);
            requireState(Math.abs(n.s.x-.36*k)<.0001&&Math.abs(probe.amount-k)<.0001,'scale '+probe.amount);
            requireState(n.parts[0].color[channel]>.999,'tint');
        };
        if(phase===0){
            if(t<.06)return;
            check(1,1,'b');next();
        }
        if(phase===1){
            if(t-started<.38)return send(0);
            check(2,1.25,'g');next();
        }
        if(phase===2){
            if(t-started<.93)return send(0,true);
            check(4,.9,'r');next();
        }
        if(phase===3){
            if(t-started<.4)return send(1);
            check(1,1,'b');
            s.signal(s.find('Rebind').control,'onClick');
            requireState(probe.rebound,'source reassignment');
            next();
        }
        if(t-started<.4||s.time.frameCount<64)return send(.6);
        check(2,1.25,'g');
        requireState(probe.events>=5&&probe.changes>=5,'callback count');
        print('[PolySpecs] '+probe.events+' scale callbacks, '+probe.changes+' states, XRI feedback PASS');
        ended=true;
    };
})();
