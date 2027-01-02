// RectTransformUtility and Canvas. XR hit points occupy Unity world space.
// An overlay instead reports pixel coordinates even though its Lens surface
// is a world panel. Convert at the API boundary, never in the tracked rig.
function polyCanvasSpace(M,S){
    const {v,v2,add,sub,scale,dot,rotate}=M;
    const parent=n=>S.map[n.parent],cam=n=>n?.components.Camera||null;
    const size=()=>v2(S.screen.width,Math.round(S.screen.width/(S.doc.aspect||1.5)));
    function nearest(n,top=false){
        let found=null;
        for(;n;n=parent(n))if(n.ui?.canvas&&n.components.Canvas.$enabled){
            found=n;
            if(!top)return n;
        }
        return found;
    }
    // A ScreenSpaceOverlay has a logical, pixel-sized world transform
    // independent of its physical XR display. Only script-facing queries
    // cross this boundary. Physics, ray hits and drawing use the panel.
    if(S.doc.viewportWidth||S.doc.canvasApi){
        const {unityWorld,unityProject,unityMove}=S;
        function rootOf(n){
            for(let t=n;t;t=parent(t))if(t.raw.overlay&&t.ui?.screen&&t.components.Canvas?.$enabled)return t;
            return null;
        }
        function grid(root){
            const view=size(),r=root.rect;
            const x=view.x/(r[2]||1),y=view.y/(r[3]||1),z=root.ui.scaleFactor||x;
            return {p:v(-r[0]*x,-r[1]*y,0),q:M.q(),s:v(x,y,z)};
        }
        function pose(n){
            const root=rootOf(n);
            if(!root)return unityWorld(n);
            const axes=grid(root);
            if(n===root)return axes;
            const w=S.world(n),panel=S.world(root);
            return {p:toScreen(root,w.p),q:M.qnorm(M.product(M.inv(panel.q),w.q)),
                s:M.mul(axes.s,M.div(w.s,panel.s))};
        }
        function project(n,p,inverse=false,vector=false,direction=false){
            const root=rootOf(n);
            if(!root)return unityProject(n,p,inverse,vector,direction);
            if(direction){
                const r=pose(n).q;
                return rotate(inverse?M.inv(r):r,p);
            }
            const axes=grid(root);
            if(inverse){
                const local=M.div(vector?p:sub(p,axes.p),axes.s);
                return S.project(n,S.project(root,local,false,vector),true,vector);
            }
            const local=S.project(root,S.project(n,p,false,vector),true,vector);
            const value=M.mul(local,axes.s);
            return vector?value:add(axes.p,value);
        }
        function local(n){
            if(!n.raw.overlay||!rootOf(n))return S.viewLocal(n);
            const a=grid(n),p=parent(n);
            if(!p)return a;
            const w=pose(p);
            return {p:project(p,a.p,true),q:S.relativeRotation(w.s,M.inv(w.q)),s:M.div(a.s,w.s)};
        }
        function move(n,p){
            const root=rootOf(n);
            if(!root)return unityMove(n,p);
            if(n!==root)n.p=project(parent(n),p,true);
        }
        function turn(n,q){
            const root=rootOf(n);
            if(!root)return S.viewTurn(n,q);
            if(n===root)return;
            const w=pose(parent(n));
            n.q=M.qnorm(S.relativeRotation(w.s,M.product(M.inv(w.q),q)));
        }
        Object.assign(S,{canvasRoot:rootOf,unityWorld:pose,unityLocal:local,unityProject:project,unityMove:move,unityTurn:turn});
    }
    function eventCamera(n){
        const root=nearest(n,true);
        if(root?.ui.screen&&(!root.ui.screenCamera||!root.ui.eventCamera))return null;
        if(root?.ui.eventCamera)return cam(S.map[root.ui.eventCamera]);
        return cam(S.map[S.doc.camera]);
    }
    function resizeScreen(n,align=true){
        if(!n.ui?.screen||nearest(n,true)!==n)return;
        const u=n.ui,view=size(),scaleFactor=u.scaleFactor>0?u.scaleFactor:1;
        const dims=v2(view.x/scaleFactor,view.y/scaleFactor);
        // A scene opened offscreen can serialize its undriven canvas with
        // no size and (0,0) pivot. Screen canvases are centered by Unity
        // when the display first drives the root RectTransform.
        const authored=n.raw.screenCanvas;
        if(authored&&!(authored[0]>0&&authored[1]>0))u.pivot=v2(.5,.5);
        n.raw={...n.raw,overlay:!u.screenCamera||!u.eventCamera,screenCanvas:[dims.x,dims.y]};
        u.dynamicScreen=true;S.screens.add(n);
        const rect=n.components.Transform;
        if(S.layout){
            S.layout.call('RectTransform','SetSizeWithCurrentAnchors',rect,[0,dims.x]);
            S.layout.call('RectTransform','SetSizeWithCurrentAnchors',rect,[1,dims.y]);
        }
        if(align)S.alignScreens();
    }
    const scalerType='UI.CanvasScaler',scalers=new Set();
    function attachScaler(n,data={}){
        const c=S.attach(n,scalerType);
        c.$enabled=data.enabled!==false;
        c.settings={uiScaleMode:0,referencePixelsPerUnit:100,scaleFactor:1,
            screenMatchMode:0,matchWidthOrHeight:0,physicalUnit:3,
            fallbackScreenDPI:96,defaultSpriteDPI:96,dynamicPixelsPerUnit:1,...data,
            referenceResolution:v2(...(data.referenceResolution||[800,600]))};
        delete c.settings.enabled;
        return c;
    }
    function snapshotScaler(c){
        return {...c.settings,enabled:c.$enabled,referenceResolution:M.ar(c.settings.referenceResolution)};
    }
    function scaler(c,name,value){
        const key=name.slice(4),cfg=c.settings;
        if(!Object.prototype.hasOwnProperty.call(cfg,key))throw Error('Unsupported CanvasScaler.'+name);
        if(name.startsWith('get_'))return M.copy(cfg[key]);
        if(key==='referenceResolution'){
            const limit=x=>Math.abs(x)<1e-5?(x<0?-1e-5:1e-5):x;
            value=v2(limit(value.x),limit(value.y));
        }
        if(key==='scaleFactor')value=Math.max(.01,value);
        if(key==='defaultSpriteDPI')value=Math.max(1,value);
        cfg[key]=value;
    }
    function applyScaler(c,on=true){
        const n=c.$node,u=n.ui;
        if(!u||!n.components.Canvas||n.prefab||n.dead)return;
        if(on&&nearest(n,true)!==n)return;
        let scale=1,ppu=100;
        if(on){
            const k=c.settings;
            ppu=k.referencePixelsPerUnit;
            if(!u.screen)scale=k.dynamicPixelsPerUnit;
            else if(k.uiScaleMode===1){
                const view=size(),r=k.referenceResolution;
                const x=view.x/r.x,y=view.y/r.y;
                if(k.screenMatchMode===1)scale=Math.min(x,y);
                else if(k.screenMatchMode===2)scale=Math.max(x,y);
                else{
                    const t=M.clamp(k.matchWidthOrHeight);
                    scale=Math.pow(2,Math.log2(x)*(1-t)+Math.log2(y)*t);
                }
            }else if(k.uiScaleMode===2){
                const units=[2.54,25.4,1,72,6][k.physicalUnit]||1;
                scale=(S.displayDpi()||k.fallbackScreenDPI)/units;
                ppu*=units/k.defaultSpriteDPI;
            }else scale=k.scaleFactor;
        }
        scale=Math.fround(scale);ppu=Math.fround(ppu);
        if(Number.isFinite(scale)&&scale>0&&(!(Math.abs(c.lastScale-scale)<.000005)||
            c.width!==S.screen.width||c.aspect!==S.doc.aspect||c.mode!==u.screen)){
            c.lastScale=scale;c.width=S.screen.width;c.aspect=S.doc.aspect;c.mode=u.screen;
            canvas(n,'set_scaleFactor',scale);
        }
        if(Number.isFinite(ppu)&&c.lastPixels!==ppu){
            c.lastPixels=ppu;
            if(ppu!==(u.referencePixels??100))canvas(n,'set_referencePixelsPerUnit',ppu);
        }
    }
    function scaleActive(n,on){
        const c=n.components[scalerType];
        if(!c)return;
        if(on&&c.$enabled&&!n.prefab&&!n.dead){
            if(!scalers.has(c)){scalers.add(c);applyScaler(c)}
        }else if(scalers.delete(c))applyScaler(c,false);
    }
    function refreshScalers(){for(const c of scalers)applyScaler(c)}
    function renderMode(n,value){
        if(value!==0&&value!==1&&value!==2)throw S.exception('Invalid canvas mode','System.ArgumentOutOfRangeException');
        const u=n.ui,screen=value!==2;
        if(screen===!!u.screen&&!!u.screenCamera===(value===1))return;
        // Preserve the current logical pose when leaving a virtual screen.
        const pose=u.screen&&!screen?S.unityLocal(n):null;
        u.screen=screen;u.screenCamera=value===1;
        if(screen)resizeScreen(n);
        else{
            S.screens.delete(n);
            n.raw={...n.raw,screenCanvas:null,overlay:false};
            if(pose){n.p=pose.p;n.q=pose.q;n.s=pose.s}
        }
        S.layout?.mark(n);
        S.ui.masks?.mark();
    }
    function canvasOrder(n){
        if(!S.active(n)||!n.components.Canvas.$enabled)return -1;
        const all=[];
        const visit=t=>{
            if(!S.active(t))return;
            if(t.ui?.canvas&&t.components.Canvas.$enabled)all.push(t);
            for(const c of S.childNodes(t))visit(c);
        };
        const roots=S.nodes.filter(t=>!t.parent&&!t.dead&&!t.prefab&&!t.generated);
        for(const t of roots)visit(t);
        const order=t=>nearest(t,true)?.ui||t.ui;
        all.sort((a,b)=>(order(a).layerValue||0)-(order(b).layerValue||0)||
            (order(a).sorting||0)-(order(b).sorting||0));
        return all.indexOf(n);
    }
    function canvas(n,name,value){
        const root=nearest(n,true)||n,u=root.ui;
        const local=n.ui;
        function resort(){
            for(const c of n.casters||[])if((c.$casterType||c.$type)==='UI.GraphicRaycaster'){
                c.layer=local.layerID||0;
                c.priority=local.layerValue||0;
            }
            S.ui?.masks?.mark();
        }
        switch(name){
            case 'get_rootCanvas':return root.components.Canvas;
            case 'get_isRootCanvas':return +(root===n);
            case 'get_renderMode':return u.screen?u.screenCamera&&u.eventCamera?1:0:2;
            case 'set_renderMode':return renderMode(n,value);
            case 'get_renderOrder':return canvasOrder(n);
            case 'get_cachedSortingLayerValue':return local.layerValue||0;
            case 'set_targetDisplay':u.targetDisplay=value|0;return;
            case 'set_scaleFactor':
                u.scaleFactor=value;
                if(u.screen)resizeScreen(root);
                return;
            case 'set_referencePixelsPerUnit':
                u.referencePixels=value;
                for(const t of S.nodes)if(t.ui?.sprite!==undefined&&nearest(t,true)===root){
                    t.ui.rebuild=true;S.layout?.mark(t);
                }
                return;
            case 'set_pixelPerfect':local.pixelPerfect=!!value;return;
            case 'set_overridePixelPerfect':local.pixelOverride=!!value;return;
            case 'set_vertexColorAlwaysGammaSpace':local.vertexGamma=!!value;return;
            case 'get_vertexColorAlwaysGammaSpace':return +!!local.vertexGamma;
            case 'set_normalizedSortingGridSize':local.sortingGrid=value;return;
            case 'get_normalizedSortingGridSize':return local.sortingGrid??.1;
            case 'set_updateRectTransformForStandalone':local.resizeMode=value;return;
            case 'get_updateRectTransformForStandalone':return local.resizeMode||0;
            case 'get_worldCamera':return cam(S.map[local.eventCamera]);
            case 'set_worldCamera':local.eventCamera=value?.$node?.id||0;if(local.screen)resizeScreen(n);return;
            case 'get_targetDisplay':return u.targetDisplay||0;
            case 'get_pixelRect':{
                const view=size();
                return {x:0,y:0,width:view.x,height:view.y};
            }
            case 'get_renderingDisplaySize':return u.screen?size():v2(root.rect[2],root.rect[3]);
            case 'get_scaleFactor':return u.scaleFactor??1;
            case 'get_referencePixelsPerUnit':return u.referencePixels??100;
            case 'get_planeDistance':return u.distance??100;
            case 'set_planeDistance':u.distance=value;S.alignScreens();return;
            case 'get_pixelPerfect':return +(local.pixelOverride?!!local.pixelPerfect:!!u.pixelPerfect);
            case 'get_overridePixelPerfect':return +!!local.pixelOverride;
            case 'get_overrideSorting':return +!!local.overrideSorting;
            case 'get_sortingOrder':return local.sorting||0;
            case 'set_sortingOrder':local.sorting=(value<<16)>>16;return resort();
            case 'set_overrideSorting':
                local.overrideSorting=!!value;
                S.ui.clipping?.notify(n.components.Canvas,false);return resort();
            case 'get_sortingLayerID':return local.layerID||0;
            case 'get_sortingLayerName':return S.sorting?.lookup('IDToName',null,local.layerID||0)||'Default';
            case 'set_sortingLayerName':case 'set_sortingLayerID':{
                const id=name.endsWith('ID')?value:S.sorting.lookup('NameToID',null,value);
                local.layerID=S.sorting?.lookup('IsValid',null,id)?id:0;
                local.layerValue=S.sorting?.lookup('GetLayerValueFromID',null,local.layerID)||0;
                return resort();
            }
        }
        throw Error('Unsupported Canvas API '+name);
    }
    function ray(c,p){
        return c?S.call('Camera','ScreenPointToRay',c,[v(p.x,p.y)]):
            {origin:v(p.x,p.y,-100),direction:v(0,0,1)};
    }
    function screen(c,point){
        const p=c?S.call('Camera','WorldToScreenPoint',c,[point]):point;
        return v2(p.x,p.y);
    }
    // The render panel may be in front of the player or scaled to fit a
    // texture. A zero-camera query still uses Unity's virtual game view.
    function toScreen(root,point){
        const p=S.project(root,point,true),r=root.rect,view=size();
        return v((p.x-r[0])*view.x/r[2],(p.y-r[1])*view.y/r[3],p.z*(root.ui.scaleFactor||1));
    }
    function fromScreen(root,point){
        const r=root.rect,view=size();
        return S.project(root,v(r[0]+point.x*r[2]/view.x,r[1]+point.y*r[3]/view.y,(point.z||0)/(root.ui.scaleFactor||1)));
    }
    function pointer(n,point,c){
        const root=c?null:nearest(n,true);
        if(!root?.ui.screen)return screen(c,point);
        const p=toScreen(root,point);
        return v2(p.x,p.y);
    }
    function intersect(n,p,c){
        const root=c?null:nearest(n,true);
        const overlay=root?.ui.screen&&root.raw.screenCanvas;
        const shot=ray(c,p),w=S.world(n);
        let origin=shot.origin,direction=shot.direction;
        if(overlay){
            origin=fromScreen(root,origin);
            direction=sub(fromScreen(root,v(p.x,p.y,0)),origin);
        }
        const k=rotate(w.q,v(0,0,1)),d=dot(k,direction);
        if(Math.abs(d)<1e-9)return null;
        const t=dot(sub(w.p,origin),k)/d;
        if(t<0)return null;
        const hit=add(origin,scale(direction,t));
        return {point:overlay?toScreen(root,hit):hit,local:S.project(n,hit,true),world:hit,distance:t,forward:d};
    }
    function pixelPoint(p,n,owner){
        const root=owner&&nearest(owner,true);
        if(!root?.ui.screen||!canvas(owner,'get_pixelPerfect')||!root.rect[2]||!root.rect[3])return v2(p.x,p.y);
        const device=toScreen(root,S.project(n,v(p.x,p.y)));
        device.x=Math.round(device.x);device.y=Math.round(device.y);
        const rounded=S.project(n,fromScreen(root,device),true);
        return v2(rounded.x,rounded.y);
    }
    function pixelRect(n,owner){
        const r=n.rect,lo=pixelPoint(v2(r[0],r[1]),n,owner),hi=pixelPoint(v2(r[0]+r[2],r[1]+r[3]),n,owner);
        return {x:lo.x,y:lo.y,width:hi.x-lo.x,height:hi.y-lo.y};
    }
    function bounds(root,child){
        const lo=v(Infinity,Infinity,Infinity),hi=v(-Infinity,-Infinity,-Infinity);
        function visit(n){
            if(!n||n.dead||n!==child&&!S.active(n))return;
            if(n.rect){
                const r=n.rect;
                for(let i=0;i<4;i++){
                    const corner=v(r[0]+(i&1?r[2]:0),r[1]+(i&2?r[3]:0));
                    const p=n===root?corner:S.project(root,S.project(n,corner),true);
                    lo.x=Math.min(lo.x,p.x);lo.y=Math.min(lo.y,p.y);lo.z=Math.min(lo.z,p.z);
                    hi.x=Math.max(hi.x,p.x);hi.y=Math.max(hi.y,p.y);hi.z=Math.max(hi.z,p.z);
                }
            }
            for(const c of S.childNodes(n))visit(c);
        }
        visit(child);
        if(!Number.isFinite(lo.x))return {center:v(),size:v(),extents:v(),min:v(),max:v()};
        const size=sub(hi,lo);
        return {center:scale(add(lo,hi),.5),size,extents:scale(size,.5),min:lo,max:hi};
    }
    function flip(n,axis,keep,recurse){
        if(!n?.rect||!n.ui)return;
        if(recurse)for(const child of S.childNodes(n))flip(child,axis,false,true);
        const get=name=>S.layout.call('RectTransform','get_'+name,n.components.Transform,[]);
        const set=(name,value)=>S.layout.call('RectTransform','set_'+name,n.components.Transform,[value]);
        const swap=p=>v2(p.y,p.x);
        const pivot=get('pivot'),pos=get('anchoredPosition'),min=get('anchorMin'),max=get('anchorMax');
        if(axis===null){
            set('pivot',swap(pivot));set('sizeDelta',swap(get('sizeDelta')));
            if(!keep){
                set('anchorMin',swap(min));set('anchorMax',swap(max));set('anchoredPosition',swap(pos));
            }
        }else{
            const k=axis?'y':'x';
            pivot[k]=1-pivot[k];set('pivot',pivot);
            if(!keep){
                pos[k]=-pos[k];
                const low=min[k];
                min[k]=1-max[k];max[k]=1-low;
                set('anchorMin',min);set('anchorMax',max);set('anchoredPosition',pos);
            }
        }
    }
    function call(type,name,x,args){
        const [a,b,c,d]=args;
        if(type==='Canvas')return canvas(x.$node,name,a);
        const n=a?.$node;
        switch(name){
            case 'ScreenPointToRay':return ray(a,b);
            case 'WorldToScreenPoint':return screen(a,b);
            case 'RectangleContainsScreenPoint':{
                const hit=intersect(n,b,c);if(!hit)return 0;
                const r=n.rect,p=hit.local;
                return +(p.x>=r[0]+(d?.x||0)&&p.y>=r[1]+(d?.y||0)&&
                    p.x<=r[0]+r[2]-(d?.z||0)&&p.y<=r[1]+r[3]-(d?.w||0));
            }
            case 'ScreenPointToWorldPointInRectangle':
            case 'ScreenPointToLocalPointInRectangle':{
                const hit=intersect(n,b,c);
                S.write(d,name.includes('World')?hit?.point||v():hit?v2(hit.local.x,hit.local.y):v2());
                return +!!hit;
            }
            case 'CalculateRelativeRectTransformBounds':return bounds(n,b?.$node||n);
            case 'FlipLayoutOnAxis':return flip(n,b,c,d);
            case 'FlipLayoutAxes':return flip(n,null,b,c);
            case 'PixelAdjustPoint':return pixelPoint(a,b.$node,c?.$node);
            case 'PixelAdjustRect':return pixelRect(n,b?.$node);
        }
        throw Error('Unsupported RectTransformUtility API '+name);
    }
    return {call,eventCamera,pointer,intersect,nearest,ray,resizeScreen,canvasOrder,
        scaler,scaleActive,refreshScalers,attachScaler,snapshotScaler,pixelRect:n=>pixelRect(n,nearest(n))};
}
