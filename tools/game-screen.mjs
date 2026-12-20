// Browser and conformance runner adapter for game-screen pointer events.
// Takes the same physical ray or 26-joint sample as a standalone preview.
export function gameScreen(state,polyScreenMapping){
    const doc=state.doc;
    if(!doc.display||!state.spatial)throw Error('A spatial game screen is required');
    const camera=()=>state.component(state.map[doc.camera],'Camera');
    let mapping,aspect,distance,width,poke;
    function surface(){
        if(!mapping||doc.aspect!==aspect||doc.screenDistance!==distance||doc.screenWidth!==width||doc.screenPoke!==poke){
            aspect=doc.aspect;distance=doc.screenDistance;width=doc.screenWidth;poke=doc.screenPoke;
            mapping=polyScreenMapping(aspect,distance,width,poke);
        }
        return mapping;
    }
    const arr=o=>[o.x,o.y,o.z];
    function send(data){
        const slot=data.slot||0;
        const board=surface();
        const hit=board.mapped?board.mapped(data,state.panel):board.pointer(data);
        if(!hit)return state.spatial.update({slot,cancel:true,x:.5,y:.5,held:false,id:0});
        const mapped={slot,mode:data.mode||0,x:hit.x,y:hit.y,held:hit.held,strength:hit.strength,id:0,screenDirect:!!hit.direct};
        if(board.mapped)return state.spatial.update(mapped);
        const ray=state.cameras?.screenRay?state.cameras.screenRay(hit.x,hit.y):
            state.call('Camera','ViewportPointToRay',camera(),[{x:hit.x,y:hit.y,z:0}]);
        if(!ray)return state.spatial.update({slot,cancel:true,x:hit.x,y:hit.y,held:false,id:0});
        mapped.ray=arr(ray.origin).concat(arr(ray.direction));
        const closest=ray.eventMask===0?null:state.physics.raycast(ray,ray.maxDistance,ray.eventMask);
        mapped.point=closest?arr(closest.point):arr(ray.origin).map((v,i)=>v+2*mapped.ray[3+i]);
        if(closest)mapped.id=closest.transform.$node.id;
        state.spatial.update(mapped);
    }
    function aim(control,held=false,view=camera()){
        const p=state.world(control.$node).p,board=surface();
        const uv=state.call('Camera','WorldToViewportPoint',view,[p]);
        const [x,y,w,h]=view.$node.projection?.rect||[0,0,1,1];
        send({slot:2,held,strength:+held,ray:[0,0,0,(x+w*uv.x-.5)*board.width,(y+h*uv.y-.5)*board.height,board.distance]});
    }
    return {send,aim};
}
