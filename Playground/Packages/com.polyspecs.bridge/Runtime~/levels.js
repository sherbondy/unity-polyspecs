// One visibility bit per Lens camera, plus bit nine for the physical view.
// Selection never writes Renderer.enabled, swaps materials or disables the
// GameObject, so colliders and scripts keep running at every distance.
function polyLevels(M,S){
    const {v,vec,copy,ar,sub,len,clamp,add,mul,rotate}=M,groups=new Set();
    let fadeTime=S.doc.host.fadeTime??.5;
    const make=(height,refs,width=0)=>({$type:'LOD',$struct:true,screenRelativeTransitionHeight:height,
        fadeTransitionWidth:width,renderers:refs});
    function attach(n,raw){
        if(n.lod)throw S.exception('A LODGroup is already attached');
        const x=n.lod=S.attach(n,'LODGroup');
        x.$enabled=raw?.enabled!==false;
        x.localReferencePoint=raw?vec(raw.point):v();
        x.size=raw?.size??1;x.lastLODBillboard=!!raw?.billboard;
        x.fadeMode=raw?.fade||0;x.animateCrossFading=!!raw?.animated;
        x.globalIlluminationLOD=raw?.gi??-1;
        x.forced=-1;x.links=new Map();
        x.levels=raw?[]:[make(.6,[]),make(.3,[]),make(.1,[])];
        groups.add(x);return x;
    }
    function detach(x){
        if(!x||x.$dead)return;
        for(const n of x.links.keys())if(n.levelOwner===x){
            n.levelOwner=null;n.levelMask=0;
        }
        x.links.clear();groups.delete(x);
        if(x.$node.prefab)S.terrain?.foliage?.relink(x);
        x.$dead=true;delete x.$node.components.LODGroup;x.$node.lod=null;
    }
    // A prototype is a prefab and never participates in camera selection
    // directly. Its trees each have their own pose and visibility masks.
    function attachTree(source,tile,pose){
        const group={source,tile,pose,$node:tile.$node,links:new Map()};
        groups.add(group);
        return group;
    }
    function releaseTree(group){
        groups.delete(group);
        group.links.clear();
    }
    function row(l){
        return make(l.screenRelativeTransitionHeight,(l.renderers||[]).map(r=>r?.$node?.dead?null:r),l.fadeTransitionWidth);
    }
    function install(x,levels){
        if(!Array.isArray(levels)||levels.length>8)throw S.exception('Use up to eight LOD levels');
        const links=new Map();
        let previous=Infinity;
        for(let i=0;i<levels.length;i++){
            const level=levels[i],h=level.screenRelativeTransitionHeight;
            if(!Number.isFinite(h)||h<0||h>1||h>previous)throw S.exception('Use descending relative heights from 1 to 0');
            previous=h;
            for(const renderer of level.renderers){
                if(!renderer)continue;
                const n=renderer.$node;
                if(!n||n.dead||renderer!==S.component(n,'Renderer'))throw S.exception('Expected a Renderer in LOD group');
                if(n.levelOwner&&n.levelOwner!==x)throw S.exception('A renderer cannot be in multiple LOD groups');
                links.set(n,(links.get(n)||0)|(1<<i));
            }
        }
        for(const n of x.links.keys())if(!links.has(n)){n.levelOwner=null;n.levelMask=0}
        for(const n of links.keys()){n.levelOwner=x;n.levelMask=0}
        x.levels=levels;x.links=links;
        if(x.$node.prefab)S.terrain?.foliage?.relink(x);
        x.globalIlluminationLOD=Math.min(x.globalIlluminationLOD,levels.length-1);
    }
    function hydrate(n,remap){
        const levels=n.raw.lod.levels.map(l=>make(l.height,
            l.ids.map(id=>id?S.component(S.map[remap?.[id]||id],'Renderer'):null),l.width));
        install(n.lod,levels);
    }
    function snapshot(x){
        return {size:x.size,point:ar(x.localReferencePoint),enabled:x.$enabled,fade:x.fadeMode,
            animated:x.animateCrossFading,billboard:x.lastLODBillboard,gi:x.globalIlluminationLOD,
            levels:x.levels.map(l=>({height:l.screenRelativeTransitionHeight,width:l.fadeTransitionWidth,
                ids:l.renderers.map(r=>r&&!r.$node.dead?r.$node.id:0)}))};
    }
    function bounds(x){
        let low=null,high=null;
        for(const n of x.links.keys()){
            if(n.dead)continue;
            const b=S.call('Renderer','get_localBounds',S.component(n,'Renderer'),[]);
            for(let i=0;i<8;i++){
                const p=v((i&1?b.min:b.max).x,(i&2?b.min:b.max).y,(i&4?b.min:b.max).z);
                const local=S.project(x.$node,S.project(n,p),true);
                if(!low){low=copy(local);high=copy(local);continue}
                low.x=Math.min(low.x,local.x);low.y=Math.min(low.y,local.y);low.z=Math.min(low.z,local.z);
                high.x=Math.max(high.x,local.x);high.y=Math.max(high.y,local.y);high.z=Math.max(high.z,local.z);
            }
        }
        if(low){
            const size=sub(high,low);
            x.size=Math.max(size.x,size.y,size.z);
            x.localReferencePoint=M.scale(M.add(low,high),.5);
        }else{x.size=1;x.localReferencePoint=v()}
    }
    function call(name,target,args){
        const [a,b]=args,x=S.get(target);
        switch(name){
            case '.ctor':{
                const value=make(a,b);
                if(target?.$ref)S.write(target,value);
                else if(x)Object.assign(x,value);
                return value;
            }
            case 'get_crossFadeAnimationDuration':return fadeTime;
            case 'set_crossFadeAnimationDuration':if(a>0)fadeTime=a;return;
            case 'get__globalIlluminationLOD':return x.globalIlluminationLOD;
            case 'set__globalIlluminationLOD':x.globalIlluminationLOD=a;return;
            case 'get_lodCount':return x.levels.length;
            case 'get_enabled':return +x.$enabled;
            case 'set_enabled':x.$enabled=!!a;return;
            case 'ForceLOD':x.forced=a>=0&&a<x.levels.length?a:-1;return;
            case 'GetLODs':return x.levels.map(row);
            case 'SetLODs':install(x,(a||[]).map(row));x.forced=-1;return bounds(x);
            case 'RecalculateBounds':return bounds(x);
        }
        const k=name.slice(4);
        if(name.startsWith('set_')){x[k]=typeof x[k]==='boolean'?!!a:copy(a);return}
        return typeof x[k]==='boolean'?+x[k]:copy(x[k]);
    }
    // The LODGroup diameter is scaled by the largest world axis. Unity
    // uses distance to the group's reference point, not a renderer origin.
    function sphere(x){
        const group=x.source||x,pose=x.pose||S.world(x.$node),p=group.localReferencePoint,c=x.$extent;
        // The world snapshot changes for any local or ancestor edit, even
        // when a parent shear leaves the lossy scale unchanged.
        if(c&&c.pose===pose&&c.x===p.x&&c.y===p.y&&c.z===p.z&&c.d===group.size)return c;
        const s=pose.s;
        return x.$extent={pose,x:p.x,y:p.y,z:p.z,d:group.size,
            p:x.pose?add(pose.p,rotate(pose.q,mul(s,p))):S.project(x.$node,p),
            size:group.size*Math.max(Math.abs(s.x),Math.abs(s.y),Math.abs(s.z))};
    }
    function capture(n){
        const q=S.host.level;
        n.detail={frame:S.time.frameCount,lodBias:q.lodBias,maximumLODLevel:q.maximumLODLevel};
    }
    function settings(n){
        return n?.detail?.frame===S.time.frameCount?n.detail:S.host.level;
    }
    function select(x,extent,eye,image,quality,focal){
        let bias=quality.lodBias??1,minimum=quality.maximumLODLevel||0;
        if(x.source){
            if(!x.tile.$enabled||!S.active(x.$node))return 0;
            const settings=x.tile.settings;
            if(settings.ignoreQualitySettings){bias=1;minimum=0}
            bias*=settings.treeLODBiasMultiplier;
            x=x.source;
            if(!x.$enabled||x.$dead)return -1;
        }else if(!x.$enabled||!S.active(x.$node))return -1;
        if(x.forced>=0)return 1<<x.forced;
        const span=image.ortho?image.size:2*len(sub(extent.p,eye))*(focal??Math.tan(image.fov*.5));
        const h=extent.size*bias/Math.max(1e-8,span);
        const first=clamp(minimum,0,Math.max(x.levels.length-1,0));
        for(let i=first;i<x.levels.length;i++)if(h>=x.levels[i].screenRelativeTransitionHeight)return 1<<i;
        return 0;
    }
    function prepare(primary,views,count=views.length){
        const bits=[],configs=[];
        for(let i=0;i<count;i++){
            const e=views[i];
            if(!e.used)continue;
            const eye=e.pose.p,image=e.image,quality=e.detail||settings(e.node);
            // Multiple passes may differ only in aspect ratio or render
            // target. Relative LOD height depends on vertical projection.
            let duplicate=-1;
            for(let j=0;j<i;j++){
                const a=configs[j];
                if(a&&a.quality===quality&&a.eye.x===eye.x&&a.eye.y===eye.y&&a.eye.z===eye.z&&
                    a.image.ortho===image.ortho&&(image.ortho?a.image.size===image.size:a.image.fov===image.fov)){
                    duplicate=j;break;
                }
            }
            configs[i]={quality,eye,image,duplicate,focal:image.ortho?0:Math.tan(image.fov*.5)};
        }
        for(const x of groups){
            if(x.$node.prefab||x.$node.dead||!x.links.size)continue;
            const extent=sphere(x),main=primary?select(x,extent,primary.eye,primary.image,settings(S.map[S.doc.camera])):-1;
            for(let i=0;i<count;i++){
                const a=configs[i];
                bits[i]=!a?-1:a.duplicate>=0?bits[a.duplicate]:select(x,extent,a.eye,a.image,a.quality,a.focal);
            }
            for(const [n,levels] of x.links){
                if(n.dead){x.links.delete(n);continue}
                let mask=(main&levels)?0:512;
                for(let i=0;i<count;i++)if(!(bits[i]&levels))mask|=views[i]?.maskBit??(1<<i);
                n.levelMask=mask;
            }
        }
    }
    // The list is collected synchronously, before any script can change
    // the camera or quality level. Share a decision among all renderers of
    // one LOD group. A second list or camera always starts a fresh set.
    function selector(camera){
        const live=!S.doc.display&&camera.id===S.doc.camera&&S.adapter.viewer?.();
        const pose=live?null:S.cameras.motion(camera),eye=live?live.eye:pose.p;
        const image=live?live.image:S.cameras.output(camera.projection,pose),quality=settings(camera);
        const selected=new Map();
        return n=>{
            const x=n.levelOwner;
            if(!selected.has(x))selected.set(x,select(x,sphere(x),eye,image,quality));
            return !!(selected.get(x)&x.links.get(n));
        };
    }
    function accepts(n,camera){
        const x=n.levelOwner;
        if(!x)return true;
        const live=!S.doc.display&&camera.id===S.doc.camera&&S.adapter.viewer?.();
        const pose=S.cameras.motion(camera);
        const selected=select(x,sphere(x),live?live.eye:pose.p,live?live.image:S.cameras.output(camera.projection,pose),settings(camera));
        return !!(selected&x.links.get(n));
    }
    return {attach,detach,attachTree,releaseTree,hydrate,snapshot,call,prepare:(primary,views,count)=>S.readSpace(()=>prepare(primary,views,count)),accepts,selector,capture};
}
