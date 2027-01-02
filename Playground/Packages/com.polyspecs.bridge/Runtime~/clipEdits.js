// Runtime curve bindings use the same channel keys as AnimationCompiler.
// Keep class and property names in a closed set. An arbitrary property
// string must never become a script member access.
function polyClipEdits(M,S,tools){
    const {v,vec,copy,add,sub,scale}=M;
    const {cues}=tools;
    const transforms={
        localPosition:'p',m_LocalPosition:'p',localScale:'s',m_LocalScale:'s',
        localRotation:'q',m_LocalRotation:'q',localEulerAngles:'e',
        localEulerAnglesRaw:'e',localEulerAnglesBaked:'e'
    };
    const rects={m_AnchorMin:'anchorMin',m_AnchorMax:'anchorMax',m_AnchoredPosition:'anchoredPosition',
        m_SizeDelta:'sizeDelta',m_Pivot:'pivot'};
    const light={m_Intensity:'lampPower',m_Range:'lampRange',m_SpotAngle:'lampAngle',
        m_InnerSpotAngle:'lampInner',m_ColorTemperature:'lampKelvin',m_Enabled:'lampEnabled'};
    const renderer={m_Enabled:'visible',m_FlipX:'flipX',m_FlipY:'flipY',m_SortingOrder:'order',m_FillAmount:'imageFill'};
    const sorts={m_Enabled:'groupEnabled',m_SortingOrder:'groupOrder',m_SortAtRoot:'groupRoot'};
    const planar={m_Intensity:'planarIntensity',m_PointLightInnerRadius:'planarInner',m_PointLightOuterRadius:'planarOuter',
        m_ShadowSoftness:'planarSoftness',m_FalloffIntensity:'planarFalloff',
        m_ShadowIntensity:'planarShadow',m_Enabled:'planarEnabled'};
    const lookup=(map,key)=>Object.prototype.hasOwnProperty.call(map,key)?map[key]:null;
    function channel(type,property){
        const dot=property.lastIndexOf('.');
        const part=dot===property.length-2&&dot>0?property.slice(-1):null;
        const field=part?property.slice(0,dot):property;
        if(type==='Transform'||type==='RectTransform'){
            const k=lookup(transforms,field),rect=lookup(rects,field);
            if(k&&(k==='q'?'xyzw':'xyz').includes(part))return k+'.'+part;
            if(type==='RectTransform'&&rect&&'xy'.includes(part))return 'rect:'+rect+':'+part;
        }
        const tint=field==='m_Color'&&'rgba'.includes(part);
        if(type==='Light')return tint?'lampColor.'+part:lookup(light,property);
        if(type==='Rendering.Universal.Light2D')return tint?'planarColor.'+part:lookup(planar,property);
        if(type==='Rendering.SortingGroup')return lookup(sorts,property);
        if(type==='CanvasGroup'&&property==='m_Alpha')return 'canvas:alpha';
        if(type==='GameObject'&&(property==='m_IsActive'||property==='active'))return 'active';
        if(type==='SkinnedMeshRenderer'||type==='SpriteRenderer'||type==='Renderer'||type==='MeshRenderer'||
            type==='LineRenderer'||type==='TrailRenderer'||type==='ParticleSystemRenderer'||type==='UI.Image'||
            type==='UI.RawImage'||type==='UI.Graphic'||type==='UI.Text'){
            if(tint)return 'color.'+part;
            if(property.startsWith('blendShape.'))return 'blendName:'+property.slice(11);
            if(property.startsWith('material.')){
                const name=field.slice(9);
                if(!/^[_A-Za-z][_0-9A-Za-z]*$/.test(name))return null;
                if(!part)return 'block:f:'+name;
                if('xyzw'.includes(part))return 'block:v:'+name+':'+part;
                if('rgba'.includes(part))return 'block:c:'+name+':'+part;
                return null;
            }
            return lookup(renderer,property);
        }
        return null;
    }
    const bounds=(center=v(),size=v())=>{
        const extents=scale(size,.5);
        return {center,size,extents,min:sub(center,extents),max:add(center,extents)};
    };
    function construct(){
        const raw={tracks:[],time:1,legacy:false,frameRate:60,events:[],loop:false,wrapMode:0};
        return {$type:'AnimationClip',name:'',$asset:true,$clone:true,$created:true,frameRate:60,legacy:false,
            wrapMode:0,isLooping:false,empty:true,length:1,$clipData:raw};
    }
    function measure(clip){
        const raw=clip.$clipData;
        let last=-Infinity;
        for(const track of raw.tracks){
            if(track.curve){
                const keys=track.curve.keys;
                if(keys.length)last=Math.max(last,keys[keys.length-1].time);
            }else last=Math.max(last,track.stop??track.times?.[track.times.length-1]??raw.originalTime??raw.time);
        }
        if(raw.parameters)for(const [,channel] of raw.parameters){
            const keys=channel.$curve||channel.keys;
            if(keys.length){const end=keys[keys.length-1];last=Math.max(last,end.time??end[0])}
        }
        const events=cues.read(cues.timeline(raw));
        if(events.length)last=Math.max(last,events[events.length-1].time);
        clip.empty=!raw.tracks.length&&!raw.parameters?.length&&!events.length&&raw.human==null;
        raw.time=clip.length=last===-Infinity?1:last;
        raw.revision=(raw.revision||0)+1;
    }
    const axes={p:'xyz',q:'xyzw',s:'xyz',e:'xyz'};
    function curves(clip,path,type,property,value){
        if(!type)throw S.exception('type','System.ArgumentNullException');
        if(!property)throw S.exception('propertyName','System.ArgumentNullException');
        type=type.replace(/^UnityEngine\./,'');
        const raw=clip.$clipData;
        if(raw.originalTime==null)raw.originalTime=raw.time;
        path=path||'';
        const transform=type==='Transform'||type==='RectTransform';
        const group=transform&&lookup(transforms,property);
        if(group&&!value){
            raw.tracks=raw.tracks.filter(t=>t.path!==path||!t.key.startsWith(group+'.'));
            measure(clip);
            return;
        }
        const key=channel(type,property);
        if(!key)throw S.exception('AnimationClip.SetCurve has no binding for '+type+'.'+property);
        const i=raw.tracks.findIndex(t=>t.path===path&&t.key===key);
        const kind=transform?key.split('.')[0]:null,vector=lookup(axes,kind);
        if(!value){
            if(vector){
                S.adapter.log?.('AnimationClip.SetCurve cannot remove just '+property+'. Remove the whole vector.');
                return;
            }
            if(i>=0)raw.tracks.splice(i,1);
        }else{
            // Each Transform curve owns a whole vector. Missing axes begin
            // at the vector identity, independently of the sampled object.
            if(vector){
                const opposite=kind==='q'?'e':kind==='e'?'q':null;
                if(opposite)raw.tracks=raw.tracks.filter(t=>t.path!==path||!t.key.startsWith(opposite+'.'));
                for(const axis of vector){
                    const other=kind+'.'+axis;
                    if(other!==key&&!raw.tracks.some(t=>t.path===path&&t.key===other))
                        raw.tracks.push({path,key:other,values:[kind==='s'||axis==='w'?1:0],stop:-Infinity});
                }
            }
            // Mutating a caller's curve or tangents later must not change
            // the clip. Replace the binding without losing adjacent axes.
            const track={path,key,curve:{...value,keys:value.keys.map(copy)}};
            const existing=raw.tracks.findIndex(t=>t.path===path&&t.key===key);
            if(existing>=0)raw.tracks[existing]=track;
            else raw.tracks.push(track);
        }
        S.propertyBindings?.curve(raw,path,type,property,!!value);
        measure(clip);
    }
    function clear(clip){
        const raw=clip.$clipData;
        raw.tracks=[];
        raw.genericBindings=[];
        delete raw.parameters;
        delete raw.human;
        delete raw.motionRoot;
        for(const flag of ['hasMotionCurves','hasGenericRootTransform','hasMotionFloatCurves','hasRootCurves'])clip[flag]=false;
        measure(clip);
    }
    function continuity(clip){
        const raw=clip.$clipData;
        const channels=new Map(),positions=new Map();
        for(const t of raw.tracks){
            if(!t.key.startsWith('q.'))continue;
            let tracks=channels.get(t.path);
            if(!tracks)channels.set(t.path,tracks=[]);
            tracks.push(t);
            positions.set(t,new Map((t.curve?.keys||[]).map(k=>[k.time,k])));
        }
        for(const tracks of channels.values()){
            const times=new Set();
            for(const track of tracks)if(track.curve)for(const k of track.curve.keys)times.add(k.time);
            if(times.size<2)continue;
            const ordered=Array.from(times).sort((a,b)=>b-a);
            let last=null;
            const keys={x:[],y:[],z:[],w:[]};
            // Unity holds the final orientation fixed. Work backwards so
            // both the orientation and the signed quaternion keys match.
            for(const time of ordered){
                let dot=0;
                const next={x:0,y:0,z:0,w:1};
                for(const track of tracks){
                    const axis=track.key.slice(2);
                    const exact=positions.get(track)?.get(time);
                    const key=exact?copy(exact):{$type:'Keyframe',time,inTangent:0,outTangent:0,weightedMode:0,
                        value:track.curve?S.curves.evaluate(track.curve,time):track.values[0]};
                    keys[axis].push(key);
                    next[axis]=key.value;
                    if(last)dot+=key.value*last[axis];
                }
                if(last&&dot<0)for(const axis of 'xyzw'){
                    const key=keys[axis][keys[axis].length-1];
                    if(!key)continue;
                    next[axis]=key.value=-key.value;
                }
                last=next;
            }
            for(const t of tracks){
                const i=raw.tracks.indexOf(t);
                const curve={preWrapMode:8,postWrapMode:8,...t.curve,keys:keys[t.key.slice(2)].reverse()};
                for(let j=0;j<curve.keys.length;j++)S.curves.call('AnimationCurve','SmoothTangents',curve,[j,0]);
                raw.tracks[i]={path:t.path,key:t.key,curve};
            }
        }
        raw.revision=(raw.revision||0)+1;
    }
    function clipCall(name,x,args){
        const [a]=args;
        if(name==='.ctor')return construct();
        const raw=x.$clipData;
        switch(name){
            case 'SetCurve':return curves(x,...args);
            case 'ClearCurves':return clear(x);
            case 'EnsureQuaternionContinuity':return continuity(x);
            case 'get_localBounds':return bounds(vec(x.localCenter||[0,0,0]),vec(x.localSize||[0,0,0]));
            case 'set_localBounds':{
                const s=a.size||scale(a.extents,2);
                x.localCenter=[a.center.x,a.center.y,a.center.z];
                x.localSize=[s.x,s.y,s.z];
                return;
            }
            case 'set_frameRate':if(Number.isFinite(a)&&a>0)x.frameRate=raw.frameRate=Math.fround(a);return;
            case 'set_legacy':x.legacy=raw.legacy=!!a;return;
            case 'set_wrapMode':x.wrapMode=raw.wrapMode=a;return;
        }
        throw S.exception('Unknown AnimationClip edit '+name);
    }
    // The overload with a frame range creates another clip. Key times in
    // its curves are relative to firstFrame. Event times keep their values.
    function split(source,name,first,last,loop=false,force=false){
        if(!source)throw S.exception('clip','System.ArgumentNullException');
        if(!source.$clipData)throw S.exception('Missing AnimationClip data');
        const raw=source.$clipData,rate=source.frameRate||60;
        const range=first!=null&&(first!==-2147483648||last!==2147483647||loop);
        if(!force&&!range&&source.name===name)return source;
        const asset={...source,name,$asset:true,$created:true,$clone:true};
        delete asset.$clip;
        const data=asset.$clipData={...raw,name,events:[],tracks:raw.tracks.slice(),revision:0};
        if(raw.genericBindings)data.genericBindings=raw.genericBindings.slice();
        delete data.eventSource;
        const rows=cues.change(source,'get_events');
        cues.timeline(data).values=rows;
        if(range){
            const start=Math.min(first,last)/rate,stop=Math.max(first,last)/rate;
            const frame=loop?1/rate:0;
            const window={start,stop,frame,duration:raw.time,prior:raw.window};
            data.window=window;
            if(stop===start)data.tracks=[];
            // The native split begins with a fresh default time span. Each
            // sampled curve retains its own trimmed domain.
            data.time=asset.length=rows.length?rows[rows.length-1].time:1;
            asset.empty=!data.tracks.length&&!rows.length;
            data.tracks=data.tracks.map(k=>({...k,window}));
        }
        return asset;
    }
    return {clipCall,measure,bounds,split};
}
