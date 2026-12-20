// Physics-only observer. Run the full simulation step in a frozen game
// clock so a long Simulator frame cannot skip or add a physics sample.
// Record measurements only. The Unity references stay outside the Lens.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const frozen={frameDelta:0};
    let index=0,t=0,frames,bodies,start,steps,done=false;
    return function(s){
        if(done||s.loadingScene)return frozen;
        const scenes=s.doc.scenes,entry=scenes[index];
        if(scenes.length!==54||s.doc.name!==entry.name||s.scenes.loaded.length!==1||
            s.exceptionCount||!s.physics.planar)throw Error('Invalid physics load '+index);
        const counts=s.physics.planar.steps;
        if(t===0){
            bodies=s.nodes.filter(n=>!n.dead&&n.body?.d2);
            if(!bodies.length)throw Error('No 2D bodies in '+entry.name);
            start={native:counts.native,script:counts.script};
            steps=counts;
            frames=[];
        }
        if(steps!==counts)throw Error('World changed during '+entry.name);
        function read(){
            frames.push(bodies.map(n=>{
                const w=s.world(n);
                const pose=[w.p.x,w.p.y,2*Math.atan2(w.q.z,w.q.w)*180/Math.PI];
                if(!pose.every(Number.isFinite))throw Error('Non-finite pose in '+entry.name);
                return pose;
            }));
        }
        if(!t)read();
        for(let i=0;i<3&&t<100;i++){
            s.physics.step(.02);
            if(++t===1||t%10===0)read();
        }
        const native=counts.native-start.native,script=counts.script-start.script;
        if(native+script!==t)throw Error('Unexpected physics step count in '+entry.name);
        if(t<100)return frozen;
        const moving=bodies.map(n=>!!(s.active(n)&&n.body.simulated&&n.body.bodyType===0));
        if(!moving.some(Boolean)||frames.length!==12)throw Error('Incomplete scene '+entry.name);
        const data=JSON.stringify({name:entry.name,native,script,moving,frames});
        const parts=Math.ceil(data.length/1700);
        for(let i=0;i<parts;i++)print('[PolySpecs] Body data '+index+' '+i+'/'+parts+' '+data.slice(1700*i,1700*i+1700));
        if(++index===scenes.length){
            done=true;
            print('[PolySpecs] Bodies | 54 scenes, 5400 steps PASS');
        }else{
            t=0;
            s.call('SceneManagement.SceneManager','LoadScene',null,[scenes[index].index,0]);
        }
        return frozen;
    };
})();
