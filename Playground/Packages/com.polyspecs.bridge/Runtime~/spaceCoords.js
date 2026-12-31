// Lens world coordinates are centimetres with the camera looking along -Z.
// Always use the mounted Unity root, including XR origin, stage pose and scale.
// Convert basis directions separately so a scaled stage never scales a tracker.
function polySpaceCoordinates(M,volume){
    const {v,unit,look,rotate}=M;
    const native=p=>new vec3(p.x,p.y,-p.z);
    const unity=p=>v(p.x,p.y,-p.z);
    const origin=new vec3(0,0,0),forward=new vec3(0,0,-1),up=new vec3(0,1,0);
    const from=p=>unity(volume().getInvertedWorldTransform().multiplyPoint(p));
    const to=p=>volume().getWorldTransform().multiplyPoint(native(p));
    function pose(matrix){
        const local=volume().getInvertedWorldTransform().mult(matrix);
        return {position:unity(local.multiplyPoint(origin)),
            rotation:look(unit(unity(local.multiplyDirection(forward))),unit(unity(local.multiplyDirection(up))))};
    }
    function transform(p){
        const dest=volume().getWorldTransform();
        const axis=dir=>unit(unity(dest.multiplyDirection(native(rotate(p.rotation,dir)))));
        const r=look(axis(v(0,0,1)),axis(v(0,1,0)));
        return mat4.compose(dest.multiplyPoint(native(p.position)),new quat(r.w,-r.x,-r.y,r.z),new vec3(1,1,1));
    }
    function units(){
        return M.len(volume().getInvertedWorldTransform().multiplyDirection(up));
    }
    function points(items){
        const inverse=volume().getInvertedWorldTransform();
        return items.map(p=>unity(inverse.multiplyPoint(p)));
    }
    return {pose,transform,from,to,units,points};
}
