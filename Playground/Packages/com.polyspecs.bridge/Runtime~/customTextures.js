// Custom render textures own a deferred update queue and use the same
// render target budget, resource identities and readback path as cameras.
function polyCustomTextures(M,S){
    const records=S.doc.customTextures,targets=S.targets,api='CustomRenderTexture';
    const loaded=new Set(),events=Object.create(null),byShader=new Map(),fallbacks=new Map();
    const fail=(reason,type='System.ArgumentException')=>{throw S.exception(reason,type)};
    const signal=(name,...args)=>{if(events[name])S.broadcast(events[name],args)};
    for(const key of Object.keys(records.materials||{})){
        const spec=records.materials[key];
        byShader.set(spec.name,spec);
    }
    function material(m,source,id){
        const spec=source.textureProgram||records.materials?.[id];
        if(!spec)return;
        m.textureProgram=spec;
        if(!m.keywords)m.keywords=new Set(source.keywords||spec.keywords);
        if(source.$type==='Material')return;
        for(const name of Object.keys(spec.values)){
            const [kind,value,,scale]=spec.values[name],key='@'+name;
            let field=value;
            if(kind==='v')field=M.q(...value);
            if(kind==='c')field=M.color(...value);
            if(kind==='i')m.values['$i'+key]=value;
            if(kind==='t'){
                if(scale)m.values[key+'_ST']=M.q(...scale);
                if(name==='_MainTex'||name==='_BaseMap'){
                    m.texture=value;
                    if(scale)m.uv=scale.slice();
                }
            }
            if(name==='_Metallic')m.metallic=value;
            if(name==='_Smoothness'||name==='_Glossiness'||name==='_GlossMapScale')m.roughness=1-value;
            if(kind==='c'&&(name==='_Color'||name==='_BaseColor'||name==='_MainColor'))m.color=field;
            m.values[key]=field;
        }
    }
    function zone(z=null){
        return {$struct:true,$type:'CustomRenderTextureUpdateZone',
            updateZoneCenter:z?M.copy(z.updateZoneCenter):M.v(),updateZoneSize:z?M.copy(z.updateZoneSize):M.v(),
            rotation:z?.rotation||0,passIndex:z?.passIndex||0,needSwap:!!z?.needSwap};
    }
    function register(t,d={}){
        Object.assign(t,{$type:api,material:null,initializationMaterial:null,initializationTexture:null,
            initializationMode:0,initializationSource:0,updateMode:0,updatePeriod:0,shaderPass:0,
            updateZoneSpace:0,doubleBuffered:false,wrapUpdateZones:false,cubemapFaceMask:63,
            zones:[],back:null,first:true,init:false,steps:0,elapsed:0},d);
        t.initializationColor=d.initializationColor?M.color(...d.initializationColor):M.color(1,1,1,1);
        t.zones=(d.zones||[]).map(z=>zone({updateZoneCenter:M.v(...z.center),updateZoneSize:M.v(...z.size),
            rotation:z.rotation,passIndex:z.pass,needSwap:z.swap}));
        loaded.add(t);
        return t;
    }
    function load(){
        const inputs=records.assets||{};
        // Reserve all handles before resolving materials. Chains and cycles
        // can reference another texture before it occurs in the asset table.
        for(const id of Object.keys(inputs))register(S.visual.texture(id),inputs[id]);
        for(const id of Object.keys(inputs)){
            const t=S.visual.texture(id),d=inputs[id];
            t.material=d.material?S.decode(d.material):null;
            t.initializationMaterial=d.initializationMaterial?S.decode(d.initializationMaterial):null;
            t.initializationTexture=S.visual.texture(d.initializationTexture);
        }
    }
    function create(args,sig){
        const [w,h,format,readWrite]=args;
        if(w<=0||h<=0||w>1024||h>1024)fail('Use a custom render texture between 1 and 1024 per edge.');
        const types=sig?.split('/')||[];
        types.splice(2,0,'Int32');
        const t=register(targets.make([w,h,0,format??7,readWrite??0],false,types.join('/')));
        signal('textureLoaded',t);
        return t;
    }
    function released(t,destroy){
        if(!loaded.has(t))return;
        const back=t.back;
        t.back=null;t.first=true;t.init=false;t.steps=0;t.elapsed=0;
        if(back)targets.release(back,true);
        if(destroy){
            loaded.delete(t);
            signal('textureUnloaded',t);
        }
    }
    function doubleBuffer(t){
        const old=t.back;
        if(old&&(old.$dead||!t.doubleBuffered||old.width!==t.width||old.height!==t.height||
            old.graphicsFormat!==t.graphicsFormat||old.dimension!==t.dimension)){
            t.back=null;
            targets.release(old,true);
        }
        if(!t.doubleBuffered)return null;
        if(!t.back){
            const next=targets.make([t],false);
            Object.assign(next,{filter:t.filter,wrap:t.wrap,wrapU:t.wrapU,wrapV:t.wrapV,name:t.name+' (Double Buffer)'});
            t.back=next;
        }
        return t.back;
    }
    function output(list,items,mapper){
        if(!list)fail('A destination list is required','System.ArgumentNullException');
        S.collections.call('System.Collections.Generic.List`1','Clear',list,[]);
        for(const item of items)S.collections.appendList(list,mapper?mapper(item):item);
    }
    function call(type,name,t,args,sig){
        const [a]=args,key=name.slice(4);
        if(type===api+'Manager'){
            if(name==='GetAllCustomRenderTextures')return output(a,loaded);
            if(name.startsWith('add_')||name.startsWith('remove_')){
                const event=name.slice(name.indexOf('_')+1);
                events[event]=S.combine(events[event],a,name.startsWith('remove_'));
                return;
            }
        }
        if(name==='.ctor')return create(args,sig);
        if(!t||!loaded.has(t))fail('Missing custom render texture','MissingReferenceException');
        switch(name){
            case 'Initialize':t.init=true;signal('initializeTriggered',t);return;
            case 'Update':{
                const count=a??1;
                if(!Number.isInteger(count)||count<0)fail('Expected a nonnegative update count');
                if(count>65535-t.steps)fail('Too many custom texture updates queued for one frame');
                t.steps+=count;
                signal('updateTriggered',t,count);
                return;
            }
            case 'GetDoubleBufferRenderTexture':return doubleBuffer(t);
            case 'EnsureDoubleBufferConsistency':doubleBuffer(t);return;
            case 'SetUpdateZones':
                if(!a)fail('Expected update zones','System.ArgumentNullException');
                t.zones=Array.from(a,zone);return;
            case 'GetUpdateZones':return output(a,t.zones,zone);
            case 'ClearUpdateZones':t.zones=[];return;
            case 'set_doubleBuffered':t.doubleBuffered=!!a;if(!a)doubleBuffer(t);return;
            case 'set_initializationColor':t.initializationColor=M.copy(a);return;
            case 'get_initializationColor':return M.copy(t.initializationColor);
            case 'set_wrapUpdateZones':t.wrapUpdateZones=!!a;return;
            case 'set_updatePeriod':t.updatePeriod=Math.max(0,a);return;
        }
        if(name.startsWith('get_'))return typeof t[key]==='boolean'?+t[key]:t[key];
        if(name.startsWith('set_')){t[key]=a;return}
        throw Error('Unknown custom render texture member '+name);
    }
    // The working image is the most recent write. A swap exposes it on
    // the sampled texture before the next pass. Keep the destination
    // contents for masks, blending and partial update regions.
    function copyImage(src,dest){
        targets.uploaded(dest,src.cpu.slice(),src.channel);
        if(src.computePixels){
            dest.computePixels=src.cpu===src.computePixels?dest.cpu:src.computePixels.slice();
            dest.computeId=src.computeId;
        }
    }
    function prepare(t,init){
        const back=doubleBuffer(t);
        if(!back)return;
        back.filter=t.filter;back.wrap=t.wrap;back.wrapU=t.wrapU;back.wrapV=t.wrapV;
        if(t.cpu&&(init||!back.cpu))copyImage(t,back);
    }
    function initialize(t){
        if(t.initializationSource===1){
            if(t.initializationMaterial)draw(t,t.initializationMaterial,0,null,0);
        }else S.compute.images.initialize(t,t.initializationColor,t.initializationTexture);
    }
    function fallback(key){
        if(!fallbacks.has(key)){
            const c=key==='black'?[0,0,0,255]:key==='gray'||key==='grey'?[128,128,128,255]:
                key==='bump'?[128,128,255,255]:key==='red'?[255,0,0,255]:[255,255,255,255];
            fallbacks.set(key,{$type:'Texture2D',name:key,width:1,height:1,snapshot:new Uint8Array(c)});
        }
        return fallbacks.get(key);
    }
    function describe(mat){
        return mat&&(byShader.get(mat.shader?.name)||mat.textureProgram);
    }
    const times=(fn,t)=>M.q(fn(t/8),fn(t/4),fn(t/2),fn(t));
    function draw(t,mat,index,z,id,output=t){
        const spec=describe(mat);
        if(!spec||!S.compute)fail('Export the material and its custom texture shader before Update','System.NotSupportedException');
        if(index<0||index>=spec.passes)fail('Invalid custom texture shader pass '+index);
        const x=S.compute.asset(spec.kernel),k=x.kernels.get(index);
        if(!k)fail('Missing custom texture kernel '+index);
        const w=t.width,h=t.height,norm=t.updateZoneSpace===0;
        const center=z?.updateZoneCenter,size=z?.updateZoneSize;
        const width=z?size.x*(norm?w:1):w,height=z?size.y*(norm?h:1):h;
        if(width<=0||height<=0)return;
        const angle=(z?.rotation||0)*Math.PI/180;
        const time=S.time.time,dt=S.time.deltaTime,smooth=S.time.smoothDeltaTime||dt;
        const p=x.values;
        k.bound.clear();p.clear();x.keys=new Set(mat.keywords);
        const bind=(key,texture)=>k.bound.set(key,{texture});
        const texel=(a,b)=>M.q(1/a,1/b,a,b);
        const input=(key,texture,scale)=>{
            bind(key,texture);
            p.set(key+'_TexelSize',texel(texture.width,texture.height));
            if(scale){
                const uv=S.visual.call('Material','GetTextureScale',mat,[key]);
                const offset=S.visual.call('Material','GetTextureOffset',mat,[key]);
                p.set(key+'_ST',M.q(uv.x,uv.y,offset.x,offset.y));
            }
        };
        for(const key of Object.keys(spec.values)){
            const [kind,,defaultName,scale]=spec.values[key];
            if(kind==='t'){
                const texture=S.visual.call('Material','GetTexture',mat,[key])||fallback(defaultName);
                input(key,texture,scale);
            }else{
                const read=kind==='c'?'GetColor':kind==='v'?'GetVector':kind==='i'?'GetInteger':'GetFloat';
                const value=S.visual.call('Material',read,mat,[key]);
                p.set(key,kind==='c'&&S.doc.targets?.linear?M.tint('get_linear',[],value):value);
            }
        }
        if(k.blend){
            // Dynamic ShaderLab state comes from the material on this draw,
            // so SetFloat / SetInteger changes affect the next update zone.
            const values=k.blend.map((setting,i)=>{
                const v=typeof setting==='string'?p.get(setting):setting;
                const max=i<4?10:i===6?15:4;
                if(!Number.isInteger(v)||v<0||v>max)
                    fail('Invalid custom texture pass setting '+setting+' ('+v+')','System.NotSupportedException');
                return v;
            });
            p.set('_PolyFactors',M.q(values[0],values[1],values[2],values[3]));
            p.set('_PolyWrites',M.q(values[4],values[5],values[6],0));
        }
        p.set('_CustomRenderTextureInfo',M.q(w,h,1,0));
        p.set('_CustomRenderTextureParameters',M.q(t.updateZoneSpace,0,0,0));
        p.set('_PolyRegion',M.q(z?center.x*(norm?w:1):w*.5,z?center.y*(norm?h:1):h*.5,width,height));
        p.set('_PolyRotation',M.q(Math.cos(angle),Math.sin(angle),id,+t.wrapUpdateZones));
        p.set('_Time',M.q(time/20,time,time*2,time*3));
        p.set('_SinTime',times(Math.sin,time));p.set('_CosTime',times(Math.cos,time));
        p.set('unity_DeltaTime',M.q(dt,dt?1/dt:0,smooth,smooth?1/smooth:0));
        input('_SelfTexture2D',output===t?fallback('black'):t);
        k.bound.set('_PolyTarget',{texture:output,custom:t});
        try{S.compute.dispatch(x,index,[Math.ceil(w/8),Math.ceil(h/8),1])}
        finally{k.bound.clear();p.clear()}
    }
    function update(t){
        if(!t.material)return;
        const work=t.doubleBuffered?t.back:t;
        if(!t.zones.length){
            if(work!==t)copyImage(work,t);
            draw(t,t.material,t.shaderPass,null,0,work);return;
        }
        for(let i=0;i<t.zones.length;i++){
            const z=t.zones[i];
            if(work!==t&&z.needSwap)copyImage(work,t);
            draw(t,t.material,z.passIndex<0?t.shaderPass:z.passIndex,z,i,work);
        }
    }
    function tick(dt){
        const seen=new Set();
        function step(t){
            if(!loaded.has(t)||seen.has(t))return;
            seen.add(t);
            const init=t.init||t.initializationMode===1||t.first&&t.initializationMode===0;
            t.elapsed+=dt;
            const automatic=t.updateMode===0&&t.first||
                t.updateMode===1&&(t.first||!t.updatePeriod||t.elapsed>=t.updatePeriod);
            const count=t.steps+(automatic?1:0);
            t.first=t.init=false;t.steps=0;
            if(automatic)t.elapsed=0;
            if(!init&&!count)return;
            if(init)step(t.initializationTexture);
            // Dependencies execute before their consumers. A cycle reads
            // the previous complete image at its back edge.
            for(const m of [init&&t.initializationMaterial,count&&t.material]){
                const spec=describe(m);
                if(spec)for(const name of Object.keys(spec.values))
                    if(spec.values[name][0]==='t')step(S.visual.call('Material','GetTexture',m,[name]));
            }
            if(t.dimension!==2||t.volumeDepth!==1||t.antiAliasing>1||t.enableRandomWrite||t.width>1024||t.height>1024)
                fail('Expected a single-sample 2D custom texture up to 1024 per edge.','System.NotSupportedException');
            if(!t.cpu&&(!init||t.initializationSource===1))S.compute.images.initialize(t,M.color(0,0,0,0),null);
            if(init)initialize(t);
            if(t.doubleBuffered)prepare(t,init);
            for(let n=0;n<count;n++)update(t);
        }
        for(const t of loaded)step(t);
    }
    return {call,zone,tick,material,load,released,destroy:t=>targets.release(t,true)};
}
