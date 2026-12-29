// Lens markers must be direct camera children. Read their world
// matrices through the same mounted-space conversion as planes and
// anchors. The XR image spans local XZ with +Y facing the viewer and
// +Z toward the top of the printed image.
function polyLensImages(M,coords,script,child,image,log){
    const orient=M.q(-Math.SQRT1_2,0,0,Math.SQRT1_2);
    function open(row){
        let texture;
        if(row.pixels){
            const {width,height,rgba}=row.pixels;
            texture=ProceduralTextureProvider.createWithFormat(width,height,TextureFormat.RGBA8Unorm);
            texture.control.setPixels(0,0,width,height,rgba);
        }else texture=image(row.texture);
        if(texture===undefined)return; // The source is still decoding.
        if(!texture)throw Error('Missing marker texture');
        const marker=texture.createMarkerAsset();
        if(!marker)throw Error('Cannot create marker from texture');
        const height=row.ref.m_Size.y;
        marker.height=height*100;
        const ratio=marker.getAspectRatio();
        const size=M.v2(Math.fround(height*(ratio>0?ratio:texture.getWidth()/texture.getHeight())),height);
        let object=child(script.getSceneObject(),'PolySpecs Image '+row.ref.m_Name),tracking;
        function close(){
            if(!object)return;
            const old=object;
            tracking=null;object=null;old.destroy();
        }
        try{
            tracking=object.createComponent('Component.MarkerTrackingComponent');
            tracking.autoEnableWhenTracking=false;
            tracking.marker=marker;
        }catch(error){close();throw error}
        return {close,read(){
            if(!tracking||!tracking.isTracking())return null;
            const pose=coords.pose(object.getTransform().getWorldTransform());
            pose.rotation=M.product(pose.rotation,orient);pose.size=size;
            return pose;
        }};
    }
    return {open,warn:message=>log('Image tracking | '+message)};
}
