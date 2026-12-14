function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    function check(test,detail){if(!test)throw Error('Reflection '+detail)}
    return function(s){
        if(++frame!==18&&frame!==40)return;
        const host=s.find('Reflector'),view=s.find('Reflected view'),camera=view.components.Camera;
        const api=(name,...args)=>s.call('Camera',name,camera,args);
        const reflection=api('get_targetTexture');
        if(frame===40){
            check(!reflection,'camera target leaked');
            print(s.adapter.readTexture?'[PolySpecs] Looking | mirror matrices, five color samples, mesh cut and release PASS':
                '[PolySpecs] Looking | matrices, target and lifetime PASS');
            return;
        }
        check(reflection&&reflection.width===128,'no target');
        check(!s.call('Camera','get_current',null,[]),'current camera leaked');
        check(!s.call('GL','get_invertCulling',null,[]),'inverted culling leaked');
        const material=s.call('Renderer','get_sharedMaterial',host.components.MeshRenderer,[]);
        check(s.call('Material','GetTexture',material,['_ReflectionTex'])===reflection,'material binding');
        const matrices=[api('get_worldToCameraMatrix'),api('get_projectionMatrix')];
        for(let j=0;j<2;j++)for(let i=0;i<16;i++){
            const k='m'+(i%4)+(i>>2),delta=Math.abs(matrices[j][k]-lookingReference.matrices[j][i]);
            check(delta<.00005,'matrix '+j+' '+k+' difference '+delta);
        }
        const names=['Red','Green','Clipped','Split','Split'],ref=lookingReference.coords;
        const native=s.adapter.readTexture&&s.adapter.readTexture(reflection);
        const sampled=[];
        for(let i=0;i<names.length;i++){
            const point=s.world(s.find(names[i])).p;
            const p=api('WorldToViewportPoint',s.v(point.x,point.y+(i===3?.32:i===4?-.32:0),point.z));
            for(let k=0;k<3;k++)check(Math.abs([p.x,p.y,p.z][k]-ref[i*6+k])<.0001,names[i]+' position');
            if(native){
                const start=4*(Math.floor(128*p.x)+128*Math.floor(128*p.y));
                for(let c=0;c<3;c++)sampled.push(native[start+c]);
            }
        }
        if(native){
            print('[PolySpecs] Reflected colors '+sampled.join('/'));
            check(sampled.every((x,i)=>Math.abs(x/255-ref[6*Math.floor(i/3)+3+i%3])<.025),'wrong pixel');
        }
        s.enable(host,false);
    };
})();
