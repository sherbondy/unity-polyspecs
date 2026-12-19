function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false,material=false,separate=false,plane=false,audio=false;
    function child(n,name){
        if(n)for(let i=0;i<n.getChildrenCount();i++)if(n.getChild(i).name===name)return n.getChild(i);
    }
    function showing(obj,ctrl){
        const v=obj?.getComponent('Component.RenderMeshVisual');
        return !!ctrl&&!!v&&v.mainMaterial.mainPass.baseTex?.control?.isSame(ctrl);
    }
    return function(s){
        if(done||++frame<3)return;
        const t=s.find('Reel').scripts[0];
        if(t.failure||frame>2700)throw Error('Reel stopped at '+t.checks+' phase '+t.phase+' '+t.failure);
        const v=t.screen,c=v.control;
        if(t.phase>=1&&t.phase<=3&&c){
            if(showing(global.PolySpecs.object(v.$node.id),c))material=true;
            const other=t.second.control;
            if(other&&!other.isSame(c)&&Math.abs(c.currentTime-other.currentTime)>.3)separate=true;
        }
        if(t.phase===6&&c){
            const root=global.PolySpecs.object(s.doc.camera).getParent();
            const obj=child(child(root,'Camera 0'),'Video plane');
            if(obj?.enabled&&showing(obj,c))plane=true;
            const z=v.channels[0]?.sound;
            if(z?.mute&&z.playing&&z.main?.started&&z.main.release)audio=true;
        }
        if(!t.complete||frame<65)return;
        if(!material||!separate||!plane||!audio)
            throw Error('Reel native outputs '+[material,separate,plane,audio].join(' '));
        print('[PolySpecs] Reel native material, independent seek, camera plane and muted track PASS');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Reel data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Reel | '+t.checks+' checks, '+t.count+' measurements PASS');
        done=true;
    };
})();
