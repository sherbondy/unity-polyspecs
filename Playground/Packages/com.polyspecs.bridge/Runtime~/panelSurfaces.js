// UI Toolkit paint data remains in panel units until layout. Gradient stops
// can mix pixels and percentages. The same immutable value descriptions are
// produced by imported USS, resolved authoring data and managed style calls.
function polyPanelSurfaces(M,S){
    const api='UIElements.',{color,v2,ar,copy,clamp}=M;
    const white=[1,1,1,1],clear=[0,0,0,0],tau=2*Math.PI;
    const rgba=c=>Array.isArray(c)?c:ar(c);
    const ink=c=>Array.isArray(c)?color(...c):copy(c);
    const xy=p=>Array.isArray(p)?v2(...p):copy(p);
    const record=(name,fields)=>({$type:api+name,$struct:true,...fields});
    // The managed MaterialDefinition and StyleMaterialDefinition methods
    // use Unity's own fields. Only the IStyle boundary and the drawing
    // commands require a translation between those values and a Lens.
    const emptyMaterial=()=>record('MaterialDefinition',{m_Material:null,propertyValues:null});
    function material(source){
        if(!source)return emptyMaterial();
        if(source.$type===api+'MaterialDefinition')return source;
        const m=emptyMaterial();
        m.m_Material=source.$type==='Material'?source:S.decode(source.asset);
        if(source.values?.length)m.propertyValues=source.values.map(([name,type,value])=>
            record('MaterialPropertyValue',{name,type,packedValue:type===3?M.q(0,0,0,0):M.q(...value),
                textureValue:type===3&&value?S.decode(value):null}));
        return m;
    }
    function setupMaterial(e,raw){
        if(raw.unityMaterial)e.authorMaterial=material(raw.unityMaterial);
        if(raw.inlineMaterial)e.style.unityMaterial=material(raw.inlineMaterial);
    }
    function readMaterial(e,resolved=false){
        const current=e.style.unityMaterial;
        if(resolved)return copy(current?.keyword?emptyMaterial():current??e.authorMaterial??emptyMaterial());
        const inline=Object.prototype.hasOwnProperty.call(e.style,'unityMaterial');
        const keyword=inline?current?.keyword||0:1;
        return record('StyleMaterialDefinition',{m_Keyword:keyword,
            m_Value:keyword?emptyMaterial():copy(current)});
    }
    function paintMaterial(e,n,hasTexture,shade,opacity,w,h){
        const definition=e.style.unityMaterial??e.authorMaterial;
        const m=definition?.m_Material;
        if(!m||m.$dead){
            if(n.paint?.toolkit){
                S.visual.unbind(n.paint);
                n.paint=null;n.paintParts=null;
            }
            return;
        }
        let p=n.paint;
        if(!p){
            p=n.paint={layout:'sprite',toolkit:true};
            n.paintParts=[p];
        }
        const values=definition.propertyValues;
        p.overrides=null;
        if(values?.length){
            const overrides=p.overrides=Object.create(null);
            for(const {name,type,packedValue:v,textureValue:t} of values)
                overrides['@'+name]=type===0?v.x:type===1?copy(v):type===2?color(v.x,v.y,v.z,v.w):t?.id??null;
        }
        if(p.material!==m)S.visual.setMaterial(p,m,false);
        // Share the material object across elements, while keeping tint,
        // render type, opacity and property overrides local to this draw.
        const old=p.uiRender;
        if(!old||old.x!==+hasTexture||old.y!==opacity||old.z!==w||old.w!==h)
            p.uiRender=M.q(+hasTexture,opacity,w,h);
        const c=p.uiColor;
        if(!c||c.r!==shade[0]||c.g!==shade[1]||c.b!==shade[2]||c.a!==shade[3])
            p.uiColor=color(...shade);
    }

    function stop(c,position,relative,auto=false){
        return record('BackgroundGradientStop',{color:ink(c),position:Math.fround(position),
            positionIsPercent:+!!relative,auto});
    }
    function gradient(g={}){
        if(g.$type)return g;
        return record('BackgroundGradient',{type:g.type||0,angle:Math.fround(g.angle||0),corner:!!g.corner,
            shape:g.shape||0,size:g.size||0,position:xy(g.position||[0,0]),
            stops:g.stops?.map(t=>stop(t.color,t.position,t.positionIsPercent,t.auto))||null});
    }
    function shadow(c={}){
        if(c.$type)return c;
        return record('BoxShadow',{color:ink(c.color||clear),offset:xy(c.offset||[0,0]),
            blurRadius:c.blurRadius||0,spreadRadius:c.spreadRadius||0,inset:+!!c.inset});
    }
    const font=(x=null,y=null)=>record('FontDefinition',{font:x,fontAsset:y});
    const images=['texture','sprite','renderTexture','vectorImage'];
    const selected=b=>b.texture||b.sprite||b.renderTexture||b.vectorImage||null;
    const background=g=>record('Background',{gradient:g||gradient()});
    const empty=g=>!g?.stops?.length;
    function properties(owner,key){
        const r=owner.raw;
        if(key==='backgroundImage'&&!r.gradient&&typeof r.graphic==='object'){
            const result=background();
            if(owner.image?.$type==='Sprite')result.sprite=owner.image;
            else if(owner.image?.$type===api+'VectorImage')result.vectorImage=owner.image;
            else if(owner.image?.$asset)result.texture=owner.image;
            return result;
        }
        if(key==='backgroundImage'&&r.gradient)return background(gradient(r.gradient));
        if(key==='boxShadow')return shadow(r.boxShadow);
        if(key==='unityFontDefinition'){
            const asset=r.panelFontAsset;
            if(asset)return font(null,asset.$asset===true?asset:S.decode(asset));
            return font(S.typography?.fonts[r.panelFont]||null);
        }
        if(key==='unityFont')return S.typography?.fonts[r.panelFont]||null;
        return r[key];
    }
    function channel(v){return Array.isArray(v)?v:[v.x,v.y]}
    function signature(value){
        if(!value)return [];
        switch(value.$type){
            case api+'FontDefinition':return [value.font||null,value.fontAsset||null];
            case api+'BoxShadow':return [...rgba(value.color),...channel(value.offset),
                value.blurRadius,value.spreadRadius,+!!value.inset];
            case api+'Background':return [selected(value),...signature(value.gradient||gradient())];
            case api+'BackgroundGradient':return [value.type,value.angle,+!!value.corner,value.shape,
                value.size,...channel(value.position),value.stops?.length??-1,...(value.stops||[]).flatMap(signature)];
            case api+'BackgroundGradientStop':return [...rgba(value.color),value.position,+!!value.positionIsPercent,+!!value.auto];
            default:return value.$style?[value.keyword,...(value.keyword?[]:signature(value.value))]:[value];
        }
    }
    function equal(x,y){
        if(x===y)return true;
        if(!x||!y||x.$type!==y.$type)return false;
        const a=signature(x),b=signature(y);
        return a.length===b.length&&a.every((v,i)=>v===b[i]);
    }
    function hash(x){
        let h=0;
        for(const item of signature(x)){
            const value=typeof item==='number'?item:item?.id||0;
            h=(Math.imul(h,397)^Math.round(value*65536))|0;
        }
        return h;
    }
    const wrappers={StyleBoxShadow:'BoxShadow',StyleFontDefinition:'FontDefinition',
        StyleBackground:'Background',StyleFont:'Font'};
    const types=new Set(['Background','BackgroundGradient','BackgroundGradientStop','BoxShadow',
        'FontDefinition',...Object.keys(wrappers)]);
    function call(kind,name,x,a,b,param,set){
        const field=name.slice(4);
        if(name==='op_Equality'||name==='op_Inequality')return +(equal(a,b)===(name==='op_Equality'));
        if(name==='Equals')return +equal(x,a?.$box?a.value:a);
        if(name==='GetHashCode')return hash(x);
        if(name==='ToString')return describe(x);
        if(Object.prototype.hasOwnProperty.call(wrappers,kind)){
            const inner=wrappers[kind];
            const blank=()=>inner==='Font'?null:emptyValue(inner);
            if(name==='.ctor'||name==='op_Implicit'){
                const keyword=param===api+'StyleKeyword'?a:0;
                let value=keyword?blank():inner==='FontDefinition'&&a?.$type!==api+inner?
                    a?.$type==='Font'?font(a):font(null,a):copy(a||blank());
                if(inner==='Background'&&!keyword&&a?.$type!==api+'Background'){
                    value=background();
                    if(a)value[a.$type==='Sprite'?'sprite':a.$type===api+'VectorImage'?'vectorImage':'texture']=a;
                }
                return set(record(kind,{$style:true,keyword,value}));
            }
            if(name==='get_value')return x.keyword?blank():copy(x.value);
            if(name==='get_keyword')return x.keyword;
            if(name==='set_value')return set({...x,keyword:0,value:copy(a)});
            if(name==='set_keyword')return set({...x,keyword:a});
        }
        if(kind==='Background'){
            if(name==='IsEmpty')return +(!selected(x)&&empty(x.gradient));
            if(name==='GetSelectedImage')return selected(x);
            if(name==='FromGradient')return background(copy(a));
            if(name==='get_gradient')return copy(x.gradient||gradient());
            const key=name.startsWith('From')?name==='FromTexture2D'?'texture':name[4].toLowerCase()+name.slice(5):
                name==='.ctor'||name==='op_Implicit'?'texture':field;
            if(name.startsWith('get_'))return x[key]??null;
            const value=name.startsWith('set_')?{...x}:background();
            if(key==='gradient'?!empty(a):a){
                for(const id of images)value[id]=null;
                value.gradient=gradient();
            }
            value[key]=key==='gradient'?copy(a):a;
            return set(value);
        }
        if(kind==='BackgroundGradientStop'){
            if(name==='Percent'||name==='Pixels')return stop(a,b,name==='Percent');
        }
        if(kind==='BackgroundGradient'){
            if(name==='Linear'||name==='Radial'){
                const radial=name==='Radial';
                const value=gradient({angle:radial?0:a,type:+radial,position:[.5,.5]});
                value.stops=radial?a:b;
                return value;
            }
            if(name==='IsEmpty')return +empty(x);
            if(name.startsWith('get_'))return field==='position'?copy(x[field]):x[field];
            if(name.startsWith('set_')){
                const value={...x,[field]:field==='position'?copy(a):a};
                if(field==='angle')value.corner=false;
                return set(value);
            }
        }
        if(kind==='FontDefinition'){
            if(name==='FromFont')return font(a);
            if(name==='FromSDFFont')return font(null,a);
            if(name.startsWith('get_'))return x[field]??null;
            const other=field==='font'?'fontAsset':'font';
            if(a&&x[other])throw S.exception('A font definition cannot hold both a Font and a FontAsset','System.InvalidOperationException');
            return set({...x,[field]:a});
        }
        throw Error('Unresolved panel value '+kind+'.'+name);
    }
    function describe(v){
        if(!v)return '';
        const decimal=(value,digits=2)=>String(Number(Math.fround(value).toFixed(digits)));
        if(v.$style)return v.keyword?['Undefined','Null','Auto','None','Initial'][v.keyword]:describe(v.value);
        if(v.$type===api+'FontDefinition')return v.font?.name||v.fontAsset?.name||'';
        if(v.$type===api+'Background')return selected(v)?.name||describe(v.gradient||gradient());
        if(v.$type===api+'BackgroundGradient'){
            if(empty(v))return '';
            const stops=v.stops.map(describe).join(', ');
            if(!v.type){
                const angle=v.corner?'to '+(Math.cos(v.angle)>0?'top':'bottom')+' '+(Math.sin(v.angle)<0?'left':'right'):
                    decimal(v.angle*M.deg)+'deg';
                return 'linear-gradient('+angle+', '+stops+')';
            }
            const words=[];
            if(v.shape||v.size)words.push(v.shape?'circle':'ellipse');
            if(v.size)words.push(['','farthest-side','closest-corner','closest-side'][v.size]);
            const {x,y}=v.position;
            if(Math.abs(x-.5)>5e-7||Math.abs(y-.5)>5e-7)words.push('at '+decimal(x*100)+'% '+decimal(y*100)+'%');
            return 'radial-gradient('+(words.length?words.join(' ')+', ':'')+stops+')';
        }
        if(v.$type===api+'BoxShadow'){
            const pos=ar(v.offset).map(t=>t.toFixed(2)).join(', ');
            const color=ar(v.color).map(t=>t.toFixed(3)).join(', ');
            return 'offset=('+pos+'), blurRadius='+v.blurRadius+', spreadRadius='+v.spreadRadius+
                ', color=RGBA('+color+'), inset='+(v.inset?'True':'False');
        }
        if(v.$type!==api+'BackgroundGradientStop')return v.name||'';
        const c=rgba(v.color),bytes=c.slice(0,3).map(x=>M.round(Math.fround(clamp(x)*255))).join(',');
        const shade=c[3]>=.999999?'rgb('+bytes+')':'rgba('+bytes+','+decimal(clamp(c[3]),3)+')';
        return v.auto?shade:shade+' '+(v.positionIsPercent?decimal(v.position*100)+'%':decimal(v.position)+'px');
    }
    function parse(tokens,scalar){
        const [kind,id,list]=tokens;
        if(kind!==10||!list?.length||id!==3&&id!==16)return;
        const radial=id===16;
        const groups=[[]];
        for(const item of list){
            if(item[0]===11)groups.push([]);
            else groups[groups.length-1].push(item);
        }
        const tint=t=>t?.[0]===4?t[1]:t?.[0]===7?t[2]:null;
        const result=gradient({type:+radial,angle:radial?0:Math.PI,position:[.5,.5]});
        const first=groups[0];
        if(!tint(first[0])){
            groups.shift();
            if(radial){
                let index=-1,y=false;
                for(const t of first){
                    const term=t[1];
                    if(term==='at'){index=0;continue}
                    if(index<0){
                        if(term==='ellipse'||term==='circle'){result.shape=+(term==='circle');continue}
                        const size=['farthest-corner','farthest-side','closest-corner','closest-side'].indexOf(term);
                        if(size<0)return;
                        result.size=size;
                        continue;
                    }
                    let pos=index;
                    if(term==='top'||term==='bottom')pos=1;
                    if(term==='left'||term==='right')pos=0;
                    if(term==='center'&&y)pos=0;
                    if(pos>1)return;
                    const value=t[0]===3&&t[2]===2?term/100:
                        term==='left'||term==='top'?0:term==='center'?.5:term==='right'||term==='bottom'?1:undefined;
                    if(value===undefined)return;
                    result.position[pos?'y':'x']=Math.fround(value);
                    y=!!pos;index++;
                }
            }else if(first.length===1){
                const a=scalar(first[0]);if(!Number.isFinite(a))return;
                result.angle=Math.fround(a*Math.PI/180);
            }else{
                if(first[0]?.[1]!=='to')return;
                let x=0,y=0;
                for(const t of first.slice(1)){
                    if(t[1]==='left')x=-1;
                    else if(t[1]==='right')x=1;
                    else if(t[1]==='top')y=-1;
                    else if(t[1]==='bottom')y=1;
                    else return;
                }
                result.angle=Math.fround(Math.atan2(x,-y));
                result.corner=!!(x&&y);
            }
        }
        const stops=result.stops=[];
        for(const group of groups){
            const c=tint(group[0]);
            if(!c||group.length>3)return;
            if(group.length===1)stops.push(stop(c,0,true,true));
            for(const t of group.slice(1)){
                if(t[0]!==2&&t[0]!==3)return;
                const percent=t[2]===2;
                stops.push(stop(c,percent?t[1]/100:t[1],percent));
            }
        }
        if(stops.length<2)return;
        for(const i of [0,stops.length-1])if(stops[i].auto)stops[i]=stop(stops[i].color,+!!i,true);
        // Unity resolves omitted stops before exposing the style if the
        // endpoints share units. Mixed units still need a measured box.
        let from=0;
        for(let i=1;i<stops.length;i++){
            const a=stops[from],b=stops[i];
            if(b.auto)continue;
            if(a.positionIsPercent===b.positionIsPercent||!a.position||!b.position)
                for(let j=from+1;j<i;j++)stops[j]=stop(stops[j].color,
                    a.position+(b.position-a.position)*(j-from)/(i-from),a.position?a.positionIsPercent:b.positionIsPercent);
            from=i;
        }
        return {backgroundImage:background(result)};
    }
    function parseShadow(list,scalar){
        let c=null,inset=false;
        const dims=[];
        if(list.length===1&&['none','initial','unset'].includes(list[0][1]))return {boxShadow:shadow()};
        for(const t of list){
            if(t[1]==='inset'){inset=true;continue}
            if(t[0]===4||t[0]===7&&t[2]){
                if(c)return;
                c=t[0]===4?t[1]:t[2];
            }else{
                const n=scalar(t);
                if(!Number.isFinite(n))return;
                dims.push(n);
            }
        }
        if(dims.length<2||dims.length>4||dims[2]<0)return;
        return {boxShadow:shadow({color:c||[0,0,0,1],offset:dims.slice(0,2),blurRadius:dims[2],spreadRadius:dims[3],inset})};
    }

    // CSS nesting is independent of grouping in the visual tree. Auto
    // elements participate directly in the nearest explicit context. A
    // zero z-index still confines positive and negative descendants.
    function stack(root,base){
        let next=base;
        function context(owner){
            const items=[];
            function gather(e){
                for(const child of e.children){
                    if((child.style.display??child.raw.display)===1)continue;
                    const z=child.style.zIndex??child.raw.zIndex;
                    const auto=z==null||!!z.keyword;
                    items.push({child,z:auto?0:z.value??z,auto,order:items.length});
                    if(auto)gather(child);
                }
            }
            gather(owner);
            items.sort((a,b)=>a.z-b.z||a.order-b.order);
            for(const {child,auto} of items){
                next+=12;
                child.stackOrder=next;
                if(!auto)context(child);
            }
        }
        root.stackOrder=next;context(root);root.stackEnd=next;
    }
    // Clip a convex polygon against a linear half-plane. Keep each
    // intersection on both adjacent bands so a repeated stop may cut a
    // perfectly sharp edge, including at a rounded corner.
    function side(poly,distance,positive=true){
        if(!poly.length)return poly;
        let a=poly[poly.length-1],da=distance(a),inside=positive?da>=0:da<=0;
        const out=[];
        for(const b of poly){
            const db=distance(b),keep=positive?db>=0:db<=0;
            if(keep!==inside){
                const t=da/(da-db);
                out.push(a.map((v,k)=>v+(b[k]-v)*t));
            }
            if(keep)out.push(b);
            inside=keep;da=db;a=b;
        }
        return out;
    }
    function mask(poly){
        const planes=[];
        for(let i=0;i<poly.length;i++){
            const [ax,ay]=poly[i],[bx,by]=poly[(i+1)%poly.length];
            const x=by-ay,y=ax-bx;
            if(Math.abs(x)+Math.abs(y)<1e-7)continue;
            const d=ax*x+ay*y;
            planes.push(p=>d-p[0]*x-p[1]*y);
        }
        return (points,outside,send)=>{
            for(const plane of planes){
                let pos=false,neg=false;
                for(const p of points){
                    const d=plane(p);
                    if(d>1e-7)pos=true;
                    if(d< -1e-7)neg=true;
                }
                if(!neg)continue;
                if(!pos){if(outside)send(points);return}
                if(outside)send(side(points,plane,false));
                points=side(points,plane);
                if(points.length<3)return;
            }
            if(!outside)send(points);
        };
    }
    function fan(output,points,pigment){
        if(points.length<3)return;
        const {batch,vertex,tri}=output;
        const first=vertex(batch,points[0],pigment(points[0]));
        let prev=vertex(batch,points[1],pigment(points[1]));
        for(let i=2;i<points.length;i++){
            const next=vertex(batch,points[i],pigment(points[i]));
            tri(batch,first,prev,next);
            prev=next;
        }
    }
    function geometry(g,w,h){
        // A direction to a corner bisects the adjacent corners in parameter
        // space. A numeric angle instead measures distance in panel pixels.
        if(!g.type){
            let dx=Math.sin(g.angle),dy=-Math.cos(g.angle);
            if(g.corner){dx=Math.sign(dx)/w;dy=Math.sign(dy)/h}
            if(Math.abs(dx)<1e-7)dx=0;
            if(Math.abs(dy)<1e-7)dy=0;
            const u=Math.abs(w*dx)+Math.abs(h*dy)||1;
            return {length:u/(Math.hypot(dx,dy)||1),t:p=>.5+((p[0]-w*.5)*dx+(p[1]-h*.5)*dy)/u};
        }
        const x=w*g.position.x,y=h*g.position.y;
        const either=g.size>=2?Math.min:Math.max;
        let rx=either(Math.abs(x),Math.abs(w-x)),ry=either(Math.abs(y),Math.abs(h-y));
        const corner=g.size%2===0;
        if(g.shape)rx=ry=corner?Math.hypot(rx,ry):either(rx,ry);
        else if(corner){rx*=Math.SQRT2;ry*=Math.SQRT2}
        return {x,y,rx,ry,length:rx};
    }
    function resolve(g,length){
        const values=[],px=Math.round(length),list=g.stops;
        let from=-1;
        for(let i=0;i<list.length;i++){
            const s=list[i];
            values.push({c:rgba(s.color)});
            if(s.auto&&i>0&&i<list.length-1)continue;
            let t=s.auto?+!!i:s.positionIsPercent?s.position:px?s.position/px:0;
            if(from>=0){
                const a=values[from].t;
                t=Math.max(t,a);
                for(let j=from+1;j<i;j++)values[j].t=a+(t-a)*(j-from)/(i-from);
            }
            values[i].t=t;
            from=i;
        }
        return values;
    }
    function fill(output,outer,g,w,h,under,tint){
        const shape=geometry(g,w,h),stops=resolve(g,shape.length);
        const end=stops[stops.length-1];
        const base=rgba(under||clear),color=rgba(tint||white);
        function pigment(c){
            const a=clamp(c[3]*color[3]),b=base[3]*(1-a),result=[0,0,0,a+b];
            if(a+b>0)for(let k=0;k<3;k++)result[k]=(c[k]*color[k]*a+base[k]*b)/(a+b);
            return result;
        }
        if(stops.length===1||g.type&&(!shape.rx||!shape.ry)){
            fan(output,outer,()=>pigment(end.c));return;
        }
        const {x,y,rx,ry,t}=shape;
        const limit=t?1:Math.max(...outer.map(p=>Math.hypot((p[0]-x)/rx,(p[1]-y)/ry)))+1e-5;
        let ring,cut;
        if(!t){
            const steps=Math.max(24,Math.min(128,Math.ceil(4*Math.sqrt(limit*Math.max(rx,ry)))));
            ring=[];
            // Circumscribe the last ring to cover every panel corner.
            for(let i=0;i<steps;i++){
                const a=tau*i/steps;
                ring.push([rx*Math.cos(a),ry*Math.sin(a)]);
            }
            cut=mask(outer);
        }
        const full=t?1:limit/Math.cos(Math.PI/ring.length);
        const bounds=[{t:Math.min(0,stops[0].t),c:stops[0].c},...stops,{t:Math.max(full,end.t),c:end.c}];
        for(let i=1;i<bounds.length;i++){
            const a=bounds[i-1],b=bounds[i];
            const low=Math.max(a.t,0),high=Math.min(b.t,full);
            if(!(high>low))continue;
            const at=param=>{
                const n=clamp((param-a.t)/(b.t-a.t));
                return pigment(a.c.map((v,j)=>v+(b.c[j]-v)*n));
            };
            if(t){
                let region=outer;
                if(low>0)region=side(region,p=>t(p)-low);
                if(high<1)region=side(region,p=>high-t(p));
                fan(output,region,p=>at(t(p)));
            }else{
                const point=(d,r)=>[x+d[0]*r,y+d[1]*r,r];
                let prev=ring[ring.length-1];
                for(const d of ring){
                    const area=[point(prev,low),point(prev,high),point(d,high)];
                    if(low)area.push(point(d,low));
                    cut(area,false,p=>fan(output,p,q=>at(q[2])));
                    prev=d;
                }
            }
        }
    }
    // Tessellate Gaussian coverage on parallel rounded contours. Clip the
    // shadow to the complement of the border box, or to the padding box
    // for inset shadows. The element's interior never gets darkened twice.
    function shade(output,clip,w,h,radii,effect,insets){
        const {offset,spreadRadius,blurRadius,inset}=effect;
        const c=rgba(effect.color);
        if(!clip.length||c[3]<=0)return;
        const [t,r,b,l]=inset?insets:[0,0,0,0];
        const cx=(l+w-r)/2+offset.x,cy=(t+h-b)/2+offset.y;
        const rx=(w-l-r)/2,ry=(h-t-b)/2;
        if(!(rx>0&&ry>0))return;
        const soft=Math.max(0,blurRadius),spread=inset?-spreadRadius:spreadRadius;
        const steps=radii.map(a=>Math.max(1,Math.min(12,Math.ceil(Math.sqrt(Math.max(0,a+spread+soft))))));
        const cut=mask(clip),pigment=p=>[c[0],c[1],c[2],c[3]*p[2]];
        function contour(distance,a){
            const points=[],dx=Math.max(0,rx+distance),dy=Math.max(0,ry+distance);
            for(let k=0;k<4;k++){
                const x=k===1||k===2?1:-1,y=k>1?1:-1;
                const radius=Math.max(0,Math.min(dx,dy,radii[k]+distance-(inset?Math.max(x>0?r:l,y>0?b:t):0)));
                for(let j=0;j<=steps[k];j++){
                    const angle=(k-2+j/steps[k])*Math.PI*.5;
                    points.push([cx+x*(dx-radius)+radius*Math.cos(angle),cy+y*(dy-radius)+radius*Math.sin(angle),a]);
                }
            }
            return points;
        }
        // For a hard edge only the solid polygon is needed.
        const bands=soft>0?[[-1.5,1],[-1,.977],[-.5,.841],[0,.5],[.5,.159],[1,.023],[1.5,0]]:[[0,1]];
        let prev=null;
        for(const [point,alpha] of bands){
            const next=contour(spread+point*soft,inset?1-alpha:alpha);
            if(!prev&&!inset)cut(next,true,q=>fan(output,q,pigment));
            if(prev)for(let i=0;i<prev.length;i++){
                const j=(i+1)%prev.length;
                cut([prev[i],next[i],next[j],prev[j]],!inset,q=>fan(output,q,pigment));
            }
            prev=next;
        }
        if(inset){
            const solid=()=>c;
            if(spread+1.5*soft<=-Math.min(rx,ry))fan(output,clip,solid);
            else mask(prev)(clip,true,q=>fan(output,q,solid));
        }
    }
    function emptyValue(kind){
        switch(kind){
            case 'Background':return background();
            case 'Font':return null;
            case 'BoxShadow':return shadow();
            case 'BackgroundGradient':return gradient();
            case 'BackgroundGradientStop':return stop(clear,0,false);
            case 'FontDefinition':return font();
            default:if(Object.prototype.hasOwnProperty.call(wrappers,kind))return record(kind,{$style:true,keyword:0,value:emptyValue(wrappers[kind])});
        }
    }
    return {material,setupMaterial,readMaterial,paintMaterial,types,call,gradient,shadow,font,properties,signature,parse,parseShadow,stack,fill,shade,resolve,geometry,emptyValue,equal};
}
