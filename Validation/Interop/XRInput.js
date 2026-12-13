// Common scripted poses for Unity's unchanged XRI sample scenes. Prepend
// tools/hands.mjs (strip the 'export' keyword) before this file. This only
// supplies input. The sample scripts perform every tested action.
function polyExtension(){}
function xrInput(run){
    const {v,ar,add,sub,unit,scale,rotate}=polyMath();
    let done=false,frame=0;
    const cache={};
    return (s,submit)=>{
        if(done||++frame<5)return;
        const check=(ok,msg)=>{if(!ok)throw Error('FAIL XR input frame '+frame+' '+msg)};
        const live=n=>!n.prefab&&!n.dead&&s.active(n);
        const scripts=kind=>s.nodes.filter(live).flatMap(n=>n.scripts.filter(c=>c.$type.endsWith('.'+kind)));
        const pos=n=>s.world(n).p;
        const eye=()=>pos(s.map[s.doc.camera]);
        const cancel=slot=>submit({slot,cancel:true});
        function point(target,held=false,slot=2){
            const from=eye(),to=target.$type?pos(target.$node):target.id?pos(target):target;
            submit({slot,x:.5,y:.5,held,ray:ar(from).concat(ar(unit(sub(to,from))))});
        }
        function center(n,u=.5,y=.5){
            const w=s.world(n),r=n.rect;
            return add(w.p,rotate(w.q,v((r[0]+r[2]*u)*w.s.x,(r[1]+r[3]*y)*w.s.y,0)));
        }
        function touch(n,distance,slot=2,anchor=null){
            const w=s.world(n),p=sub(anchor||w.p,scale(rotate(w.q,v(0,0,1)),distance));
            submit(hand(slot,p.x,p.y,p.z,false,{ray:ar(eye()).concat([0,1,0])}));
        }
        function pass(text){
            if(frame<68)return;
            print('[PolySpecs] '+text+' PASS');done=true;
        }
        run(s,cache,{v,ar,add,sub,unit,scale,rotate,frame,check,live,scripts,pos,eye,cancel,point,touch,center,submit,pass});
    };
}
