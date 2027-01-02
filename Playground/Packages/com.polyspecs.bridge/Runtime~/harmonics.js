// Unity stores the coefficients of a quadratic in a 3 x 9 array. Keep
// the native field order for copies, boxed values and serialized fields.
function polyHarmonics(M,S){
    const type='Rendering.SphericalHarmonicsL2',f=Math.fround,rgb=['r','g','b'];
    const keys=Array.from({length:27},(_,i)=>'sh'+rgb[(i/9)|0]+(i%9));
    function empty(values){
        const p={$type:type,$struct:true};
        for(let i=0;i<27;i++)p[keys[i]]=values?f(values[i]):0;
        return p;
    }
    function equal(a,b){
        if(b?.$type!==type)return false;
        for(const k of keys)if(a[k]!==b[k])return false;
        return true;
    }
    function hash(p){
        let h=17;
        for(const k of keys)h=(Math.imul(h,23)+M.floatHash(p[k]))|0;
        return h;
    }
    function scale(p,s){
        const q=empty();
        for(const k of keys)q[k]=f(p[k]*s);
        return q;
    }
    function evaluate(p,d){
        const {x,y,z}=d,w=3*z*z-1,t=x*x-y*y;
        const c=M.color();
        for(let i=0;i<3;++i){
            const k=i*9;
            c[rgb[i]]=f(p[keys[k]]+y*p[keys[k+1]]+z*p[keys[k+2]]+x*p[keys[k+3]]+
                x*y*p[keys[k+4]]+y*z*p[keys[k+5]]+w*p[keys[k+6]]+z*x*p[keys[k+7]]+t*p[keys[k+8]]);
        }
        return c;
    }
    function directional(p,d,c,intensity){
        // Cosine-convolved L2 basis, with Unity's normalization. The API
        // accepts a non-unit direction and evaluates it as supplied.
        const {x,y,z}=d,l1=f(.941176355),l2=f(1.76470578);
        const basis=[f(.4705882),l1*y,l1*z,l1*x,l2*x*y,l2*y*z,
            f(.14705883)*(3*z*z-1),l2*z*x,f(.441176444)*(x*x-y*y)];
        for(let i=0;i<3;++i){
            const gain=f(c[rgb[i]]*intensity);
            for(let j=0;j<9;++j){
                const k=keys[9*i+j];
                p[k]=f(p[k]+f(gain*f(basis[j])));
            }
        }
    }
    let divideBakedOutputByPI=true;
    function call(name,target,args){
        const p=S.get(target),[a,b,c]=args;
        switch(name){
            case 'Internal_SetSHOutputDividedByPI':divideBakedOutputByPI=!!a;return;
            case 'get_Item':case 'set_Item':{
                // The managed indexer switches on a single flattened offset.
                const k=keys[(Math.imul(a,9)+b)|0];
                if(!k)throw S.exception('Invalid spherical harmonic coefficient','System.IndexOutOfRangeException');
                if(name==='get_Item')return p[k];
                p[k]=f(c);return;
            }
            case 'Clear':for(const k of keys)p[k]=0;return;
            case 'AddAmbientLight':for(let i=0;i<3;++i){
                const k=keys[i*9],value=a[rgb[i]];
                p[k]=f(p[k]+(divideBakedOutputByPI?value:f(value*f(Math.PI))));
            }return;
            case 'AddDirectionalLight':directional(p,a,b,divideBakedOutputByPI?c:f(c*f(Math.PI)));return;
            case 'Evaluate':
                if(a==null||b==null)throw S.exception(a==null?'directions':'results','System.ArgumentNullException');
                if(a.length!==b.length)throw S.exception('Directions and results must be the same length','System.ArgumentException');
                for(let i=0;i<a.length;i++)b[i]=evaluate(p,a[i]);
                return;
            case 'GetHashCode':return hash(p);
            case 'Equals':return +equal(p,a?.$box?a.value:a);
            case 'op_Equality':return +equal(a,b);
            case 'op_Inequality':return +!equal(a,b);
            case 'op_Multiply':return typeof a==='number'?scale(b,a):scale(a,b);
            case 'op_Addition':{
                const r=empty();for(const k of keys)r[k]=f(a[k]+b[k]);return r;
            }
        }
        throw Error('Unsupported spherical harmonic operation '+name);
    }
    // Pack the same polynomial the forward shader evaluates in Unity space.
    // Unity supplies the seven shader vectors in A/B/C register order.
    // The Lens ambient pass uses a different B/C packing. Convert once
    // at draw binding time so GetVectorArray returns Unity's layout.
    function copyProbeArrays(block,sh,args){
        const src=args[0];
        if(!src)throw S.exception(sh?'lightProbes':'occlusionProbes','System.ArgumentNullException');
        const from=args[1]??0,to=args[2]??0,count=args[3]??src.length;
        if(from<0||to<0||count<0||from+count>src.length)
            throw S.exception('Invalid probe range','System.ArgumentOutOfRangeException');
        if(!count)return;
        if(!Number.isSafeInteger(to+count)||to+count>1048576)throw S.exception('Probe array exceeds the Lens allocation budget');
        const names=sh?['SHAr','SHAg','SHAb','SHBr','SHBg','SHBb','SHC']:['ProbesOcclusion'];
        const columns=names.map(name=>{
            const key='$array:@unity_'+name,old=block.values[key];
            const next=old?old.slice():[];
            // A previously submitted command or renderer may still own old.
            while(next.length<to)next.push(M.q(0,0,0,0));
            return {key,next};
        });
        for(let i=0;i<count;i++){
            const item=src[from+i],dest=to+i;
            if(!sh){columns[0].next[dest]=M.q(item.x,item.y,item.z,item.w);continue}
            for(let channel=0;channel<3;channel++){
                const k='sh'+rgb[channel];
                columns[channel].next[dest]=M.q(item[k+3],item[k+1],item[k+2],f(item[k+0]-item[k+6]));
                columns[channel+3].next[dest]=M.q(item[k+4],item[k+5],f(3*item[k+6]),item[k+7]);
            }
            columns[6].next[dest]=M.q(item.shr8,item.shg8,item.shb8,1);
        }
        for(const {key,next} of columns){
            block.values[key]=next;
            if(next.length)block.values[key.slice(7)]=M.copy(next[0]);
        }
    }
    function packed(p,reflection){
        const sky=[];
        for(const k of ['shr','shg','shb'])
            sky.push([p[k+3],p[k+1],p[k+2],p[k+0]-p[k+6]]);
        for(const k of ['shr','shg','shb'])sky.push([p[k+4],p[k+7],p[k+5],p[k+8]]);
        sky.push([3*p.shr6,3*p.shg6,3*p.shb6,reflection]);
        return sky;
    }
    const linear=v=>f(M.scalar('GammaToLinearSpace',[v]));
    function probe(env){
        if(env.ambientMode===4)return env.coefficients;
        if(env.ambientMode===0)return scale(env.coefficients,linear(env.ambientIntensity));
        const p=empty();
        for(const channel of rgb){
            const sky=linear(env.ambientSkyColor[channel]),prefix='sh'+channel;
            if(env.ambientMode===1){
                const ground=linear(env.ambientGroundColor[channel]),eq=linear(env.ambientEquatorColor[channel]);
                p[prefix+0]=f((sky+ground+4*eq)/6);
                p[prefix+1]=f((sky-ground)*Math.sqrt(2/27));
                p[prefix+6]=f((2*eq-sky-ground)*5/192);
                p[prefix+8]=f((2*eq-sky-ground)*5/64);
            }else p[prefix+0]=sky;
        }
        return p;
    }
    function instantiate(data){
        const state={...data,coefficients:empty(data.coefficients)};
        for(const k of ['ambientSkyColor','ambientEquatorColor','ambientGroundColor','subtractiveShadowColor'])
            state[k]=M.color(...data[k]);
        state.fog={...data.fog,color:M.color(...data.fog.color)};
        return state;
    }
    let current=null,sky=null;
    function update(){
        if(!current)return;
        current.light=probe(current);
        sky=packed(current.light,current.reflectionIntensity);
    }
    function use(scene){
        const src=scene?.entry?.illumination||S.doc.illumination;
        if(!src)return;
        if(scene){
            if(!scene.illumination)scene.illumination=instantiate(src);
            current=scene.illumination;
        }else current=instantiate(src);
        S.fog=current.fog;
        update();
    }
    function sun(){
        const lamp=typeof current.sun==='number'?S.component(S.map[current.sun],'Light'):current.sun;
        return lamp&&!lamp.$dead&&!lamp.$node?.dead?lamp:null;
    }
    function setting(name,a){
        const key=name.slice(4),k=key==='ambientLight'?'ambientSkyColor':key;
        if(name.startsWith('get_')){
            if(k==='sun'){
                const selected=sun();
                if(selected)return selected;
                // Automatic selection follows the active directional lamp
                // with the highest color-weighted intensity across scenes.
                let best=null,score=-Infinity;
                for(const n of S.lamps||[]){
                    const l=n.light;
                    if(n.prefab||n.dead||!l.enabled||l.type!=='Directional'||!S.active(n))continue;
                    const c=l.color,power=l.intensity*(.3*c.r+.59*c.g+.11*c.b);
                    if(power>score){best=S.component(n,'Light');score=power}
                }
                return best;
            }
            if(k==='skybox'){
                if(current.skybox?.$material)current.skybox=S.decode(current.skybox);
                return current.skybox&&!current.skybox.$dead?current.skybox:null;
            }
            if(k==='ambientProbe')return M.copy(current.light);
            return M.copy(current[k]);
        }
        if(k==='skybox'){
            if(!('bakedSkybox' in current))current.bakedSkybox=setting('get_skybox');
            current.skybox=a;
            return;
        }
        if(k==='ambientProbe')current.coefficients=M.copy(a);
        else if(k==='reflectionBounces')current[k]=Math.min(5,Math.max(1,a));
        else if(k==='defaultReflectionResolution'){
            let n=16;
            while(n<2048&&a>=n*1.5)n*=2;
            current[k]=n;
        }else current[k]=M.copy(a);
        if(k.startsWith('ambient')||k==='reflectionIntensity')update();
    }
    // The global environment supplies indirect light. A Camera's
    // Skybox overrides only its own background, never the light probe.
    function attach(n,data={}){
        if(n.components.Skybox)return null;
        const x=S.attach(n,'Skybox');
        x.$enabled=data.enabled!==false;
        x.material=data.material||null;
        return x;
    }
    function material(x){
        if(x.material?.$material)x.material=S.decode(x.material);
        return x.material&&!x.material.$dead?x.material:null;
    }
    function environment(n){
        if(!current)return null;
        const x=n?.components?.Skybox;
        const local=x?.$enabled&&material(x);
        const m=local||setting('get_skybox');
        const record=m&&current.skies?.[m.$skyKey??m.id];
        if(!record){
            if(local||!current.skyFaces)return null;
            return !('bakedSkybox' in current)||m&&m===current.bakedSkybox?current.skyFaces:null;
        }
        const values=m.values;
        const rotation=record.rotation??0;
        const yaw=record.rotation==null?0:((values['@_Rotation']??rotation)-rotation)*Math.PI/180;
        const exposure=record.exposure>0?(values['@_Exposure']??record.exposure)/record.exposure:1;
        const tint=values['@_Tint'];
        const gain=(k,i)=>tint&&record.tint?.[i]>0?exposure*linear(tint[k])/linear(record.tint[i]):exposure;
        return {...record,yaw,gain:[gain('r',0),gain('g',1),gain('b',2)]};
    }
    // Rotate the linear terms and the traceless quadratic form around
    // world Y. The result uses the same packing as a native ambientProbe.
    function project(faces){
        const p=empty(faces.probe),c=Math.cos(faces.yaw||0),s=Math.sin(faces.yaw||0);
        for(let i=0;i<3;i++){
            const k='sh'+rgb[i],a=faces.gain?.[i]??1;
            const y=p[k+1],z=p[k+2],x=p[k+3],xy=p[k+4],yz=p[k+5],b=p[k+6],zx=p[k+7],d=p[k+8];
            const xx=d-b,yy=-d-b,zz=2*b;
            p[k+0]=f(a*p[k+0]);p[k+1]=f(a*y);
            p[k+2]=f(a*(c*z+s*x));p[k+3]=f(a*(c*x-s*z));
            p[k+4]=f(a*(c*xy-s*yz));p[k+5]=f(a*(c*yz+s*xy));
            p[k+6]=f(a*(s*s*xx+c*c*zz+c*s*zx)/2);
            p[k+7]=f(a*(2*c*s*(xx-zz)+(c*c-s*s)*zx));
            p[k+8]=f(a*(c*c*xx+s*s*zz-c*s*zx-yy)/2);
        }
        return p;
    }
    let pending=null;
    function refresh(){
        const faces=environment(null);
        if(!faces?.probe&&setting('get_skybox'))
            throw S.exception('UpdateEnvironment requires an exported sky capture. Bind an authored sky material and rebuild with graphics enabled.');
        pending={scene:current,probe:faces?project(faces):empty()};
    }
    function tick(){
        if(!pending)return;
        const {scene,probe}=pending;pending=null;
        scene.coefficients=probe;
        if(scene===current)update();
    }
    use(null);
    return {empty,equal,hash,call,setting,use,keys,packed,copyProbeArrays,attach,material,environment,refresh,tick,
        get sky(){return sky},get explicitSun(){return sun()},get skyFaces(){return environment(null)}};
}
