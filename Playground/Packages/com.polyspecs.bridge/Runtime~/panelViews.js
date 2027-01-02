// Convert Display / RenderTexture pixels to UI Toolkit points. World-space
// documents already receive a physical scale from the UIDocument transform.
function polyPanelViews(M,S,panels,findAt){
    const {v,v2,q,vec,color,clamp}=M;
    function scale(settings,w,h){
        let units=1;
        if((settings.scaleMode??1)===1){
            const dpi=S.displayDpi()||settings.fallbackDpi||96;
            units=dpi/(settings.referenceDpi||96);
        }else if(settings.scaleMode===2){
            const ref=settings.resolution;
            if(ref?.[0]>0&&ref[1]>0){
                const x=w/ref[0],y=h/ref[1];
                units=settings.screenMatchMode===1?Math.max(x,y):
                    settings.screenMatchMode===2?Math.min(x,y):x+(y-x)*clamp(settings.match||0);
            }
        }
        const pixels=Math.fround(units*(settings.scale??1));
        return Math.fround(1/Math.fround(1/pixels));
    }
    const pixels=(key)=>S.call('Screen','get_'+key,null,[]);
    function metrics(panel){
        const c=panel.document,x=c.settings;
        if(!x||c.space)return true;
        const t=x.targetTexture&&!x.targetTexture.$dead?x.targetTexture:null;
        const w=t?t.width:pixels('width'),h=t?t.height:pixels('height');
        if(!(w>0&&h>0))return false;
        const d=scale(x,w,h);
        if(!(d>0&&Number.isFinite(d)))return false;
        if(!t&&x.targetDisplay>0)return false;
        if(panel.pixelWidth!==w||panel.pixelHeight!==h||panel.output!==t||panel.density!==d){
            panel.output=t;panel.pixelWidth=w;panel.pixelHeight=h;panel.density=d;
            panel.width=Math.fround(w/d);panel.height=Math.fround(h/d);panel.dirty=true;
        }
        return true;
    }
    function position(panel){
        if(!panel.output)return false;
        const s=1/panel.height;
        panel.draw.s=v(s,s,s);panel.draw.p=v(0,0,1);panel.draw.q=q();
        return true;
    }
    function screen(panel,x,y){
        const settings=panel.document.settings,callback=settings?.mapToPanel;
        const p=callback?S.broadcast(callback,[v2(x,y)]):v2(x,y);
        if(panel.density)return v2(p.x/panel.density,p.y/panel.density);
        return v2(p.x*panel.width/pixels('width'),p.y*panel.height/pixels('height'));
    }
    function set(x,k,a){
        if(k==='referenceResolution'){k='resolution';a=[a.x,a.y]}
        if(k==='colorClearValue')a=[a.r,a.g,a.b,a.a];
        if(k==='referenceDpi'||k==='fallbackDpi')a=a>=1?a:96;
        if(k==='targetTexture'&&a!=null&&(!a.target||a.$dead||(a.dimension??2)!==2))
            throw S.exception('PanelSettings.targetTexture needs a live two-dimensional RenderTexture','System.ArgumentException');
        if(x[k]===a)return;
        x[k]=a;
        for(const p of panels)if(p.document.settings===x)p.dirty=true;
    }
    function get(x,k){
        if(k==='referenceResolution')return vec(x.resolution||[1200,800]);
        if(k==='colorClearValue')return color(...(x.colorClearValue||[0,0,0,0]));
        if(k==='targetTexture')return x.targetTexture?.$dead?null:x.targetTexture||null;
        if(k==='scale'||k==='scaleMode'||k==='clearDepthStencil')return x[k]??1;
        if(k==='referenceSpritePixelsPerUnit')return x[k]??100;
        if(k==='depthClearValue')return x[k]??.99;
        if(k==='referenceDpi'||k==='fallbackDpi')return x[k]??96;
        return x[k]??0;
    }
    // Each settings asset draws its documents through one orthographic
    // camera. Consecutive panels may deliberately preserve an attachment.
    function append(list,limit){
        const sources=new Map();
        for(const panel of panels){
            if(panel.shown&&panel.draw&&panel.output&&!panel.output.$dead)
                sources.set(panel.document.settings,panel);
        }
        const ordered=[...sources].sort(([a],[b])=>(a.sortingOrder||0)-(b.sortingOrder||0));
        for(const [x,panel] of ordered){
            if(list.length>=limit)
                throw S.exception('The combined game camera and UI Toolkit passes exceed the available views');
            const t=panel.output;
            const flags=x.clearColor?2:x.clearDepthStencil===false||x.clearDepthStencil===0?4:3;
            list.push({n:panel.draw,pose:{p:v(),q:q()},featureCopy:true,
                info:{panelSettings:x,ortho:true,near:.01,far:2,size:.5,aspect:t.width/t.height,
                    target:t.id,mask:-1,featureCopy:true,color:true,clearFlags:flags,
                    clear:x.colorClearValue||[0,0,0,0]}});
        }
    }
    // UI Toolkit callbacks receive screen pixels from the top left even
    // when a mouse, touch or hand was projected through a camera viewport.
    // Keep the visible hit in world space and the local event position in
    // the panel. The texture's private camera is never a physical target.
    function projection(ray){
        if(!ray||ray.overlayOnly===false)return null;
        const camera=S.map[S.doc.camera],screen=S.cameras.screenPlane(camera,(camera?.projection?.near??.3)+.25);
        const normal=M.rotate(screen.q,v(0,0,1));
        const den=M.dot(normal,ray.direction);
        if(den<=.00001)return null;
        const d=M.dot(normal,M.sub(screen.p,ray.origin))/den;
        if(d<0)return null;
        const point=M.add(ray.origin,M.scale(ray.direction,d));
        const offset=M.sub(point,screen.p);
        const x=ray.panelViewport?.x??(.5+M.dot(offset,M.rotate(screen.q,v(1,0,0)))/screen.width);
        const y=ray.panelViewport?.y??(.5+M.dot(offset,M.rotate(screen.q,v(0,1,0)))/screen.height);
        return {point,depth:d,screen:v2(x*pixels('width'),(1-y)*pixels('height'))};
    }
    function map(panel,projected){
        if(!projected||!panel?.shown||!panel.draw||panel.document.space)return null;
        const settings=panel.document.settings;
        if(!settings?.mapToPanel)return null;
        const p=S.broadcast(settings.mapToPanel,[projected.screen]);
        if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return null;
        const scale=panel.density||1;
        const pos=v(p.x/scale,p.y/scale,(p.z||0)/scale);
        const point=S.project(panel.draw,v(pos.x-panel.width*.5,panel.height*.5-pos.y,pos.z));
        return {pos,point,depth:projected.depth};
    }
    function pick(ray,range,mask){
        let projected=null,best=null;
        for(const panel of panels){
            if(!panel.shown||panel.document.space||!panel.document.settings?.mapToPanel)continue;
            if(!projected){
                projected=projection(ray);
                if(!projected||projected.depth>range)return null;
            }
            const hit=map(panel,projected);
            if(!hit)continue;
            const {x,y}=hit.pos;
            if(!(x>=0&&x<panel.width&&y>=0&&y<panel.height))continue;
            let e=findAt(panel,hit.pos);
            while(e&&!e.node?.ui?.ray)e=e.parent;
            const n=e?.node;
            if(!n||!(mask&(1<<n.layer))||!n.visible||n.ui.cull)continue;
            if(!best||n.ui.order>best.n.ui.order)
                best={n,depth:0,point:projected.point,panelPoint:hit.point,panelDepth:hit.depth};
        }
        return best;
    }
    function project(panel,ray){
        return map(panel,projection(ray));
    }
    function owner(n){
        for(let p=n;p;p=S.map[p.parent])if(p.raw?.panelProxy)return p.panelOutput||null;
        return null;
    }
    return {scale,metrics,position,screen,set,get,append,owner,pick,project};
}
