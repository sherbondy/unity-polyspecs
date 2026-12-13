// Validate the generated objects without modifying the imported scripts.
// The input is the moving Unity collider in HarvestBush.cs.
function polyExtension(){}
(function(){
    let done=false,start,empty=false,moved=false,bent=false;
    let body,sweep,leaves;
    script.createEvent('UpdateEvent').bind(function(){
        if(done||!global.PolySpecs)return;
        if(!body){
            const nodes=polyConfig.data.nodes;
            body=nodes.find(n=>n.name==='Contact');sweep=nodes.find(n=>n.name==='Sweep');leaves=nodes.find(n=>n.particles);
        }
        const get=n=>global.PolySpecs.object(n.id);
        const x=get(sweep).getTransform().getLocalPosition().x;
        const scale=get(body).getTransform().getLocalScale().x;
        if(start===undefined)start=x;
        const particles=get(leaves);
        moved=moved||Math.abs(x-start)>.15;
        bent=bent||Math.abs(scale-body.s[0])>.01;
        if(!particles.getChildrenCount()){empty=true;return}
        const surface=particles.getChild(0).getComponent('Component.RenderMeshVisual');
        if(!empty||!moved||!bent||!surface||!surface.enabled||!surface.mesh)return;
        done=true;
        print('[PolySpecs] Harvest contact, animation and leaf batch PASS');
    });
})();
