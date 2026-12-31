// Managed copies for EmitParams and Particle. Module handles keep the
// emitter reference. Reading a curve or a particle returns a value copy.
function polyParticleApi(M,S){
    const {v,color,copy,ar,add,sub,clamp,unit}=M;
    const fx=S.particles,curveType='ParticleSystem+MinMaxCurve',paintType='ParticleSystem+MinMaxGradient';
    const paramsType='ParticleSystem+EmitParams',particleType='ParticleSystem+Particle';
    const clear=()=>color(0,0,0,0);
    const rgba=c=>color(...ar(c).map(x=>x/255));
    const bytes=c=>color(...ar(c).map(x=>M.scalar('Round',[255*clamp(x)])));
    function curve(raw=0){
        const range={$type:curveType,$struct:true,mode:0,curveMultiplier:0,constantMin:0,constantMax:0,curveMin:null,curveMax:null};
        if(typeof raw==='number')range.constantMax=raw;
        else if(Array.isArray(raw)){range.mode=3;range.constantMin=raw[0];range.constantMax=raw[1]}
        else{range.mode=raw.min?2:1;range.curveMultiplier=raw.factor;range.curveMin=raw.min||null;range.curveMax=raw.max}
        return range;
    }
    // Native modules use a unit scale on a constant range. Managed
    // MinMaxCurve constructors leave the unused multiplier at zero.
    function moduleCurve(raw){
        const result=curve(raw);
        if(result.mode===0||result.mode===3)result.curveMultiplier=1;
        return result;
    }
    function pack(c){
        if(typeof c==='number')return c;
        if(c.mode===0)return c.constantMax;
        if(c.mode===3)return [c.constantMin,c.constantMax];
        return {factor:c.curveMultiplier,max:c.curveMax,min:c.mode===2?c.curveMin:null};
    }
    function paint(raw=[0,0,0,0]){
        const range={$type:paintType,$struct:true,mode:0,colorMin:clear(),colorMax:clear(),gradientMin:null,gradientMax:null};
        if(Array.isArray(raw))range.colorMax=color(...raw);
        else if(Array.isArray(raw.a)){
            range.mode=2;range.colorMin=color(...raw.a);range.colorMax=color(...raw.b);
        }else{
            range.mode=raw.random?4:raw.b?3:1;
            range.gradientMin=raw.b?raw.a:null;range.gradientMax=raw.b||raw.a;
        }
        return range;
    }
    function colors(c){
        if(c.mode===0)return ar(c.colorMax);
        if(c.mode===2)return {a:ar(c.colorMin),b:ar(c.colorMax)};
        if(c.mode===3)return {a:c.gradientMin,b:c.gradientMax};
        return {a:c.gradientMax,random:c.mode===4};
    }
    function zero(type){
        if(type===burstType)return burst();
        if(type===curveType)return curve();
        if(type===paintType)return paint();
        if(type===paramsType)return {$type:type,$struct:true};
        if(type==='ParticleSystem+Trails')return {$type:type,$struct:true,capacity:0};
        return {$type:type,$struct:true,position:v(),velocity:v(),animatedVelocity:v(),remainingLifetime:0,startLifetime:0,
            startColor:clear(),randomSeed:0,axisOfRotation:v(),startSize3D:v(),rotation3D:v(),angularVelocity3D:v()};
    }
    function range(type,name,target,x,args){
        const [a,b,d]=args;
        if(name==='.ctor'||name==='op_Implicit'){
            let result;
            if(type===curveType){
                if(args.length===1)result=curve(a);
                else if(typeof b==='number')result=curve([a,b]);
                else result=curve({factor:a,min:d?b:null,max:d||b});
            }else if(a.r!==undefined)result=paint(b?{a:ar(a),b:ar(b)}:ar(a));
            else result=paint({a,b});
            if(target?.$ref)S.write(target,result);
            return result;
        }
        if(name==='Evaluate')return type===curveType?fx.value(pack(x),a,b??1):fx.tint(colors(x),a,b??1);
        const key=name.slice(4),field=['constant','curve','color','gradient'].includes(key)?key+'Max':key;
        if(name.startsWith('get_'))return copy(x[field]);
        x[field]=copy(a);
    }
    function snapshot(p){
        const t=zero(particleType);
        t.position=copy(p.p);t.velocity=copy(p.velocity);t.startColor=bytes(p.base);
        t.axisOfRotation=copy(p.axis||v(0,0,1));t.euler=p.euler;
        t.animatedVelocity=p.total?sub(p.total,p.velocity):v();
        t.startLifetime=p.life;t.remainingLifetime=Math.fround(p.life-p.age);
        t.startSize3D=v(p.width,p.height,p.depth??p.width);
        t.rotation3D=v((p.spinX||0)*M.deg,(p.spinY||0)*M.deg,p.spin*M.deg);
        t.angularVelocity3D=v((p.currentX??p.angularX??0)*M.deg,(p.currentY??p.angularY??0)*M.deg,(p.currentZ??p.angular??0)*M.deg);
        if(p.meshIndex!=null)t.meshIndex=p.meshIndex;
        t.randomSeed=p.seed??(p.k*4294967296>>>0);
        t.state={...p};
        return t;
    }
    function override(p,data,c,w,offset=null){
        const t=data.particle||data;
        if(t.position){
            const pos=copy(t.position);
            p.p=data.applyShapeToPosition?add(pos,c.world?sub(p.p,w.p):offset?sub(p.p,offset):p.p):pos;
        }
        if(t.velocity){p.velocity=copy(t.velocity);p.d=unit(p.velocity)}
        if(t.startLifetime!==undefined)p.life=t.startLifetime;
        if(t.startColor)p.base=rgba(t.startColor);
        if(t.randomSeed!==undefined){p.seed=t.randomSeed>>>0;p.k=p.seed/4294967296}
        if(t.startSize3D){p.width=t.startSize3D.x;p.height=t.startSize3D.y;p.depth=t.startSize3D.z}
        if(t.axisOfRotation)p.axis=copy(t.axisOfRotation);
        if(t.rotation3D){
            if(t.euler!==undefined)p.euler=t.euler;
            p.spinX=t.rotation3D.x*M.rad;p.spinY=t.rotation3D.y*M.rad;p.spin=t.rotation3D.z*M.rad;
        }
        if(t.angularVelocity3D){
            p.angularX=t.angularVelocity3D.x*M.rad;p.angularY=t.angularVelocity3D.y*M.rad;p.angular=t.angularVelocity3D.z*M.rad;
            p.currentX=p.currentY=p.currentZ=undefined;
        }
        if(t.meshIndex!=null)p.meshIndex=t.meshIndex;
    }
    function restore(t){
        const p=t.state?{...t.state}:{start:0,gravity:0,k:0,u:0};
        override(p,t,{},null);
        p.total=add(p.velocity,t.animatedVelocity||v());
        if(t.remainingLifetime>0)p.afterglow=false;
        fx.setAge(p,t.remainingLifetime);
        return p;
    }
    function custom(f,name,args){
        const c=f.cfg,[stream,b,d]=args;
        if(name==='get_enabled')return +!!c.customEnabled;
        if(name==='set_enabled'){c.customEnabled=!!stream;return}
        if(stream!==0&&stream!==1)throw S.exception('Expected a custom data stream','System.ArgumentOutOfRangeException');
        const channels=c.customChannels||=[];
        const data=channels[stream]||={mode:0,count:4,values:[0,0,0,0],color:[1,1,1,1]};
        switch(name){
            case 'GetMode':return data.mode;
            case 'SetMode':data.mode=clamp(b|0,0,2);return;
            case 'GetVectorComponentCount':return data.count;
            case 'SetVectorComponentCount':data.count=clamp(b|0,1,4);return;
            case 'GetColor':return paint(data.color);
            case 'SetColor':data.color=colors(b);return;
            case 'GetVector':case 'SetVector':
                if(b<0||b>=4)throw S.exception('Expected a vector component between 0 and 3','System.ArgumentOutOfRangeException');
                if(name==='GetVector')return moduleCurve(data.values[b]);
                data.values[b]=pack(d);return;
        }
    }
    function transfer(f,name,args){
        const [array,size=-1,offset=0,trails]=args;
        if(array?.$buffer){
            if(name==='GetParticles')return S.buffers.exchange(array,arr=>transfer(f,name,[arr,size,offset]));
            return transfer(f,name,[S.buffers.toArray(array),size,offset,trails]);
        }
        if(!array)throw S.exception('Expected a particle array','System.ArgumentNullException');
        const count=size<0?array.length:Math.min(size,array.length);
        if(offset<0)throw S.exception('Particle offset must be nonnegative');
        if(name==='GetParticles'){
            const n=Math.max(0,Math.min(count,f.items.length-offset));
            for(let i=0;i<n;i++)array[i]=snapshot(f.items[offset+i]);
            return n;
        }
        if(offset>f.items.length)throw S.exception('Particle offset exceeds the active count','System.ArgumentException');
        // An idle system can receive its first particle buffer without Play.
        const paired=name==='SetParticlesAndTrails';
        const t=f.cfg.trails,list=f.items.slice(0,offset);
        const slots=list.map((_,i)=>i);
        // The offset addresses the destination particle array. The paired
        // snapshot is a full, slot-indexed buffer, including the prefix.
        for(let i=0;i<count&&list.length<f.cfg.capacity;i++){
            const item=array[i],slot=list.length;
            let p=null;
            if(item&&(item.startLifetime===Infinity||item.startLifetime===0||
                (item.startLifetime??1)>0&&item.remainingLifetime>0))p=restore(item);
            else if(item&&paired&&t?.enabled&&!t.mode&&!t.dieWithParticles&&
                    trails?.entries?.[slot]?.points.length){
                p=restore({...item,remainingLifetime:0});
                p.age=p.life;p.afterglow=true;
            }
            list.push(p);slots.push(slot);
        }
        // Unity compacts by moving the last live slot into each hole.
        for(let i=0;i<list.length;){
            if(list[i]){i++;continue}
            const last=list.length-1;
            list[i]=list[last];slots[i]=slots[last];
            list.pop();slots.pop();
        }
        fx.replace(f,list,slots);
        if(paired)fx.trails.restore(f,trails,slots);
    }
    const seedBits=new DataView(new ArrayBuffer(4));
    function particle(type,name,x,a){
        if(name==='get_randomValue'){
            seedBits.setUint32(0,x.randomSeed,true);
            return seedBits.getFloat32(0,true);
        }
        if(name==='set_randomValue'){
            seedBits.setFloat32(0,a,true);
            x.randomSeed=seedBits.getUint32(0,true);return;
        }
        if(name.startsWith('Reset')){
            let key=name[5].toLowerCase()+name.slice(6);
            if(['rotation','angularVelocity','startSize'].includes(key))key+='3D';
            if(key==='rotation3D')delete x.euler;
            delete x[key];return;
        }
        if(name==='SetMeshIndex'){x.meshIndex=a;return}
        if(name==='GetMeshIndex')return fx.models?.choose(a.$node.fx.cfg,{...x.state,meshIndex:x.meshIndex})??0;
        if(name==='GetCurrentColor'||name==='GetCurrentSize'||name==='GetCurrentSize3D'){
            const c=a.$node.fx.cfg,t=x.startLifetime===Infinity?0:clamp(1-x.remainingLifetime/(x.startLifetime||1));
            const p=restore(x);
            if(name==='GetCurrentColor')return bytes(fx.colorAt(c,p,t));
            const size=fx.sizeAt(c,p,t);
            return name==='GetCurrentSize'?size.x:size;
        }
        const field=name.slice(4),k=field==='lifetime'?'remainingLifetime':field==='size'?'startSize':field==='color'?'startColor':field;
        const scalar=k==='startSize'||k==='rotation'||k==='angularVelocity';
        const key=scalar?k+'3D':k;
        if(name.startsWith('get_')){
            if(k==='totalVelocity')return add(x.velocity,x.animatedVelocity);
            if(scalar)return (x[key]||v())[k==='startSize'?'x':'z'];
            if(k==='particle'&&!x.particle)return Object.assign(zero(particleType),x,{$type:particleType});
            return copy(x[key]??zero(particleType)[key]??0);
        }
        if(k==='particle'){
            for(const key of Object.keys(a))if(!key.startsWith('$'))x[key]=copy(a[key]);
            return;
        }
        if(key==='rotation3D')x.euler=!scalar;
        x[key]=scalar?(k==='startSize'?v(a,a,a):v(0,0,a)):copy(a);
    }
    const burstType='ParticleSystem+Burst';
    function burst(b){
        return {$type:burstType,$struct:true,time:b?.at||0,count:moduleCurve(b?.count??0),cycleCount:b?.cycles??1,
            repeatInterval:b?.every??0,probability:b?.probability??1};
    }
    function burstData(b){
        return {at:Math.max(0,b.time),count:pack(b.count),cycles:Math.max(0,b.cycleCount|0),
            every:Math.max(0,b.repeatInterval),probability:clamp(b.probability)};
    }
    function burstCall(name,target,x,args){
        const [a,b,c,d,e]=args;
        if(name==='.ctor'){
            const span=typeof b==='number'&&args.length>=3;
            const out=burst();
            out.time=a;
            out.count=span?curve([b,c]):typeof b==='number'?curve(b):copy(b);
            out.cycleCount=(span?d:c)??1;out.repeatInterval=(span?e:d)??0;
            if(target?.$ref)S.write(target,out);
            return out;
        }
        const k=name.slice(4),read=name.startsWith('get_');
        if(k==='minCount'||k==='maxCount'){
            const prop=k==='minCount'?'constantMin':'constantMax';
            if(read)return x.count[prop]|0;
            x.count[prop]=a;x.count.mode=3;return;
        }
        if(read)return copy(x[k]);
        x[k]=copy(a);
    }
    function schedule(c,name,args){
        const [a,b]=args;
        const list=c.bursts;
        function count(n){
            if(!Number.isInteger(n)||n<0||n>1024)throw S.exception('Use 0 to 1024 bursts per emitter');
            return n;
        }
        if(name==='get_burstCount')return list.length;
        if(name==='set_burstCount'){
            count(a);
            while(list.length<a)list.push(burstData(burst()));
            list.length=a;return;
        }
        if(name==='SetBursts'){
            const length=count(b??a.length);
            if(length>a.length)throw S.exception('Burst source is too short');
            c.bursts=a.slice(0,length).map(burstData);return;
        }
        if(name==='GetBursts'){
            const n=Math.min(a.length,list.length);
            for(let i=0;i<n;i++)a[i]=burst(list[i]);
            return n;
        }
        if(!Number.isInteger(a)||a<0||a>=list.length)throw S.exception('Burst index out of range');
        if(name==='GetBurst')return burst(list[a]);
        list[a]=burstData(b);
    }
    const shapeNames=['Sphere','SphereShell','Hemisphere','HemisphereShell','Cone','Box','Mesh','ConeShell','ConeVolume',
        'ConeVolumeShell','Circle','CircleEdge','SingleSidedEdge','MeshRenderer','SkinnedMeshRenderer','BoxShell','BoxEdge','Donut','Rectangle','Sprite','SpriteRenderer'];
    function defaultShape(){
        return {enabled:true,type:'Cone',scale:[1,1,1],offset:[0,0,0],rotation:[0,0,0,1],radius:1,thickness:1,
            arc:Math.PI*2,angle:25*M.rad,length:5,donut:.2,random:0,spherical:0,scatter:0,align:false,
            arcMode:0,arcSpread:0,arcSpeed:1,radiusMode:0,radiusSpread:0,radiusSpeed:1,
            meshShapeType:0,meshSpawnMode:0,meshSpawnSpeed:1,meshSpawnSpread:0,textureClipChannel:3,
            textureColorAffectsParticles:true,textureAlphaAffectsParticles:true,textureBilinearFiltering:true};
    }
    function shapeParam(c,k,read,a){
        const d=c.shape;
        if(k==='randomDirection'){
            if(read)return +(d.random>=.5);
            d.random=a?1:0;return;
        }
        if(k==='box')k='scale';
        if(k==='boxThickness'){
            if(read)return v(...(d.boxThickness||[0,0,0]));
            d.boxThickness=[clamp(a.x),clamp(a.y),clamp(a.z)];return;
        }
        if(k==='shapeType'){
            if(read)return shapeNames.indexOf(d.type);
            if(!shapeNames[a])throw S.exception('Invalid particle shape');
            d.type=shapeNames[a];return;
        }
        if(fx.surfaces&&/mesh|sprite|texture|normalOffset/i.test(k))return fx.surfaces.field(d,k,read,a);
        if(k==='position'||k==='scale'||k==='rotation'){
            const key=k==='position'?'offset':k;
            if(k==='rotation'){
                if(read)return d.rotationDegrees?v(...d.rotationDegrees):M.angles(M.vec(d.rotation));
                d.rotationDegrees=ar(a);d.rotation=ar(M.euler(a));return;
            }
            if(read)return v(...d[key]);
            d[key]=ar(a);return;
        }
        if(k==='arc'||k==='angle'){
            if(read)return d[k]*M.deg;
            d[k]=clamp(a,0,k==='arc'?360:90)*M.rad;return;
        }
        const prop={radiusThickness:'thickness',donutRadius:'donut',alignToDirection:'align',
            randomDirectionAmount:'random',sphericalDirectionAmount:'spherical',randomPositionAmount:'scatter'}[k]||k;
        if(read)return typeof d[prop]==='boolean'?+d[prop]:d[prop];
        d[prop]=prop==='align'||prop==='enabled'?!!a:['random','spherical','thickness','arcSpread','radiusSpread'].includes(prop)?clamp(a):
            prop.endsWith('Mode')?clamp(a|0,0,3):Math.max(0,a);
    }
    const renderModes=['Billboard','Stretch','HorizontalBillboard','VerticalBillboard','Mesh','None'];
    const spaces=['View','World','Local','Facing','Velocity'];
    const renderDefaults={allowRoll:true,applyActiveColorSpace:true,enableGPUInstancing:true,
        cameraVelocityScale:0,minParticleSize:0,maxParticleSize:.5,shadowBias:0,sortingFudge:0};
    function renderer(n,name,args){
        const a=args[0];
        if(name==='BakeMesh'||name==='BakeTexture'||name.includes('Trail')||name.endsWith('_trailMaterial')||name.includes('VertexStreams'))
            return fx.trails.renderer(n,name,args);
        const c=n.fx.cfg,read=name.startsWith('get_'),k=name.slice(4);
        if(k==='mesh'||k==='meshDistribution'||name==='SetMeshes'||name==='GetMeshes'||
           name==='SetMeshWeightings'||name==='GetMeshWeightings')return fx.models.change(c,name,args);
        if(k==='maskInteraction'){
            if(S.spriteMasks)return S.spriteMasks.call(n,name,null,a);
            if(read)return n.maskInteraction||0;
            n.maskInteraction=a;return;
        }
        if(Object.prototype.hasOwnProperty.call(renderDefaults,k)){
            const initial=renderDefaults[k];
            if(read)return +(c[k]??initial);
            c[k]=typeof initial==='boolean'?!!a:a;return;
        }
        if(k==='normalDirection'){
            if(read)return c.normalDirection??1;
            c.normalDirection=a;return;
        }
        if(k==='renderMode'){
            if(read)return renderModes.indexOf(c.mode);
            if(!renderModes[a])throw S.exception('Unknown particle render mode');
            c.mode=renderModes[a];return;
        }
        if(k==='alignment'){
            if(read)return spaces.indexOf(c.align);
            c.align=spaces[a]||'View';return;
        }
        if(k==='meshCount')return c.models?.filter(m=>m&&(m.id!=null||m.source&&!m.source.$dead)).length||0;
        if(k==='sortMode'){
            if(read)return c.particleSort||0;
            c.particleSort=clamp(a|0,0,6);return;
        }
        if(k==='pivot'||k==='flip'){
            const field=k==='flip'?'flipUV':'pivot';
            if(read)return v(...(c[field]||[]));
            c[field]=ar(a);return;
        }
        const values=c.stretchOptions||(c.stretchOptions=c.stretch||{length:2,velocity:0,free:false,rotate:true});
        const key={lengthScale:'length',velocityScale:'velocity',freeformStretching:'free',rotateWithStretchDirection:'rotate'}[k];
        if(!key)throw S.exception('Unknown particle renderer operation '+name);
        if(read)return +values[key];
        values[key]=key==='free'||key==='rotate'?!!a:a;
    }
    function addEmitter(n){
        if(n.kind||n.fx)throw S.exception('A renderer is already attached to '+n.name);
        n.parts=[{color:color(),transparent:true}];n.kind='ParticleSystemRenderer';n.visible=true;
        S.attach(n,n.kind);
        fx.attach(n,{duration:5,loop:true,auto:true,prewarm:false,delay:0,life:5,speed:5,size:1,spin:0,flip:0,
            tint:[1,1,1,1],gravity:0,speedScale:1,world:false,scale:'Local',unscaled:false,capacity:1000,stop:'None',
            seed:0,emitting:true,rate:10,distance:0,bursts:[],shape:defaultShape(),frames:[{texture:null,uv:[0,0,1,1]}],
            align:'View',mode:'Billboard',pivot:[0,0,0]});
        fx.enable(n,S.active(n));
        return n.fx.c;
    }
    const main={startSize:'size',startSizeX:'size',startSizeY:'height',startSizeZ:'depth',startRotationX:'spinX',startRotationY:'spinY',startLifetime:'life',startSpeed:'speed',startDelay:'delay',gravityModifier:'gravity',startRotation:'spin',startRotationZ:'spin'};
    const emission={rateOverTime:'rate',rate:'rate',rateOverDistance:'distance'};
    const limiter={limit:'speed',limitX:0,limitY:1,limitZ:2,drag:'drag'};
    const turbulence={strength:'strengthX',strengthX:'strengthX',strengthY:'strengthY',strengthZ:'strengthZ',
        remap:'remapX',remapX:'remapX',remapY:'remapY',remapZ:'remapZ',scrollSpeed:'scrollSpeed',
        positionAmount:'positionAmount',rotationAmount:'rotationAmount',sizeAmount:'sizeAmount'};
    const options={separateAxes:'axes',multiplyDragByParticleSize:'bySize',multiplyDragByParticleVelocity:'bySpeed'};
    function spriteFrame(s,image){
        if(!s)return image;
        const fallback=[0,0,1,1],tex=S.visual.texture(s.texture);
        const width=tex?.sourceWidth||tex?.width,height=tex?.sourceHeight||tex?.height;
        let uv=fallback;
        if(s.particleUV)uv=s.particleUV.slice();
        else if(s.uv?.length===4){
            const [w,h,x,y]=s.uv;
            uv=[x,y,x+w,y+h];
        }else if((s.textureRect||s.rect)&&width&&height){
            const [x,y,w,h]=s.textureRect||s.rect;
            uv=[x/width,y/height,(x+w)/width,(y+h)/height];
        }
        return {texture:s.texture,uv};
    }
    function updateSheet(c,sheet,name,args){
        const a=args[0],slots=sheet.slots||=[-1];
        if(name==='get_spriteCount')return slots.length;
        if(name!=='AddSprite'&&(a<0||a>=slots.length))
            throw S.exception('Sprite index exceeds the texture sheet','System.ArgumentOutOfRangeException');
        if(name==='GetSprite')return S.visual.sprites[slots[a]]||null;
        if(name==='AddSprite'){
            if(slots.length===1&&slots[0]===-1)slots[0]=a?.index??-1;
            else slots.push(a?.index??-1);
        }else if(name==='SetSprite')slots[a]=args[1]?.index??-1;
        else if(name==='RemoveSprite')slots.splice(a,1);
        const image=c.image||c.frames[0];
        c.frames=slots.map(id=>S.visual.sprites[id]).filter(Boolean).map(sprite=>spriteFrame(sprite,image));
        if(!c.frames.length)c.frames.push(image);
    }
    function moduleCall(f,type,name,x,args){
        const c=f.cfg,read=name.startsWith('get_'),a=args[0],k=name.slice(4);
        let fields,settings=c;
        const prop=(name,value)=>{
            if(read)return value;
            c[name]=a;
        };
        const flag=(name,fallback=false)=>{
            if(read)return +(c[name]??fallback);
            c[name]=!!a;
        };
        function interval(owner,name,defaults){
            if(read)return M.v2(...(owner[name]||defaults));
            owner[name]=[a.x,a.y];
        }
        function ink(owner,key){
            if(read)return paint(owner[key]||[1,1,1,1]);
            owner[key]=colors(a);
        }
        switch(type){
            case 'ParticleSystem+TrailModule':{
                settings=fx.trails.settings(f);
                if(k==='colorOverLifetime'||k==='colorOverTrail')return ink(settings,k);
                if(k==='textureScale')return interval(settings,k,[1,1]);
                if(k!=='lifetime'&&k!=='lifetimeMultiplier'&&k!=='widthOverTrail'&&k!=='widthOverTrailMultiplier')
                    return fx.trails.option(f,k,read,a);
                fields={lifetime:'lifetime',widthOverTrail:'widthOverTrail'};break;
            }
            case 'ParticleSystem+ShapeModule':
                settings=c.shape||(c.shape={...defaultShape(),enabled:false});
                if(!k.includes('Speed'))return shapeParam(c,k,read,a);
                fields={arcSpeed:'arcSpeed',radiusSpeed:'radiusSpeed',meshSpawnSpeed:'meshSpawnSpeed'};break;
            case 'ParticleSystem+ForceOverLifetimeModule':
            case 'ParticleSystem+VelocityOverLifetimeModule':{
                const force=type.includes('+Force'),key=force?'force':'velocity';
                const on=key+'On';
                if(k==='enabled'){
                    if(!read&&a&&!c[key])c[key]=[0,0,0];
                    return flag(on,!!c[key]);
                }
                if(k==='space')return flag(key+'World');
                if(k==='randomized')return flag('forceRandom');
                if(c[on]===undefined)c[on]=!!c[key];
                const vector=k.startsWith('orbitalOffset')?'orbitCenter':k.startsWith('orbital')?'orbit':key;
                if(k.startsWith('speedModifier')||k.startsWith('radial')){
                    if(c.modifier===undefined)c.modifier=1;
                    fields={speedModifier:'modifier',radial:'radial'};break;
                }
                settings=c[vector]||(c[vector]=[0,0,0]);
                const axis=k.replace(/Multiplier$/,'').slice(-1).toLowerCase();
                fields={[k.replace(/Multiplier$/,'')]:'xyz'.indexOf(axis)};
                break;
            }
            case 'ParticleSystem+TextureSheetAnimationModule':{
                if(!c.sheet){
                    c.sheet={enabled:!!(c.tiles||c.frames?.length>1),mode:c.frames?.length>1?1:0,time:c.sheetRange?1:c.fps!=null?2:0,
                        animation:+(c.row!==undefined),rowMode:c.row===-2?2:c.row>=0?0:1,rowIndex:Math.max(0,c.row||0),
                        fps:c.fps??30,range:c.sheetRange||[0,1],x:c.tiles?.[0]||1,y:c.tiles?.[1]||1};
                    if(c.frame==null)c.frame={factor:.9999,max:S.curves.decode({$curve:[[0,0,1,1],[1,1,1,1]]})};
                }
                const sheet=c.sheet;
                if(k==='useRandomRow'){
                    if(read)return +(sheet.rowMode===1);
                    sheet.rowMode=+!!a;return;
                }
                if(k==='flipU'||k==='flipV'){
                    const axis=k==='flipU'?0:1;
                    if(read)return c.flipUV?.[axis]??0;
                    (c.flipUV??=[0,0,0])[axis]=a;return;
                }
                c.image??=c.frames[0];
                if(k==='speedRange')return interval(sheet,'range',[0,1]);
                if(k==='cycleCount'){
                    if(read)return c.cycles??1;
                    c.cycles=Math.max(0,a|0);return;
                }
                if(k==='spriteCount'||name.endsWith('Sprite'))return updateSheet(c,sheet,name,args);
                if(k==='uvChannelMask'){
                    if(read)return sheet.uvChannelMask??-1;
                    sheet.uvChannelMask=a|0;return;
                }
                if(k.startsWith('frameOverTime')||k.startsWith('startFrame')){
                    fields={frameOverTime:'frame',startFrame:'startFrame'};break;
                }
                const key={numTilesX:'x',numTilesY:'y',timeMode:'time'}[k]||k;
                if(read)return +sheet[key];
                sheet[key]=key==='enabled'?!!a:key==='x'||key==='y'?clamp(a|0,1,65535):Math.max(0,a);
                return;
            }
            case 'ParticleSystem+NoiseModule':
                fields=turbulence;
                settings=c.noise||(c.noise=S.turbulence.defaults());
                break;
            case 'ParticleSystem+LimitVelocityOverLifetimeModule':
                fields=limiter;
                settings=c.limit||(c.limit={enabled:false,speed:1,drag:0,dampen:0,bySize:true,bySpeed:true,axes:false,world:false});
                if(!settings.each)settings.each=[settings.speed,settings.speed,settings.speed];
                break;
            case 'ParticleSystem+InheritVelocityModule':
                fields={curve:'curve'};
                settings=c.inherit||(c.inherit={enabled:false,mode:0,curve:0});
                break;
            case 'ParticleSystem+EmissionModule':
                // Unity keeps the deprecated selector fixed at Time.
                if(k==='type')return read?0:undefined;
                if(name.includes('Burst')||k==='burstCount')return schedule(c,name,args);
                fields=emission;break;
            case 'ParticleSystem+MainModule':
                if(k==='customSimulationSpace'){
                    if(read)return S.map[c.customSpace]?.components.Transform||null;
                    c.customSpace=a?.$node?.id||0;return;
                }
                if(k==='cullingMode'){
                    if(read)return c.cullingMode||0;
                    if(c.cullingMode!==a){c.cullingMode=clamp(a|0,0,3);f.skipped=0}
                    return;
                }
                if(k==='duration'){
                    if(read)return c.duration;
                    if(f.running&&!f.paused)throw S.exception('Stop the particle system before changing duration');
                    c.duration=clamp(a,.0001,100000);return;
                }
                if(k==='gravitySource')return flag('gravity2');
                if(k==='useUnscaledTime')return flag('unscaled');
                if(k==='prewarm')return flag('prewarm');
                if(k==='stopAction'){
                    const names=['None','Disable','Destroy','Callback'];
                    if(read)return Math.max(0,names.indexOf(c.stop));
                    c.stop=names[a]||names[0];return;
                }
                if(k==='emitterVelocityMode'){
                    if(read)return c.motionMode??1;
                    c.motionMode=a;
                    if(a!==2)f.overrideMotion=null;
                    return;
                }
                if(k==='emitterVelocity'){
                    if(read)return copy(f.overrideMotion||f.motion||v());
                    f.overrideMotion=copy(a);return;
                }
                if(k==='startSize3D')return flag('size3D',c.height!==undefined);
                if(k==='startRotation3D')return flag('rotate3D');
                if(k==='ringBufferMode'){
                    if(read)return c.ringBufferMode||0;
                    const mode=clamp(a|0,0,2);
                    if(mode!==c.ringBufferMode){
                        c.ringBufferMode=mode;f.cursor=0;
                        if(f.items.length>c.capacity)fx.replace(f,f.items.filter(p=>!p.leaving));
                    }
                    return;
                }
                if(k==='ringBufferLoopRange')return interval(c,k,[0,1]);
                if(k==='flipRotation'||k==='randomizeRotationDirection')return prop('flip',c.flip||0);
                if(k==='scalingMode'){
                    const modes=['Hierarchy','Local','Shape'];
                    if(read)return Math.max(0,modes.indexOf(c.scale));
                    c.scale=modes[a]||modes[0];return;
                }
                fields=main;break;
            case 'ParticleSystem+ColorOverLifetimeModule':
                if(k==='enabled')return flag('colorOn',c.colorLife!=null);
                if(!read&&c.colorOn===undefined)c.colorOn=c.colorLife!=null;
                return ink(c,'colorLife');
            case 'ParticleSystem+SizeOverLifetimeModule':
                if(k==='enabled')return flag('sizeOn',c.sizeLife!==undefined);
                if(k==='separateAxes')return flag('sizeAxes',c.heightLife!==undefined);
                fields={size:'sizeLife',x:'sizeLife',y:'heightLife',z:'depthLife'};break;
            case 'ParticleSystem+RotationOverLifetimeModule':
                if(k==='enabled')return flag('rotationOn',c.rotationLife!==undefined);
                if(k==='separateAxes')return flag('rotationAxes',c.tiltX!==undefined);
                fields={x:'tiltX',y:'tiltY',z:'rotationLife'};break;
            case 'ParticleSystem+SizeBySpeedModule':
            case 'ParticleSystem+RotationBySpeedModule':
            case 'ParticleSystem+ColorBySpeedModule':
            case 'ParticleSystem+LifetimeByEmitterSpeedModule':{
                const key=type.includes('+Size')?'sizeSpeed':type.includes('+Color')?'colorSpeed':
                    type.includes('+Rotation')?'rotationSpeed':'lifeSpeed';
                const base=key==='sizeSpeed'?1:0;
                settings=c[key]||(c[key]={enabled:false,x:base,y:base,z:base,curve:1,range:[0,1],separateAxes:false});
                if(k==='range')return interval(settings,'range',[0,1]);
                if(k==='color')return ink(settings,'tint');
                if(k==='enabled'||k==='separateAxes'){
                    if(read)return k==='enabled'?+(settings.enabled!==false):+!!settings.separateAxes;
                    settings[k]=!!a;return;
                }
                fields={x:'x',y:'y',z:'z',size:'x',curve:'curve'};break;
            }
            case 'ParticleSystem+CollisionModule':{
                settings=c.contacts||(c.contacts={enabled:false,world:false,planes:[],bounce:1,dampen:0,lifetimeLoss:0,
                    dynamic:true,mask:-1,minKillSpeed:0,maxKillSpeed:10000,radiusScale:1,messages:false});
                const defaults={mode:0,maxCollisionShapes:256,colliderForce:0,
                    quality:0,voxelSize:.5,enableInteriorCollisions:false,
                    multiplyColliderForceByCollisionAngle:true,multiplyColliderForceByParticleSize:true,
                    multiplyColliderForceByParticleSpeed:true};
                if(Object.prototype.hasOwnProperty.call(defaults,k)){
                    if(read)return +(settings[k]??defaults[k]);
                    settings[k]=typeof defaults[k]==='boolean'?!!a:k==='mode'?+(a===1):
                        k==='maxCollisionShapes'?Math.max(0,a|0):k==='quality'?clamp(a|0,0,2):
                        k==='voxelSize'?Math.max(.0001,a):a;
                    return;
                }
                const planes=settings.planes||(settings.planes=[]);
                if(k==='planeCount'||k==='maxPlaneCount')return planes.length;
                if(name==='GetPlane')return S.map[planes[a]]?.components.Transform||null;
                if(name==='SetPlane'||name==='AddPlane'){
                    const i=name==='AddPlane'?planes.length:a;
                    if(i<0||i>255)throw S.exception('Invalid particle collision plane index');
                    planes[i]=args[args.length-1]?.$node?.id||0;return;
                }
                if(name==='RemovePlane'){
                    const i=typeof a==='number'?a:planes.indexOf(a?.$node?.id);
                    if(i>=0&&i<planes.length)planes.splice(i,1);
                    return;
                }
                const key={type:'world',collidesWith:'mask',sendCollisionMessages:'messages',enableDynamicColliders:'dynamic'}[k]||k;
                if(['radiusScale','minKillSpeed','maxKillSpeed','mask','world','enabled','dynamic','messages'].includes(key)){
                    if(read)return +settings[key];
                    settings[key]=typeof settings[key]==='boolean'?!!a:key==='mask'?a|0:Math.max(key==='radiusScale'?.0001:0,a);
                    return;
                }
                fields={bounce:'bounce',dampen:'dampen',lifetimeLoss:'lifetimeLoss'};break;
            }
            default:throw Error('Invalid particle module '+type);
        }
        if(k==='startColor'){
            if(read)return paint(c.tint);
            c.tint=colors(a);return;
        }
        if(k==='simulationSpace'||k==='space'){
            if(read)return settings.custom?2:+!!settings.world;
            if(k==='simulationSpace')settings.custom=a===2;
            settings.world=a===1;return;
        }
        const field=fields[k.replace(/Multiplier$/,'')];
        if(field!==undefined){
            if(typeof field==='number'&&settings.each)settings=settings.each;
            const raw=settings[field]??(field==='height'||field==='depth'?c.size:fields.size==='sizeLife'?1:0);
            if(!read&&settings===c){
                if(fields.size==='sizeLife'&&c.sizeOn===undefined)c.sizeOn=c.sizeLife!==undefined;
                if(fields.z==='rotationLife'&&c.rotationOn===undefined)c.rotationOn=c.rotationLife!==undefined;
            }
            if(k.endsWith('Multiplier')){
                if(read)return typeof raw==='number'?raw:Array.isArray(raw)?raw[1]:raw.factor;
                if(typeof raw==='number')settings[field]=a;
                else if(Array.isArray(raw))settings[field]=[raw[0],a]; // TwoConstants exposes its maximum as the multiplier.
                else raw.factor=a;
            }else if(read)return moduleCurve(raw);
            else settings[field]=pack(a);
            if(field==='dampen'&&settings===c.contacts){
                const entry=settings[field];
                if(typeof entry==='number')settings[field]=clamp(entry);
                else if(Array.isArray(entry))settings[field]=entry.map(x=>clamp(x));
            }
            if(field==='delay'&&!f.running&&!f.paused&&!f.elapsed)
                f.wait=Math.max(0,fx.value(c.delay,0,.5));
            if(field==='startFrame'||field==='frame'){
                const entry=settings[field],limit=x=>clamp(x,0,.9999);
                if(typeof entry==='number')settings[field]=limit(entry);
                else if(Array.isArray(entry))settings[field]=entry.map(limit);
                else entry.factor=limit(entry.factor);
            }
            return;
        }
        if(fields===turbulence){
            if(read)return typeof settings[k]==='boolean'?+settings[k]:settings[k];
            if(k==='quality'||k==='octaveCount')settings[k]=clamp(a|0,k==='quality'?0:1,k==='quality'?2:4);
            else if(k==='frequency'||k==='octaveScale'||k==='octaveMultiplier')settings[k]=Math.max(0,a);
            else settings[k]=!!a;
            return;
        }
        if(settings!==c){
            const key=options[k]||k;
            if(read)return typeof settings[key]==='boolean'?+settings[key]:settings[key];
            settings[key]=key==='dampen'?clamp(a):key==='mode'?a:!!a;return;
        }
        return fx.call(type,name,x,args);
    }
    // Older games use ParticleSystem properties directly. Route these
    // through the module implementation so changes made via either API
    // share curve modes, capacity limits, and simulation state.
    const emitterFields={
        duration:'duration',loop:'loop',playOnAwake:'playOnAwake',maxParticles:'maxParticles',
        simulationSpace:'simulationSpace',scalingMode:'scalingMode',playbackSpeed:'simulationSpeed',
        startSpeed:'startSpeedMultiplier',startSize:'startSizeMultiplier',startRotation:'startRotationMultiplier',
        startLifetime:'startLifetimeMultiplier',startDelay:'startDelayMultiplier',gravityModifier:'gravityModifierMultiplier',
        enableEmission:'enabled',startColor:'startColor',startRotation3D:'startRotation3D',emissionRate:'rateOverTimeMultiplier'
    };
    function emitterProperty(f,x,name,args){
        const k=name.slice(4),a=args[0],prefix=name.slice(0,4),read=prefix==='get_';
        const take=(field,value,emission=false)=>moduleCall(f,
            emission?'ParticleSystem+EmissionModule':'ParticleSystem+MainModule',prefix+field,x,read?[]:[value]);
        if(k==='startRotation3D'){
            if(read)return v(take('startRotationXMultiplier'),take('startRotationYMultiplier'),take('startRotationZMultiplier'));
            take('startRotationXMultiplier',a.x);take('startRotationYMultiplier',a.y);take('startRotationZMultiplier',a.z);return;
        }
        if(k==='startColor'){
            if(read)return take('startColor').colorMax;
            return take('startColor',paint(ar(a)));
        }
        // Unlike rateMultiplier, assigning emissionRate replaces a range
        // or a curve with a new constant.
        if(k==='emissionRate'&&!read)return take('rateOverTime',curve(a),true);
        return take(emitterFields[k],a,k==='enableEmission'||k==='emissionRate');
    }
    function legacyEmission(args){
        if(args.length===1)return args[0];
        const [position,velocity,size,lifetime,startColor]=args;
        return {...zero(particleType),position,velocity,startSize3D:v(size,size,size),
            remainingLifetime:lifetime,startLifetime:lifetime,startColor,randomSeed:5,euler:true};
    }
    function call(type,name,target,x,args){
        const value=invoke(type,name,target,x,args);
        const fx=x?.$node?.fx;
        if(fx&&(fx.running||fx.paused)&&(
            type==='ParticleSystem'&&(name.startsWith('set_')||name==='SetParticles'||
                name==='SetParticlesAndTrails'||name==='SetTrails'||name==='SetCustomParticleData')||
            type.endsWith('Module')&&/^(set_|Set|Add|Remove)/.test(name)))fx.procedural=false;
        return value;
    }
    function invoke(type,name,target,x,args){
        if(type==='ParticleSystem'){
            if(name==='SetMaximumPreMappedBufferCounts')return fx.bufferLimit(args[0],args[1]);
            if(name==='ResetPreMappedBufferMemory')return fx.resetBuffers();
        }
        if(type==='ParticleSystem+TriggerModule'&&name==='get_maxColliderCount')name='get_colliderCount';
        if(type==='ParticleSystemForceField')return fx.fields.access(x,name,args,moduleCurve,pack);
        if(type==='ParticleSystem+ExternalForcesModule'||name==='get_externalForces')return fx.fields.external(x.$node.fx,name,args,moduleCurve,pack);
        if(type==='ParticleSystem+LightsModule'||name==='get_lights')return fx.fields.lights(x.$node.fx,name,args,moduleCurve,pack);
        if(type==='ParticleSystem+ColliderData')return fx.triggers.info(x,name,args);
        if(type==='ParticleSystem+TriggerModule'||name==='get_trigger')return fx.triggers.component(x.$node.fx,name,args);
        if(type===burstType)return burstCall(name,target,x,args);
        if(type===curveType||type===paintType)return range(type,name,target,x,args);
        if(type===paramsType||type===particleType)return particle(type,name,x,args[0]);
        if(type==='ParticleSystem+Trails'){
            if(name==='get_capacity')return x.capacity;
            if(args[0]<0)throw S.exception('Expected nonnegative capacity','System.ArgumentOutOfRangeException');
            x.capacity=args[0]|0;
            if(target?.$ref)S.write(target,x);
            return;
        }
        const f=x.$node.fx;
        if(type==='ParticleSystem+SubEmittersModule'){
            if(/^(get|set)_(birth|collision|death)[01]$/.test(name))
                throw S.exception('The method or operation is not implemented.','System.NotImplementedException');
            return fx.links.call(f,name,args);
        }
        if(type==='ParticleSystem+CustomDataModule')return custom(f,name,args);
        if(type!=='ParticleSystem')return moduleCall(f,type,name,x,args);
        if((name.startsWith('get_')||name.startsWith('set_'))&&Object.prototype.hasOwnProperty.call(emitterFields,name.slice(4)))
            return emitterProperty(f,x,name,args);
        if(name==='Emit'&&(args.length===5||args.length===1&&typeof args[0]==='object'))
            return fx.call(type,name,x,[legacyEmission(args),1,true]);
        if(name==='get_trails')return {$type:'ParticleSystem+TrailModule',$node:f.n};
        if(name==='GetTrails')return fx.trails.capture(f,args[0]);
        if(name==='SetTrails')return fx.trails.restore(f,args[0]);
        if(name==='SetParticlesAndTrails')return transfer(f,name,[args[0],args[2],args[3],args[1]]);
        if(name==='get_customData')return {$type:'ParticleSystem+CustomDataModule',$node:f.n};
        if(name==='GetCustomParticleData'||name==='SetCustomParticleData'){
            const [list,stream]=args;
            if(!Array.isArray(list)||(stream!==0&&stream!==1))throw S.exception('Expected particle data and a custom stream');
            const key=stream===0?'customData1':'customData2';
            if(name==='GetCustomParticleData'){
                list.length=0;
                for(const p of f.items)list.push(p[key]?copy(p[key]):M.q(0,0,0,0));
                return list.length;
            }
            for(let i=0;i<Math.min(list.length,f.items.length);i++)f.items[i][key]=copy(list[i]);
            return;
        }
        if(name==='GetParticles'||name==='SetParticles')return transfer(f,name,args);
        // The column storage is already present on a live particle. Fill
        // uninitialized data without erasing previously supplied entries.
        if(name==='AllocateAxisOfRotationAttribute'){
            for(const p of f.items)p.axis??=v();
            return;
        }
        if(name==='AllocateCustomDataAttribute'){
            const key=args[0]===0?'customData1':'customData2';
            for(const p of f.items)p[key]??=M.q(0,0,0,0);
            return;
        }
        if(name==='AllocateMeshIndexAttribute')return;
        if(['get_noise','get_limitVelocityOverLifetime','get_inheritVelocity','get_colorOverLifetime',
            'get_rotationOverLifetime','get_sizeOverLifetime','get_sizeBySpeed','get_rotationBySpeed',
            'get_colorBySpeed','get_lifetimeByEmitterSpeed','get_collision','get_velocityOverLifetime',
            'get_forceOverLifetime','get_shape','get_textureSheetAnimation'].includes(name)){
            return {$type:'ParticleSystem+'+name[4].toUpperCase()+name.slice(5)+'Module',$node:f.n};
        }
        if(name==='get_emitterVelocity')return copy(f.overrideMotion||f.motion||v());
        if(name==='set_emitterVelocity'){f.overrideMotion=copy(args[0]);return}
        return fx.call(type,name,x,args);
    }
    function decode(raw){
        if(raw.$burst)return burst(S.decode(raw.$burst));
        if(raw.$range!==undefined)return curve(S.decode(raw.$range));
        if(raw.$paint)return paint(S.decode(raw.$paint));
        const p=raw.$particle;
        return {$type:particleType,$struct:true,position:v(...p[0]),velocity:v(...p[1]),animatedVelocity:v(...p[2]),
            remainingLifetime:S.decode(p[3]),startLifetime:S.decode(p[4]),startColor:color(...p[5]),randomSeed:p[6],
            startSize3D:v(...p[7]),rotation3D:v(...p[8]),angularVelocity3D:v(...p[9]),axisOfRotation:p[10]?v(...p[10]):v()};
    }
    return {call,override,zero,decode,addEmitter,renderer,restore,snapshot};
}
