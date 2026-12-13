// XR haptics resolve a physical source at send time. With only optical
// tracking there is no actuator, so a failed request returns false.
function polyHaptics(S){
    const live=c=>!!(c&&c.$enabled&&!c.$node.dead&&S.active(c.$node));
    const settings=['HoverEntered','HoverExited','HoverCanceled','SelectEntered','SelectExited','SelectCanceled'];
    const lower=s=>s[0].toLowerCase()+s.slice(1);
    function attach(n,raw,init){
        if(raw.hapticPlayer){
            const c=n.hapticPlayer=init(n,raw.hapticPlayer);
            c.amplitudeMultiplier=c.config.multiplier;
        }
        if(raw.hapticFeedback)n.hapticFeedback=raw.hapticFeedback.map(data=>{
            const c=init(n,data);
            c.allowHoverHapticsWhileSelecting=data.allowHoverHapticsWhileSelecting;
            for(const key of settings){
                const flag='play'+key,field=lower(key)+'Data',d=data[field];
                c[flag]=data[flag];c[field]=d?{amplitude:d[0],duration:d[1],frequency:d[2]}:null;
            }
            return c;
        });
    }
    function bind(c,p){
        if(c.source){
            const at=c.source.impulses.indexOf(c);
            if(at>=0)c.source.impulses.splice(at,1);
        }
        c.source=p||null;
        if(p)(p.impulses||(p.impulses=[])).push(c);
    }
    function hydrate(n,remap){
        const node=id=>S.map[remap?.[id]||id];
        for(const c of n.hapticFeedback||[]){
            c.hapticImpulsePlayer=node(c.config.player)?.hapticPlayer||null;
            c.implicit=!c.config.player;
            bind(c,node(c.config.interactor)?.pointer);
        }
    }
    function send(player,side,a,d,f=0){
        if(player&&!live(player)||!S.adapter.haptic)return 0;
        const strength=a*(player?player.amplitudeMultiplier:1);
        if(!(Number.isFinite(strength)&&Number.isFinite(d)&&Number.isFinite(f)&&strength>0&&d>0&&f>=0))return 0;
        return +(S.adapter.haptic(player?.config.side||side,Math.min(1,strength),d,f)===true);
    }
    function event(p,x,kind,on,canceled){
        if(!p.impulses?.length)return;
        const key=kind+(on?'Entered':canceled?'Canceled':'Exited');
        for(const c of p.impulses){
            if(!live(c)||!c['play'+key[0].toUpperCase()+key.slice(1)])continue;
            if(kind==='hover'&&p.selected===x&&!c.allowHoverHapticsWhileSelecting)continue;
            const data=c[key+'Data'];
            if(data&&(c.hapticImpulsePlayer||c.implicit))send(c.hapticImpulsePlayer,p.config.source,data.amplitude,data.duration,data.frequency);
        }
    }
    function dispose(n){
        for(const c of n.hapticFeedback||[])bind(c,null);
        if(n.pointer?.impulses)for(const c of n.pointer.impulses.slice())bind(c,null);
    }
    function call(c,name,args){
        if(name==='SendHapticImpulse')return send(c,c.$node.pointer?.config.source||0,...args);
        if(name==='GetInteractorSource')return c.source;
        if(name==='SetInteractorSource'){bind(c,args[0]);return}
        if(name==='.ctor'){c.amplitude=0;c.duration=0;c.frequency=0;return}
        const key=name.slice(4);
        if(name.startsWith('get_'))return typeof c[key]==='boolean'?+c[key]:c[key];
        if(name.startsWith('set_')){
            if(key==='hapticImpulsePlayer')c.implicit=false;
            c[key]=args[0];
        }
    }
    return {attach,hydrate,event,dispose,call};
}
