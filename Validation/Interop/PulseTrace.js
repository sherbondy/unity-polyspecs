function polyExtension(){}
polyExtension.beforeTick=(function(){
    let seen=false,done=false;
    return s=>{
        if(done||!s.time.frameCount)return;
        const cubes=s.childNodes(s.find('Pulse Pair')).sort((a,b)=>a.p.x-b.p.x);
        if(cubes.length!==2||cubes.some(n=>!n.components.MeshRenderer||!n.visible))
            throw Error('Expected two surviving cubes');
        const [slow,fast]=cubes;
        if(slow.scripts.length===1&&fast.scripts.length===0){
            if(slow.s.x>=.12||Math.abs(fast.s.x-.12)>.00001)throw Error('Incorrect growth order');
            seen=true;
        }
        if(!slow.scripts.length&&!fast.scripts.length){
            if(!seen||cubes.some(n=>Math.abs(n.s.x-.12)>.00001))throw Error('Incorrect final size');
            done=true;
            print('[PolySpecs] Guide code, two finished cubes, both scripts removed PASS');
        }
        if(!done&&s.time.time>4)throw Error('Pulse scripts did not complete');
    };
})();
