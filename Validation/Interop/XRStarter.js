// A normal far grab. Check the sample's authored feedback provider, block
// values, ownership and actual travel, then release away from the object.
polyExtension.beforeTick=xrInput((s,q,input)=>{
    const {v,add,point,check,live,pos,pass}=input;
    if(!q.n){
        q.n=s.nodes.find(n=>n.name==='Dynamic Attach Torus'&&live(n));
        check(q.n?.target,'missing grabbable torus');
        q.a=s.nodes.flatMap(n=>n.responses||[]).find(c=>c.interactableSource===q.n.target);
        q.receiver=s.nodes.flatMap(n=>n.responses||[]).find(c=>c.affordanceStateProvider===q.a&&c.colorPropertyName==='_RimColor');
        q.tick=0;
    }
    const step=q.tick++,a=q.a.currentAffordanceStateData.Value.stateIndex;
    if(step<8){q.at=pos(q.n);point(q.at);return}
    if(step===8)check(a===2,'hover '+a);
    if(step<13){point(q.at,true);return}
    if(step===13){
        check(q.n.target.selectors.length===1&&a===4,'select '+a);
        const p=q.receiver.materialPropertyBlockHelper.rendererTarget.$node.parts[0];
        check(p.overrides['@_RimColor'].a>.2&&p.overrides['@_RimPower']<4,'material feedback');
    }
    if(step<21){point(add(q.at,v(.8,.35,0)),true);return}
    if(step===21)check(pos(q.n).x-q.at.x>.65&&pos(q.n).y-q.at.y>.25,'far travel');
    point(v(0,5,0));
    if(step>31){
        check(!q.n.target.selectors.length&&a===1,'release');
        pass('Hover, grab, material feedback, release, starter interactions');
    }
});
