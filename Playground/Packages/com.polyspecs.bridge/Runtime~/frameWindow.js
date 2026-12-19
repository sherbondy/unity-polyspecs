// Measure intervals between Lens updates. Neither Unity's simulation clock
// nor a time scale, video frame rate or test driver can replace the clock.
// One bin is 1/30 ms. Bin 1000 ends at exactly 1/30 second. Keep a separate
// over-budget count and maximum even when an interval exceeds the last bin.
function polyFrameWindow(seconds,now,show,log){
    if(!Number.isInteger(seconds)||seconds<15||seconds>3600)throw Error('Frame test duration must be 15 through 3600 seconds');
    const bins=new Uint32Array(9002);
    let armed=false,suspended=false,done=false,from,last,next;
    let frames,late,worst,interactions,held,restarts=0;
    const prefix='Frame test ';
    function start(t){
        from=last=t;next=t+1e9;frames=late=worst=interactions=held=0;
        bins.fill(0);armed=true;
        show('0 / '+seconds+' s    Measuring');
        log(prefix+'start '+seconds);
    }
    function percent(p){
        const threshold=Math.ceil(frames*p/100);
        let count=0;
        for(let i=1;i<bins.length;i++){
            count+=bins[i];
            if(count>=threshold)return i;
        }
        return 0;
    }
    function reading(p){
        if(p>9000)return '>300 ms';
        return (p/30).toFixed(1)+' ms';
    }
    function update(timestamp){
        if(done||suspended)return;
        const t=timestamp??now();
        if(!Number.isFinite(t)||t<0||armed&&t<=last){
            done=true;
            show('Frame test    Invalid clock');log(prefix+'invalid clock');
            return;
        }
        if(!armed){start(t);return}
        const nanos=t-last;
        frames++;last=t;
        if(nanos*30>1e9)late++;
        if(nanos>worst)worst=nanos;
        bins[Math.min(9001,Math.max(1,Math.ceil(nanos*30/1e6)))]++;
        if(t<next&&t-from<seconds*1e9)return;
        const elapsed=t-from,p95=percent(95);
        if(elapsed<seconds*1e9){
            show(Math.floor(elapsed/1e9)+' / '+seconds+' s    P95 '+reading(p95));
            next=t+1e9;
            return;
        }
        done=true;
        const hz=frames*1e9/elapsed;
        const meets=late<=Math.floor(frames/20)&&hz>=30;
        // Deliberately no hardware claim. Studio also runs the same script.
        const result={version:1,seconds,elapsedMs:elapsed/1e6,frames,late,p95,p99:percent(99),maxMs:worst/1e6,interactions,restarts};
        log(prefix+'complete '+JSON.stringify(result));
        show((meets?'30 FPS target met':'Below 30 FPS target')+'    '+seconds+' s\n'+
            hz.toFixed(1)+' fps    P95 '+reading(p95)+'    '+interactions+' presses');
        return result;
    }
    function pointer(id,active){
        if(!armed||suspended||done||!Number.isInteger(id)||id<0||id>30)return;
        const bit=1<<id;
        if(active){if(!(held&bit))interactions++;held|=bit}
        else held&=~bit;
    }
    function pause(value){
        if(suspended===value||done)return;
        suspended=value;
        if(value&&armed){
            restarts++;armed=false;
            log(prefix+'paused, discarded '+frames+' intervals');
            show('Frame test paused');
        }
    }
    function interrupt(){
        if(done)return;
        done=true;
        show('Frame test interrupted');
        log(prefix+'interrupted');
    }
    return {update,pointer,pause,interrupt};
}

function polyFrameOverlay(seconds,parent,child,log){
    const panel=child(parent,'PolySpecs frame time');
    panel.getTransform().setLocalPosition(new vec3(0,10,-54));
    const view=panel.createComponent('Component.Text');
    view.size=22;view.depthTest=false;view.twoSided=true;view.setRenderOrder(1000002);
    const repaint=value=>{view.text=value};
    if(typeof getRealTimeNanos!=='function'){
        repaint('Frame clock unavailable');log('Frame test clock unavailable');
        return null;
    }
    const sample=polyFrameWindow(seconds,()=>Number(getRealTimeNanos()),repaint,log);
    // Discard the same initial 60 intervals as frame-times --skip 60.
    let warm=60;
    repaint('Frame test    Warming up');
    return {...sample,
        update(stamp){
            if(warm>0){warm--;return}
            return sample.update(stamp);
        },
        pause(value){
            if(value)warm=60;
            sample.pause(value);
        },
        close(){if(!isNull(panel))panel.destroy()}
    };
}
