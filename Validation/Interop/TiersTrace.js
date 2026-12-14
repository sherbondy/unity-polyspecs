function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,earned=0;
    const ok=(condition,k)=>{if(!condition)throw Error('Tiers '+frame+' '+k);earned++};
    const near=(a,b)=>ok(Math.abs(a-b)<.001,a+' vs '+b);
    return function(s,send,entries,comfort,output){
        if(frame++>66)return;
        const main=s.find('Main'),secondary=s.find('Secondary'),p=s.find('Probe').scripts[0];
        const orbit=s.find('Orbit').scripts[0];
        function event(id,x,y,active=true){s.contacts.sample(id,x/1280,y/640,active,1,false)}
        if(frame===3){
            ok(main.detail.lodBias===3&&secondary.detail.lodBias===.5,'bias per view');
            ok(s.levels.accepts(s.find('Detail'),main)&&!s.levels.accepts(s.find('Detail'),secondary),'LOD per view');
            near(main.projection.far,80);
            near(s.call('Camera','get_transparencySortAxis',main.components.Camera,[]).y,.5);
            const body=s.component(s.find('Body'),'Rigidbody2D');
            near(s.call('Rigidbody2D','get_centerOfMass',body,[]).x,-.25);
            ok(s.active(s.find('Roof')),'active detail');
        }
        if(frame===5)ok(p.phase===1&&s.find('Bias').label.text==='3','raise level');
        if(frame===9){
            ok(p.phase===2&&!s.active(p.city.$node)&&!s.active(s.nodes.find(n=>n.name==='Roof')),'low quality');
            ok(!s.find('Body').scripts[0].$enabled,'disabled component');
            near(main.projection.far,40);near(main.projection.layerCullDistances[26],3);
        }
        if(frame===13){
            ok(s.active(s.find('Block'))&&s.find('Body').scripts[0].$enabled,'restored component');
            near(main.projection.far,80);near(main.projection.layerCullDistances[26],24);
            near(s.call('Shader','GetGlobalFloatArray',null,['_LayerCullDistances'])[26],24/79.9);
        }
        if(frame===20)event(3,480,320);
        if(frame===21)event(3,512,336);
        if(frame===22){
            near(orbit.OrbitalAngle,3.2);near(orbit.ElevationAngle,28.4);
            event(3,512,336);event(4,768,336);
        }
        if(frame===23){event(3,492,336);event(4,788,336)}
        if(frame===24){
            near(orbit.FollowDistance,10);
            const pos=s.world(s.find('Orbit')).p;
            near(Math.hypot(pos.x,pos.y,pos.z),10);
            event(3,492,336,false);event(4,788,336,false);
        }
        if(frame===55&&output){
            const screen=ProceduralTextureProvider.createFromTexture(output);
            const bytes=new Uint8Array(4);
            screen.control.getPixels(Math.floor(screen.getWidth()*.5),Math.floor(screen.getHeight()*.5),1,1,bytes);
            if(bytes[1]<170)throw Error('Missing high-detail surface '+Array.from(bytes));
            const target=s.visual.texture(secondary.projection.target);
            const pixels=s.adapter.readTexture(target);
            if(!pixels||pixels[(64*256+128)*4+1]>48)throw Error('Unexpected secondary detail');
        }
        if(frame===63)print('[PolySpecs] Tiers | 8 original scripts, '+earned+' checks, per-camera detail, culling, orbit and pinch PASS');
    };
})();
