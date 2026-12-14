// The panel uses stage centimetres. Project through the exported camera so
// ray drags and fingertip depth use the same hit tests as the Lens.
export function panelInput(s,polyScreenMapping,width=960,height=600){
    const d=s.doc,screen=polyScreenMapping(d.aspect,d.screenDistance,d.screenWidth,d.screenPoke);
    const camera=s.component(s.map[d.camera],'Camera');
    function submit(packet){
        const hit=screen.pointer(packet);
        if(!hit){s.spatial.update({slot:packet.slot,cancel:true});return}
        const ray=s.call('Camera','ViewportPointToRay',camera,[s.v(hit.x,hit.y,0)]);
        const {origin:o,direction:r}=ray;
        s.spatial.update({slot:packet.slot,mode:1,x:hit.x,y:hit.y,held:hit.held,strength:hit.strength,id:0,
            screenDirect:!!hit.direct,ray:[o.x,o.y,o.z,r.x,r.y,r.z]});
    }
    function point(slot,x,y,held){
        submit({slot,mode:1,held,strength:+held,ray:[0,0,0,(x/width-.5)*screen.width,(.5-y/height)*screen.height,screen.distance]});
    }
    return {submit,point,cancel:slot=>submit({slot,cancel:true})};
}
