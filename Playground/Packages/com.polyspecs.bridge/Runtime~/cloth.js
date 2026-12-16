// Physical coordinates are Unity meters in a rigid frame at the root bone.
// Skinning targets include scale and shear. Only the final upload mirrors Z.
function polyCloth(M,S){
    const {v,vec,copy,add,sub,scale,rotate,inv,composeMatrix,localMatrix,single}=M;
    const states=new Set(),settings=S.doc.fabric;
    const physics={clothGravity:vec(settings.gravity),interCollisionDistance:settings.interCollisionDistance,
        interCollisionStiffness:settings.interCollisionStiffness,interCollisionSettingsToggle:settings.interCollisionSettingsToggle};
    const empty=new Float32Array(0),ones=v(1,1,1);
    const one=(type,values)=>Object.assign({$type:type,$struct:true},values);
    const pair=(first=null,second=null)=>one('ClothSphereColliderPair',{first,second});
    const limit=(maxDistance=0,collisionSphereDistance=0)=>one('ClothSkinningCoefficient',{maxDistance,collisionSphereDistance});
    const bad=message=>{throw S.exception('Cloth: '+message,'System.ArgumentException')};
    let next=0,execute,output=empty,input=empty;
    function bytes(text,expected){
        const src=S.adapter.bytes(text);
        if(expected!==undefined&&src.byteLength!==expected)throw Error('Cloth buffer size mismatch');
        return new DataView(src.buffer,src.byteOffset,src.byteLength);
    }
    function send(data,result=empty){
        if(!execute){
            if(!S.adapter.openCloth)throw Error('Cloth requires a native module');
            execute=S.adapter.openCloth();
        }
        if(input.length!==data.length)input=new Float32Array(data.length);
        input.set(data);
        const code=execute(input.buffer,result.buffer);
        if(code!==result.length)throw Error('Native Cloth rejected operation '+data[0]+' ('+code+')');
    }
    function attach(n,d){
        const c=n.cloth=S.attach(n,'Cloth');
        c.$enabled=d.enabled;
        // The obsolete fields on Cloth are independent of the native
        // continuous collision and self-collision settings in Unity 6.
        c.selfCollision=!!d.selfCollision;c.useContinuousCollision=d.useContinuousCollision||0;
        const raw=d.limits?null:bytes(d.coefficients,d.count*8);
        const t=c.$fabric={n,c,d,count:d.count,id:0,dirty:false,reset:true,clear:true,blend:+c.$enabled,
            selected:d.selected.slice(),indices:d.indices.slice(),weights:d.weights.map(a=>vec(a)),version:0,
            maps:d.mapping.map(b=>{
                const source=bytes(b),list=new Uint16Array(source.byteLength/2);
                for(let i=0;i<list.length;i++){
                    list[i]=source.getUint16(2*i,true);
                    if(list[i]>=d.count)throw Error('Bad Cloth vertex index');
                }
                return list;
            })};
        c.coefficients=d.limits?d.limits.map(a=>limit(a[0],a[1])):Array.from({length:d.count},(_,i)=>limit(raw.getFloat32(i*8,true),raw.getFloat32(i*8+4,true)));
        for(const k of ['sleepThreshold','bendingStiffness','stretchingStiffness','damping','friction','collisionMassScale',
            'useGravity','enableContinuousCollision','useVirtualParticles','worldVelocityScale','worldAccelerationScale',
            'clothSolverFrequency','stiffnessFrequency','useTethers','selfCollisionDistance','selfCollisionStiffness'])c[k]=d[k];
        c.externalAcceleration=vec(d.externalAcceleration);c.randomAcceleration=vec(d.randomAcceleration);
        t.inverse=d.rig?.inverse.map(mat=>{
            // Inverse bind pose was encoded for Lens Skin in column order.
            const sign=(i,j)=>(i===2)!==(j===2)?-mat[i*4+j]:mat[i*4+j];
            return [0,1,2,3].map(i=>v(sign(i,0),sign(i,1),sign(i,2)));
        })||[];
        t.stream=new Float32Array(d.count*6);
        const source=bytes(d.geometry,d.count*24+d.faces*6);
        for(let i=0;i<d.count;i++)for(let j=0;j<3;j++){
            t.stream[3*i+j]=source.getFloat32(i*24+j*4,true);
            t.stream[3*(i+d.count)+j]=source.getFloat32(i*24+12+j*4,true);
        }
    }
    // Destroy(Cloth) leaves its renderer intact. Its draw buffers
    // still require CPU skinning, also on clones without the component.
    function detach(n){
        const c=n.cloth,t=c.$fabric;
        c.$dead=true;
        delete n.components.Cloth;
        c.$enabled=false;t.fade=null;t.blend=0;t.frozen=null;
        c.capsuleColliders=[];c.sphereColliders=[];
    }
    function snapshot(n){
        const c=n.cloth,t=c.$fabric;
        const vector=p=>[p.x,p.y,p.z];
        function ref(v){
            if(!v||v.$dead||v.$node.dead)return null;
            const node=v.$node,i=node.shapes.findIndex(shape=>shape.component===v);
            return i<0?null:{$id:node.id,kind:v.$type,$shape:i};
        }
        const d={...t.d,enabled:c.$enabled,removed:!!c.$dead,
            limits:c.coefficients.map(a=>[a.maxDistance,a.collisionSphereDistance]),
            selected:t.selected.slice(),weights:t.weights.map(vector),indices:t.indices.slice(),
            externalAcceleration:vector(c.externalAcceleration),randomAcceleration:vector(c.randomAcceleration),
            capsules:c.capsuleColliders.map(ref),spheres:c.sphereColliders.map(p=>[ref(p.first),ref(p.second)])};
        for(const k of ['sleepThreshold','bendingStiffness','stretchingStiffness','damping','friction','collisionMassScale',
            'useGravity','enableContinuousCollision','useVirtualParticles','worldVelocityScale','worldAccelerationScale',
            'clothSolverFrequency','stiffnessFrequency','useTethers','selfCollisionDistance','selfCollisionStiffness',
            'selfCollision','useContinuousCollision'])d[k]=c[k];
        return d;
    }
    function hydrate(n,remap){
        const c=n.cloth,t=c.$fabric;
        c.capsuleColliders=t.d.capsules.map(ref=>S.decode(ref,remap));
        c.sphereColliders=t.d.spheres.map(([a,b])=>pair(S.decode(a,remap),S.decode(b,remap)));
        if(t.d.removed)detach(n);
        if(!n.prefab)states.add(t);
    }
    function remove(n){
        const t=n.cloth.$fabric;
        if(t.id){send([4,t.id]);t.id=0}
        states.delete(t);
    }
    function config(data,t){
        const c=t.c;
        data.push(t.selected.length,t.indices.length/4,t.weights.length,+(c.useVirtualParticles>0));
        for(const k of c.coefficients)data.push(k.maxDistance,k.collisionSphereDistance);
        for(const i of t.selected)data.push(i);
        for(const w of t.weights)data.push(w.x,w.y,w.z);
        for(const i of t.indices)data.push(i);
    }
    function basis(t){
        const n=t.n,root=S.map[n.skin?.root]||n;
        const pose=S.unityWorld(root);
        t.frame={p:pose.p,q:pose.q,s:ones};
        t.toFrame=localMatrix(t.frame,true);
        t.toRenderer=composeMatrix(S.unityMatrix(n,true),localMatrix(t.frame));
    }
    function matrices(data,t){
        // With no skin weights the mesh still follows the renderer and
        // its scale. Use a single identity bind pose in that case.
        const n=t.n,count=t.inverse.length||1;
        for(let i=0;i<count;i++){
            const bone=t.inverse.length?S.map[n.skin.bones[i]]:n;
            if(!bone||bone.dead)throw Error('Missing Cloth bone '+i);
            let m=composeMatrix(t.toFrame,S.unityMatrix(bone));
            if(t.inverse.length)m=composeMatrix(m,t.inverse[i]);
            for(const key of ['x','y','z'])data.push(m[0][key],m[1][key],m[2][key],m[3][key]);
        }
    }
    function create(t){
        const id=++next,d=t.d;
        const data=[1,id,t.count,d.faces,t.inverse.length||1];
        const source=bytes(d.geometry,t.count*24+d.faces*6);
        const weights=d.rig?bytes(d.rig.weights,t.count*12):null;
        for(let i=0;i<t.count;i++){
            for(let j=0;j<6;j++)data.push(source.getFloat32(i*24+j*4,true));
            if(weights)for(let j=0;j<4;j++){
                const k=i*12+j*3;
                data.push(weights.getUint8(k),weights.getUint16(k+1,true)/65535);
            }else data.push(0,1,0,0,0,0,0,0);
        }
        for(let k=0;k<d.faces*3;k++)data.push(source.getUint16(t.count*24+k*2,true));
        matrices(data,t);config(data,t);send(data);
        t.id=id;t.dirty=false;
    }
    function collisions(data,t){
        const first=data.length;
        data.push(0,0);
        const links=[],c=t.c,origin=t.frame.p,inverse=inv(t.frame.q);
        function sphere(p,r){
            const x=single(rotate(inverse,sub(p,origin)));
            data.push(x.x,x.y,x.z,r);
            if(++data[first]>32)bad('More than 32 collision spheres');
        }
        const live=a=>a&&a.shape&&!a.$dead&&!a.$node?.dead;
        const center=a=>S.unityProject(a.$node,a.shape.center);
        function point(a){
            const s=S.unityWorld(a.$node).s;
            sphere(center(a),a.shape.size.x*.5*Math.max(Math.abs(s.x),Math.abs(s.y),Math.abs(s.z)));
        }
        for(const a of c.capsuleColliders){
            if(!live(a))continue;
            const p=center(a),s=a.shape,pose=S.unityWorld(a.$node),dir=s.capsule;
            const h=['x','y','z'][dir],u=['y','z','x'][dir],w=['z','x','y'][dir];
            const radius=.5*s.size[u]*Math.max(Math.abs(pose.s[u]),Math.abs(pose.s[w]));
            const reach=Math.max(0,.5*s.size[h]*Math.abs(pose.s[h])-radius);
            if(!reach){sphere(p,radius);continue}
            const local=v();local[h]=reach;
            const d=rotate(pose.q,local);
            links.push(data[first],data[first]+1);
            sphere(sub(p,d),radius);sphere(add(p,d),radius);
        }
        for(const p of c.sphereColliders){
            if(!live(p.first))continue;
            point(p.first);
            if(live(p.second)){links.push(data[first]-1,data[first]);point(p.second)}
        }
        data[first+1]=links.length/2;
        for(const i of links)data.push(i);
    }
    function tick(dt){
        if(S.adapter.layoutOnly||!states.size)return;
        const world=physics,gravity=world.clothGravity;
        const data=[3,0,dt,gravity.x,gravity.y,gravity.z,world.interCollisionSettingsToggle?world.interCollisionDistance:0,
            M.clamp(world.interCollisionStiffness)];
        let length=0;
        const live=[];
        for(const t of states){
            const c=t.c;
            if(!S.active(t.n)){t.reset=true;continue}
            basis(t);
            if(!t.id)create(t);
            if(t.dirty){const edit=[2,t.id];config(edit,t);send(edit);t.dirty=false}
            if(t.fade){
                if(t.blend===t.fade.target){
                    c.$enabled=!!t.fade.target;t.fade=null;
                }else{
                    const step=Math.fround(dt/t.fade.duration);
                    t.blend=Math.fround(M.clamp(t.blend+(t.fade.target?step:-step)));
                }
            }else t.blend=+c.$enabled;
            const {p,q}=t.frame,e=c.externalAcceleration,r=c.randomAcceleration;
            const flags=(c.$enabled?0:32)|(c.useGravity?1:0)|(c.useTethers?2:0)|(c.enableContinuousCollision?4:0)|(t.clear?8:0)|(t.reset?16:0);
            data.push(t.id,flags,c.clothSolverFrequency,c.stiffnessFrequency,c.stretchingStiffness,c.bendingStiffness,
                c.damping,c.friction,c.collisionMassScale,c.worldVelocityScale,c.worldAccelerationScale,c.sleepThreshold,
                c.selfCollisionDistance,M.clamp(c.selfCollisionStiffness),t.blend,p.x,p.y,p.z,q.x,q.y,q.z,q.w,e.x,e.y,e.z,r.x,r.y,r.z);
            collisions(data,t);matrices(data,t);
            live.push(t);data[1]++;length+=t.count*6;
        }
        if(!data[1]&&!execute)return;
        if(output.length!==length)output=new Float32Array(length);
        send(data,output);
        let pos=0;
        for(const t of live){
            t.stream.set(output.subarray(pos,pos+t.count*6));
            t.version++;
            if(dt>0){t.clear=false;t.reset=t.blend===0;if(t.c.$enabled)t.simulated=true}
            pos+=t.count*6;
        }
    }
    function vertices(t,normals=false){
        if(normals&&!t.simulated)return [];
        const base=normals?t.count*3:0,points=t.frozen||t.stream;
        const list=Array(t.count);
        for(let i=0,p=base;i<t.count;i++,p+=3)list[i]=v(points[p],points[p+1],points[p+2]);
        return list;
    }
    function fill(list,values){
        if(!list)bad('A list is required');
        list.length=0;list.$version=(list.$version||0)+1;
        for(const value of values)list.push(typeof value==='number'?value:copy(value));
    }
    function indices(t,which,values){
        if(!values)bad('A list is required');
        if(which==='selected'){
            if(values.some(k=>!Number.isInteger(k)||k<0||k>=t.count)||new Set(values).size!==values.length)
                bad('Expected distinct particle indices');
        }else{
            if(values.length%4||values.length>t.count*64)bad('Virtual particles use groups of four indices');
            for(let i=0;i<values.length;i+=4){
                const [a,b,c,w]=values.slice(i,i+4);
                if([a,b,c,w].some(v=>!Number.isInteger(v)||v<0)||a>=t.count||b>=t.count||c>=t.count||w>=t.weights.length||a===b||b===c||a===c)
                    bad('Invalid virtual particle');
            }
        }
        t[which]=values.slice();t.dirty=true;
    }
    function enable(c,enabled,seconds=0){
        const t=c.$fabric;
        if(!Number.isFinite(seconds)||seconds<0)bad('Invalid fade duration');
        if(enabled&&!c.$enabled){t.reset=true;t.frozen=null}
        if(seconds>0){
            t.fade={target:+!!enabled,duration:seconds};
            if(enabled)c.$enabled=true;
        }else{
            if(!enabled&&c.$enabled)t.frozen=t.stream.slice();
            t.fade=null;c.$enabled=!!enabled;t.blend=+c.$enabled;
        }
    }
    function call(type,name,x,args,target){
        const [a,b]=args;
        const property=name.slice(4);
        if(type==='Physics'){
            if(name.startsWith('get_'))return property==='clothGravity'?copy(physics[property]):
                property==='interCollisionSettingsToggle'?+physics[property]:physics[property];
            physics[property]=property==='clothGravity'?copy(a):property==='interCollisionSettingsToggle'?!!a:a;
            return;
        }
        if(type==='ClothSphereColliderPair'){
            if(name==='.ctor'){
                const result=pair(a,b);
                if(target?.$ref)S.write(target,result);
                return result;
            }
            if(name.startsWith('get_'))return x[property];
            x[property]=a;return;
        }
        const t=x.$fabric;
        switch(name){
            case 'get_vertices':return vertices(t);
            case 'get_normals':return vertices(t,true);
            case 'get_coefficients':return x.coefficients.map(k=>limit(k.maxDistance,k.collisionSphereDistance));
            case 'set_coefficients':
                if(!a||a.length!==t.count||a.some(k=>!Number.isFinite(k.maxDistance)||k.maxDistance<0||
                    !Number.isFinite(k.collisionSphereDistance)))bad('Expected one finite coefficient per physical vertex');
                x.coefficients=a.map(k=>limit(k.maxDistance,k.collisionSphereDistance));t.dirty=true;return;
            case 'get_capsuleColliders':return x.capsuleColliders.slice();
            case 'get_sphereColliders':return x.sphereColliders.map(k=>pair(k.first,k.second));
            case 'set_capsuleColliders':case 'set_sphereColliders':{
                const caps=name==='set_capsuleColliders'?(a||[]):x.capsuleColliders;
                const pairs=name==='set_sphereColliders'?(a||[]):x.sphereColliders;
                if(caps.filter(Boolean).length*2+pairs.reduce((v,p)=>v+(p.first?(p.second?2:1):0),0)>32)bad('Too many colliders');
                x.capsuleColliders=caps.slice();x.sphereColliders=pairs.map(k=>pair(k.first,k.second));return;
            }
            case 'get_enabled':return +x.$enabled;
            case 'set_enabled':return enable(x,a);
            case 'SetEnabledFading':return enable(x,a,b??.5);
            case 'ClearTransformMotion':t.clear=true;return;
            case 'GetSelfAndInterCollisionIndices':return fill(a,t.selected);
            case 'SetSelfAndInterCollisionIndices':return indices(t,'selected',a);
            case 'GetVirtualParticleIndices':return fill(a,t.indices);
            case 'SetVirtualParticleIndices':return indices(t,'indices',a);
            case 'GetVirtualParticleWeights':return fill(a,t.weights);
            case 'SetVirtualParticleWeights':
                if(!a||a.length>256||a.some(k=>k.x<0||k.y<0||k.z<0||!(Math.abs(k.x+k.y+k.z-1)<=.001))||
                    t.indices.some((j,i)=>i%4===3&&j>=a.length))bad('Expected valid barycentric weights');
                t.weights=a.map(k=>copy(k));t.dirty=true;return;
            case 'get_externalAcceleration':case 'get_randomAcceleration':return copy(x[property]);
            case 'set_externalAcceleration':case 'set_randomAcceleration':x[property]=copy(a);return;
            case 'set_useVirtualParticles':x.useVirtualParticles=+(a!==0);t.dirty=true;return;
            case 'get_useGravity':case 'get_enableContinuousCollision':case 'get_useTethers':return +x[property];
            case 'set_useGravity':case 'set_enableContinuousCollision':case 'set_useTethers':x[property]=!!a;return;
            case 'get_solverFrequency':return +(x.clothSolverFrequency>0);
            case 'set_solverFrequency':x.clothSolverFrequency=a?120:1;return;
            case 'get_useContinuousCollision':return x.useContinuousCollision||0;
            case 'set_useContinuousCollision':x.useContinuousCollision=a;return;
            case 'get_selfCollision':return +!!x.selfCollision;
        }
        if(!Object.hasOwnProperty.call(x,property))throw Error('Unhandled Cloth call '+name);
        if(name.startsWith('get_'))return x[property];
        if(!Number.isFinite(a))bad('Non-finite '+property);
        switch(property){
            case 'stretchingStiffness':case 'bendingStiffness':case 'friction':case 'damping':
                x[property]=M.clamp(a);return;
            case 'stiffnessFrequency':case 'clothSolverFrequency':
                x[property]=Math.max(1,a);return;
            case 'worldVelocityScale':case 'worldAccelerationScale':
                x[property]=a;return;
            default:x[property]=Math.max(0,a);return;
        }
    }
    function deform(t,draw,data){
        const map=t.maps[draw],src=t.stream;
        if(!map||map.length*8!==data.length)throw Error('Cloth submesh mapping changed');
        const to=t.toRenderer;
        if(!to)return data;
        const [a,b,c,p]=to;
        const x=M.cross(b,c),y=M.cross(c,a),z=M.cross(a,b),parity=M.dot(a,x)<0?-1:1;
        for(let i=0,j=0;i<map.length;i++,j+=8){
            let k=map[i]*3;
            const u=src[k],w=src[k+1],h=src[k+2];
            data[j]=a.x*u+b.x*w+c.x*h+p.x;
            data[j+1]=a.y*u+b.y*w+c.y*h+p.y;
            data[j+2]=-(a.z*u+b.z*w+c.z*h+p.z);
            k+=3*t.count;
            const nx=src[k],ny=src[k+1],nz=src[k+2];
            const dx=x.x*nx+y.x*ny+z.x*nz,dy=x.y*nx+y.y*ny+z.y*nz,dz=x.z*nx+y.z*ny+z.z*nz;
            const f=parity/(Math.sqrt(dx*dx+dy*dy+dz*dz)||1);
            data[j+3]=dx*f;data[j+4]=dy*f;data[j+5]=-dz*f;
        }
        return data;
    }
    return {attach,hydrate,snapshot,detach,tick,remove,enable,vertices,call,physics,deform,pair,limit};
}
