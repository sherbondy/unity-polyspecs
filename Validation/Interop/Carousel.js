const commands=[[9,"left"],[28,"return"],[36,"right"],[54,"right"],[71,"return"],[76,"return"],[85,"right"],[103,"return"],[108,"left"],[128,"left"],[147,"left"],[165,"left"],[184,"return"]];
const samples=[6,11,14,18,26,30,35,39,43,52,59,69,74,81,90,101,107,113,126,133,145,152,163,170,182,192];
function fingerprint(text){
    let h=2166136261;
    const s=text||'';
    for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
    return h|0;
}
function wheelRow(s,t){
    const w=s.find("CarouselController").scripts.find(v=>v.$type==='CarouselController');
    const p=w.profilePanelUI,button=w.activatePanelUI.activateDisplayText;
    const index=w.carouselCardBehaviours.indexOf(w.currentCard);
    if(index<0||index!==(w.currentCardID|0))throw Error('Selected card and ID disagree');
    const a=[t,index,w.activatedCardID];
    const icon=x=>{
        const asset=s.call('UI.Image','get_sprite',x,[]);
        return fingerprint(asset&&s.call('Object','get_name',asset,[]));
    };
    const integer=v=>Math.round(255*Math.max(0,Math.min(1,v)));
    const c=button.m_fontColor;
    a.push(fingerprint(p.profileDisplayName.m_text),fingerprint(p.profileDescriptionText.m_text),
        icon(p.profileDisplayIcon),fingerprint(button.m_text),integer(c.r),integer(c.g),integer(c.b),integer(c.a));
    for(const skill of p.skillDisplays)a.push(fingerprint(skill.skillDisplayName.m_text),icon(skill.skillDisplayIcon));
    for(const card of w.carouselCardBehaviours){
        a.push(card.cardDisplaysToHideAndShow.filter(v=>v.$node.active).length);
        const f=card.medalDisplayUI.activateContinuousParticleSystem.$node.fx;
        a.push(+!!(!f.paused&&(f.running||f.items.length)));
    }
    const q=s.call('Transform','get_localRotation',w.carouselRootTransform,[]);
    a.push(Math.round(2e4*(q.x*q.z+q.w*q.y)),Math.round(2e4*(q.y*q.z-q.w*q.x)),Math.round(1e4*(1-2*(q.x*q.x+q.y*q.y))));
    if(!a.every(Number.isFinite))throw Error("Missing wheel values at frame "+t);
    return a;
}
function wheelInput(s,t){
    const command=commands.find(row=>row[0]===t);
    (s.actions||s.legacy).setKeys(command?[command[1]]:[]);
}

function polyExtension(){}
polyExtension.beforeTick=(function(){
    let t=0,last,done=false;
    const frame={frameDelta:1/30},periods=[];
    return function(s){
        if(done)return frame;
        const now=Number(getRealTimeNanos());
        if(t>0)periods.push(Math.round((now-last)/1000));
        last=now;
        try{
            if(samples.includes(t))print('[PolySpecs] Wheel '+JSON.stringify(wheelRow(s,t)));
            if(t&&t%32===0)print('[PolySpecs] Pace '+periods.splice(0).join(' '));
            if(t===192){
                s.apiUsage?.emit(value=>print('[PolySpecs] '+value));
                print('[PolySpecs] Wheel measured');
                done=true;
            }else wheelInput(s,++t);
        }catch(e){done=true;print('[PolySpecs] Wheel fault '+String(e));throw e;}
        return frame;
    };
})();
