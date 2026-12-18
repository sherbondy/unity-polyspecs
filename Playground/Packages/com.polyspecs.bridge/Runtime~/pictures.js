// Project one uGUI Image into its current RectTransform. UV coordinates are
// carried with each vertex so partial fills reveal just that part of the art.
// The output is also the source for nested canvas clipping.
function polyPicture(u,r,sprite,reference=100,source=null){
    const vertices=[],indices=[],result={vertices,indices};
    if(sprite?.incomplete&&u.spriteMesh)return result;
    if(!r.every(Number.isFinite)||!(r[2]>0&&r[3]>0)||!Number.isFinite(u.multiplier??1))return result;
    const [sw,sh]=sprite?sprite.rect.slice(2):[1,1];
    const [du,dv,u0,v0]=sprite?.uv||[1,1,0,0],pad=sprite?.padding||[0,0,0,0];
    let [x,y,w,h]=r;
    const pivot=u.pivot||{x:.5,y:.5};
    const style=sprite?u.shape||0:0;
    const vertex=(x,y,a,b)=>vertices.push(x,y,0,0,0,1,a,b);
    function quad(xa,ya,xb,yb,ua,va,ub,vb){
        if(xa>=xb||ya>=yb)return;
        const j=vertices.length/8;
        vertex(xa,ya,ua,va);vertex(xa,yb,ua,vb);
        vertex(xb,yb,ub,vb);vertex(xb,ya,ub,va);
        indices.push(j,j+1,j+2,j+2,j+3,j);
    }
    if(style===1||style===2){
        const border=sprite.border||[0,0,0,0];
        if(style===2||border.some(Boolean)){
            const ratio=Math.max(.000001,sprite.ppu/reference*Math.max(.01,u.multiplier??1));
            // A sliced center can collapse to zero. Keep the corner UVs and
            // shrink opposing borders by the same factor at either side.
            function spans(i,extent,pixels,start,delta){
                const a=border[i],b=border[i+2];
                const fit=Math.min(extent/(a+b||1),1/ratio);
                const near=a*fit,far=extent-b*fit;
                const outer=start+delta;
                const low=sprite.inner?.[i]??(start+delta*a/pixels);
                const high=sprite.inner?.[i+2]??(outer-delta*b/pixels);
                const offset=style===1?pad[i]/ratio:0,end=style===1?extent-pad[i+2]/ratio:extent;
                const width=(pixels-a-b)/ratio;
                return {near,far,first:[offset,near,start,low],last:[far,end,high,outer],
                    low,high,step:style===2&&width>0?width:far-near};
            }
            const a=spans(0,w,sw,u0,du),b=spans(1,h,sh,v0,dv);
            const center=u.fillCenter!==false;
            const count=t=>t.step>0?Math.max(0,Math.ceil((t.far-t.near)/t.step-1e-7)):0;
            // Bound both work and output. A panel with only two borders can
            // request arbitrarily long strips at extreme pixels-per-unit.
            let nx=count(a),ny=count(b);
            const cost=()=>4+2*(nx+ny)+(center?nx*ny:0);
            while(cost()>16240){
                if(nx>=ny)a.step*=1.5;else b.step*=1.5;
                nx=count(a);ny=count(b);
            }
            function tiles(t,n){
                const out=[t.first];
                for(let j=0;j<n;j++){
                    const z=t.near+j*t.step;
                    const end=Math.min(z+t.step,t.far);
                    out.push([z,end,t.low,t.low+(t.high-t.low)*((end-z)/t.step)]);
                }
                out.push(t.last);
                return out;
            }
            const horizontal=tiles(a,nx),vertical=tiles(b,ny);
            // Unity submits the cells of a sliced sprite one column at
            // a time. Preserve vertex order for GetMesh and mesh effects.
            if(style===1){
                for(let i=0;i<horizontal.length;i++){
                    const [xa,xb,ua,ub]=horizontal[i];
                    for(let j=0;j<vertical.length;j++){
                        if(!center&&i===1&&j===1)continue;
                        const [ya,yb,va,vb]=vertical[j];
                        quad(x+xa,y+ya,x+xb,y+yb,ua,va,ub,vb);
                    }
                }
            }else for(let j=0;j<vertical.length;j++){
                const [ya,yb,va,vb]=vertical[j];
                const middle=!center&&j>0&&j<=ny;
                for(let i=0;i<horizontal.length;i++){
                    if(middle&&i===1)i=nx+1;
                    const [xa,xb,ua,ub]=horizontal[i];
                    quad(x+xa,y+ya,x+xb,y+yb,ua,va,ub,vb);
                }
            }
            return result;
        }
    }
    if((!style||style===3)&&u.aspect&&sw>0&&sh>0){
        const scale=Math.min(w/sw,h/sh);
        x+=(w-sw*scale)*pivot.x;y+=(h-sh*scale)*pivot.y;
        w=sw*scale;h=sh*scale;
    }
    if(!style&&u.spriteMesh&&source&&sprite){
        const a=w/(sprite.size[0]||1),b=h/(sprite.size[1]||1);
        const dx=(sprite.pivot[0]/sw-pivot.x)*w,dy=(sprite.pivot[1]/sh-pivot.y)*h;
        const v=source.vertices;
        for(let i=0;i<v.length;i+=8)vertex(v[i]*a+dx,v[i+1]*b+dy,v[i+6],v[i+7]);
        return {vertices,indices:source.indices};
    }
    x+=w*pad[0]/sw;y+=h*pad[1]/sh;
    w*=1-(pad[0]+pad[2])/sw;h*=1-(pad[1]+pad[3])/sh;
    const amount=style===3?Math.max(0,Math.min(1,u.fill??1)):1;
    if(amount<.001)return result;
    const method=u.fillMethod??4,edge=(u.fillOrigin||0)&3;
    if(amount>=1||method<2){
        const a=method===0&&edge?1-amount:0,b=method===1&&edge?1-amount:0;
        const c=method===0&&!edge?amount:1,d=method===1&&!edge?amount:1;
        quad(x+a*w,y+b*h,x+c*w,y+d*h,u0+a*du,v0+b*dv,u0+c*du,v0+d*dv);
        return result;
    }
    // A radial fill is a fan of one, two or four rectangular quadrants.
    // Sweep in normalized coordinates within each quadrant. When the ray
    // crosses its diagonal the fan gains the opposite corner.
    const cw=u.clockwise!==false,turn=cw?-1:1;
    const quarters=method===2?1:method===3?2:4;
    const cx=method===2?[0,0,1,1][edge]:method===3?[.5,0,.5,1][edge]:.5;
    const cy=method===2?[0,1,1,0][edge]:method===3?[0,.5,1,.5][edge]:.5;
    const start=quarters===4?edge+3:(cw?quarters:0)-edge;
    const ray=d=>[[1-cx,0],[0,1-cy],[-cx,0],[0,-cy]][d&3];
    const add=(a,b)=>vertex(x+w*a,y+h*b,u0+du*a,v0+dv*b);
    for(let j=0;j<quarters;j++){
        const portion=Math.min(1,amount*quarters-j);
        if(portion<.001)break;
        const [ax,ay]=ray(start+turn*j),[bx,by]=ray(start+turn*(j+1));
        const n=vertices.length/8;
        add(cx,cy);add(cx+ax,cy+ay);
        if(portion<=.5){
            const t=Math.tan(portion*Math.PI*.5);
            add(cx+ax+t*bx,cy+ay+t*by);
        }else{
            add(cx+ax+bx,cy+ay+by);
            const t=Math.tan((1-portion)*Math.PI*.5);
            add(cx+bx+t*ax,cy+by+t*ay);
        }
        for(let k=n+1;k+1<vertices.length/8;k++)
            if(cw)indices.push(n,k,k+1);else indices.push(n,k+1,k);
    }
    return result;
}
// The image controller is available only for projects that use uGUI
// pictures. Static sliced meshes stay on the shared Unity mesh until an
// animation, a script or layout changes their dimensions.
function polyPictures(M,S){
    const {v2,clamp,mix}=M,round=x=>M.scalar('RoundToInt',[x]);
    const sprites=S.visual.sprites,sourceShapes=new WeakMap(),alphaMaps=new WeakMap();
    function active(u){return sprites[u.overrideSprite??u.sprite]||null}
    function reference(n){
        for(let t=n;t;t=S.map[t.parent])if(t.ui?.canvas)return t.ui.referencePixels||100;
        return 100;
    }
    function size(n,index){
        const u=n.ui,s=active(u);
        if(!s)return 0;
        const length=u.shape===1||u.shape===2?(s.border?s.border[index]+s.border[index+2]:0):s.rect[index+2];
        return length*reference(n)/s.ppu;
    }
    function invalidate(n,layout=false){
        const u=n.ui;
        u.rebuild=true;
        if(layout&&S.layout){
            u.intrinsic=[0,size(n,0),-1,0,size(n,1),-1,0];
            S.layout.mark(n);
        }
    }
    function assign(n,sprite,override=false){
        if(!n?.ui||n.kind!=='UI.Image')return;
        const u=n.ui,p=n.parts[0],key=override?'overrideSprite':'sprite',id=sprite?sprite.index:override?null:-1;
        if(u[key]===id)return;
        const before=active(u);
        u[key]=id;
        const after=active(u);
        if(before===after)return;
        p.texture=after?.texture||null;
        p.transparent=true;
        invalidate(n,true);
    }
    function nativeSize(n,width,height){
        if(S.layout){
            const set=(k,x)=>S.layout.call('RectTransform','set_'+k,n.components.Transform,[x]);
            set('anchorMax',n.ui.anchorMin);set('sizeDelta',v2(width,height));
        }else{
            n.ui.size=v2(width,height);
            n.rect=[-width*n.ui.pivot.x,-height*n.ui.pivot.y,width,height];
        }
        if(n.kind==='UI.Image')invalidate(n);
    }
    function render(n){
        const u=n.ui,r=n.rect,old=u.pictureRect;
        if(u.shape===undefined)return false;
        const p=n.parts[0],q=(u.shape===1||u.shape===2)?reference(n):100;
        if(!u.rebuild&&old&&old[0]===r[0]&&old[1]===r[1]&&old[2]===r[2]&&old[3]===r[3]&&
            old[4]===u.fill&&old[5]===q)return !!p.picture;
        if(!u.rebuild&&!old&&u.shape!==3&&u.shape!==1){
            const b=u.base;
            if(b&&b[0]===r[0]&&b[1]===r[1]&&b[2]===r[2]&&b[3]===r[3]){
                // An unmodified Unity mesh shares native buffers.
                u.pictureRect=[...r,u.fill,q];return false;
            }
        }
        const s=active(u);
        let source=null;
        if(u.spriteMesh&&s){
            const mesh=S.doc.meshes[s.mesh];
            if(!sourceShapes.has(mesh))sourceShapes.set(mesh,mesh.runtime||polyDecode(mesh,S.adapter.bytes));
            source=sourceShapes.get(mesh);
        }
        u.pictureRect=[...r,u.fill,q];
        p.picture=polyPicture(u,r,s,q,source);u.rebuild=false;
        return true;
    }
    function readAlpha(info){
        if(alphaMaps.has(info))return alphaMaps.get(info);
        const raw=S.adapter.bytes(info.alpha),count=info.sourceWidth*info.sourceHeight;
        if(!Number.isSafeInteger(count)||count<=0||count>16777216)throw Error('Invalid alpha mask size');
        let out=raw;
        if(info.packedAlpha){
            out=new Uint8Array(count);
            let cursor=0;
            if(raw.length%2)throw Error('Truncated alpha mask');
            for(let i=0;i<raw.length;i+=2){
                const end=cursor+raw[i];
                if(end<=cursor||end>count)throw Error('Invalid alpha mask run');
                out.fill(raw[i+1],cursor,end);cursor=end;
            }
            if(cursor!==count)throw Error('Short alpha mask');
        }
        if(out.length!==count)throw Error('Inconsistent alpha mask');
        alphaMaps.set(info,out);
        return out;
    }
    function hit(n,px,py){
        const u=n.ui,s=active(u),minimum=u.alphaThreshold;
        if(!(minimum>0))return true;
        if(minimum>1)return false;
        if(!s)return true;
        const live=S.pixels?.pool[s.texture];
        const info=live||S.doc.textureInfo?.[s.texture];
        if(live?!S.pixels.readable(live):!info?.alpha)return true;
        const W=info.sourceWidth??info.width,H=info.sourceHeight??info.height;
        const bytes=live?S.pixels.rgba(S.pixels.prepare(live)):readAlpha(info);
        const rect=n.rect,ratio=s.ppu/reference(n),b=s.border||[0,0,0,0];
        const factor=u.aspect?Math.min(rect[2]/W,rect[3]/H):0;
        function position(axis,input,pivot){
            const dim=factor?factor*(axis?H:W):rect[axis+2],len=s.rect[axis+2];
            const p=input+pivot*dim;
            if(!dim||!u.shape||u.shape===3)return p*len/(dim||1);
            const start=b[axis],end=b[axis+2];
            const scale=Math.min(dim/((rect[axis+2]||dim)*ratio),dim/(start+end||1));
            const lo=start*scale,hi=dim-end*scale;
            if(p<=lo)return p;
            if(p>=hi)return len+p-dim;
            const inside=len-start-end;
            return start+(u.shape===1?(p-lo)*inside/(hi-lo):inside>0?(p-lo)%inside:0);
        }
        const x=s.rect[0]+position(0,px,u.pivot.x),y=s.rect[1]+position(1,py,u.pivot.y);
        if(x<0||x>W||y<0||y>H)return true;
        const ix=Math.floor(x),iy=Math.floor(y);
        const wrap=info.wrap===0?(i,n)=>i%n:(i,n)=>Math.min(n-1,i);
        const left=wrap(ix,W),right=wrap(ix+1,W);
        const alpha=i=>bytes[live?i*4+3:i];
        const row=j=>mix(alpha(left+j*W),alpha(right+j*W),x-ix);
        return mix(row(wrap(iy,H)),row(wrap(iy+1,H)),y-iy)>=255*minimum;
    }
    const fields={
        type:['shape',0],fillClockwise:['clockwise',true],fillOrigin:['fillOrigin',0],
        fillCenter:['fillCenter',true],preserveAspect:['aspect',false],fillAmount:['fill',1],
        fillMethod:['fillMethod',4],pixelsPerUnitMultiplier:['multiplier',1],useSpriteMesh:['spriteMesh',false],
        alphaHitTestMinimumThreshold:['alphaThreshold',0]
    };
    function call(n,name,args){
        const u=n.ui,p=n.parts[0],s=active(u),a=args[0];
        if(name==='get_mainTexture'||name==='get_texture')return S.visual.texture(p.texture||(name==='get_mainTexture'&&S.doc.builtins?.whiteTexture));
        if(n.kind==='UI.RawImage'){
            if(name==='set_texture'){p.texture=a?.id||null;return}
            if(name==='get_uvRect'){
                const [width,height,x,y]=p.uv||[1,1,0,0];return {x,y,width,height};
            }
            if(name==='set_uvRect'){p.uv=[a.width,a.height,a.x,a.y];return}
            if(name==='SetNativeSize'){
                const image=S.visual.texture(p.texture||S.doc.builtins?.whiteTexture),uv=p.uv||[1,1];
                if(image)nativeSize(n,round((image.sourceWidth??image.width)*uv[0]),round((image.sourceHeight??image.height)*uv[1]));
                return;
            }
        }
        switch(name){
            case 'get_sprite':return sprites[u.sprite]||null;
            case 'get_overrideSprite':return s;
            case 'set_sprite':return assign(n,a);
            case 'set_overrideSprite':return assign(n,a,true);
            case 'SetNativeSize':
                if(s){const unit=reference(n)/s.ppu;nativeSize(n,s.rect[2]*unit,s.rect[3]*unit)}
                return;
            case 'get_pixelsPerUnit':return (s?.ppu||100)/reference(n);
            case 'get_hasBorder':return +!!s?.border?.some(Boolean);
            case 'get_preferredWidth':return size(n,0);
            case 'get_preferredHeight':return size(n,1);
            case 'get_minWidth':case 'get_minHeight':case 'get_layoutPriority':return 0;
            case 'get_flexibleWidth':case 'get_flexibleHeight':return -1;
            case 'IsRaycastLocationValid':{
                if(!(u.alphaThreshold>0))return 1;
                if(u.alphaThreshold>1)return 0;
                if(!s)return 1;
                const point=S.canvasSpace.intersect(n,a,args[1])?.local;
                return +(!!point&&hit(n,point.x,point.y));
            }
        }
        const binding=fields[name.slice(4)];
        if(!binding)throw Error('Unknown image operation '+name);
        const [key,base]=binding,old=u[key]??base;
        if(name.startsWith('get_'))return +old;
        const value=typeof base==='boolean'?!!a:key==='fill'?clamp(a):key==='multiplier'?Math.max(.01,a):a;
        if(old!==value){
            u[key]=value;
            if(key==='fillMethod')u.fillOrigin=0;
            if(key!=='alphaThreshold')invalidate(n,key==='shape');
        }
    }
    function live(n,data){
        if(n.kind!=='UI.Image'||data.length!==8)return;
        const [index,shape,method,origin,flags,multiplier,x,y]=data,u=n.ui;
        if(index!==(u.overrideSprite??u.sprite)){
            u.sprite=index;u.overrideSprite=null;
            n.parts[0].texture=sprites[index]?.texture||null;
            u.rebuild=true;
        }
        const cw=!!(flags&1),center=!!(flags&2),aspect=!!(flags&4),mesh=!!(flags&8);
        if(shape===u.shape&&method===(u.fillMethod??4)&&origin===(u.fillOrigin??0)&&cw===(u.clockwise!==false)&&
            center===(u.fillCenter!==false)&&aspect===!!u.aspect&&mesh===!!u.spriteMesh&&multiplier===(u.multiplier??1)&&
            u.pivot.x===x&&u.pivot.y===y)return;
        Object.assign(u,{shape,fillMethod:method,fillOrigin:origin,clockwise:cw,fillCenter:center,
            aspect,spriteMesh:mesh,multiplier,pivot:v2(x,y),rebuild:true});
    }
    return {assign,render,hit,call,live};
}
