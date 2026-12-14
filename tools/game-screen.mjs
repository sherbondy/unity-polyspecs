// Browser and conformance runner adapter for game-screen pointer events.
// Takes the same physical ray or 26-joint sample as a standalone preview.
export function gameScreen(state,polyScreenMapping){
    const doc=state.doc;
    if(!doc.display||!state.spatial)throw Error('A spatial game screen is required');
    const view=state.component(state.map[doc.camera],'Camera');
    const board=polyScreenMapping(doc.aspect,doc.screenDistance,doc.screenWidth,doc.screenPoke);
    const arr=o=>[o.x,o.y,o.z];
    function send(data){
        const slot=data.slot||0;
        const hit=board.pointer(data);
        if(!hit)return state.spatial.update({slot,cancel:true,x:.5,y:.5,held:false,id:0});
        const mapped={slot,mode:data.mode||0,x:hit.x,y:hit.y,held:hit.held,strength:hit.strength,id:0,screenDirect:!!hit.direct};
        const ray=state.call('Camera','ViewportPointToRay',view,[{x:hit.x,y:hit.y,z:0}]);
        mapped.ray=arr(ray.origin).concat(arr(ray.direction));
        const closest=state.physics.raycast(ray);
        mapped.point=closest?arr(closest.point):arr(ray.origin).map((v,i)=>v+2*mapped.ray[3+i]);
        if(closest)mapped.id=closest.transform.$node.id;
        state.spatial.update(mapped);
    }
    function aim(control,held=false){
        const p=state.world(control.$node).p;
        const uv=state.call('Camera','WorldToViewportPoint',view,[p]);
        send({slot:2,held,strength:+held,ray:[0,0,0,(uv.x-.5)*board.width,(uv.y-.5)*board.height,board.distance]});
    }
    return {send,aim};
}
