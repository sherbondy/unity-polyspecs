// Check the render camera, not the physical preview camera. Send synthetic
// left and right pinch rays through the same path as tracked hands.
function polyExtension(){}
(function(){
    let frames=0;
    function named(n,s){
        for(let i=0;i<n.getChildrenCount();i++)if(n.getChild(i).name===s)return n.getChild(i);
        throw Error("Missing "+s);
    }
    script.createEvent("UpdateEvent").bind(()=>{
        if(!global.PolySpecs||++frames>32)return;
        const data=polyConfig.data;
        if(frames===10){
            const camera=global.PolySpecs.object(data.camera).getParent();
            const capture=named(camera,"Camera 0").getComponent("Component.Camera");
            const xy=capture.getOrthographicSize();
            const target=capture.renderTarget.control.resolution;
            print("[PolySpecs] screen size "+xy.x+" "+xy.y+" aspect "+capture.aspect+" target "+target.x+" "+target.y);
        }
        if(frames===14||frames===16||frames===18){
            const panel=polyScreenMapping(data.aspect);
            global.PolySpecs.submit({slot:2,held:frames===16,mode:1,ray:[0,0,0,panel.width*.25,-panel.height*.125,panel.distance]});
        }
    });
})();
