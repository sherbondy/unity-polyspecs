// uGUI auto layout. Resolve horizontal measurements and apply widths
// before computing vertical requirements. Keep geometry in canvas units.
function polyLayout(M,S){
    const {v,v2,copy,clamp,mix,add,mul,rotate}=M;
    const pending=new Set(),key=['x','y'],dim=['Width','Height'];
    const parent=n=>S.map[n.parent];
    const groupTypes=['UI.HorizontalLayoutGroup','UI.VerticalLayoutGroup','UI.GridLayoutGroup'];
    const kinds={element:'UI.LayoutElement',fit:'UI.ContentSizeFitter',aspect:'UI.AspectRatioFitter'};
    const on=c=>!!c?.$enabled&&!c.$dead;
    const callbacks=x=>S.doc.types?.[x?.$type]?.$layout;
    const metric=['min','preferred','flexible','max'];
    const axes=['Horizontal','Vertical'];
    const supports=type=>groupTypes.includes(type)||Object.values(kinds).includes(type);
    const children=n=>S.childNodes(n).filter(c=>c.ui&&!c.dead&&S.active(c));
    // Component order matters for ties and callbacks with side effects. The
    // same query lists cover explicit implementations, including components
    // added at runtime. Portable records can lack interface metadata.
    function members(n,role){
        const type='UI.ILayout'+role;
        if(S.doc.types?.$queries?.[type])return S.candidates(n,type)||[];
        const l=n.layout,found=[];
        if(role==='Element'){
            if(n.ui?.intrinsic&&n.components[n.kind])found.push(n.components[n.kind]);
            if(l?.element)found.push(l.element);
        }else if(role==='Controller'){
            if(l?.fit)found.push(l.fit);
            if(l?.aspect)found.push(l.aspect);
        }else if(role==='Ignorer'&&l?.element)found.push(l.element);
        if(role!=='Ignorer'&&l?.group)found.push(l.group);
        for(const script of n.scripts||[])if(!script.$dead&&S.matches(script,type))found.push(script);
        return found;
    }
    function participates(n){
        if(!n.ui||!S.active(n))return false;
        const ignorers=members(n,'Ignorer');
        // LayoutGroup queries the flag even on disabled behaviours. A
        // single component opting back in includes the child.
        return !ignorers.length||ignorers.some(x=>!property(x,'ignoreLayout'));
    }
    const group=n=>on(n?.layout?.group)||!!(n?.ui&&members(n,'Group').some(on));
    function configure(n,role,d){
        const type=role==='group'?groupTypes[d.axis]:kinds[role];
        const c=n.layout[role]=Object.assign(S.attach(n,type),d);
        c.$enabled=d.enabled!==false;
        if(role==='group'){
            n.ui.sendChildDimensionsChange=c.$enabled;
            c.padding=offsets(...d.padding);
            c.padding.owner=n;c.total=[];c.items=[];
            c.layoutPriority=0;
            if(d.axis===2){c.spacing=v2(...d.spacing);c.cellSize=v2(...d.cellSize)}
        }
        return c;
    }
    function create(n,type){
        const axis=groupTypes.indexOf(type);
        const role=axis>=0?'group':Object.keys(kinds).find(k=>kinds[k]===type);
        if(!n.layout)n.layout={};
        if(n.layout[role])return null;
        const d=role==='element'?{minWidth:-1,minHeight:-1,maxWidth:-1,maxHeight:-1,preferredWidth:-1,preferredHeight:-1,
            flexibleWidth:-1,flexibleHeight:-1,layoutPriority:1,ignoreLayout:false}:
            role==='fit'?{horizontalFit:0,verticalFit:0}:role==='aspect'?{aspectMode:0,aspectRatio:1}:
            {axis,childAlignment:0,padding:[0,0,0,0],...(
                axis===2?{cellSize:[100,100],spacing:[0,0],constraint:0,constraintCount:2,startCorner:0,startAxis:0}:
                {childForceExpandWidth:true,childForceExpandHeight:true,childControlWidth:true,childControlHeight:true,
                    childScaleWidth:false,childScaleHeight:false,reverseArrangement:false,spacing:0})};
        const c=configure(n,role,d);
        n.ui.layout={...n.ui.layout,[role]:d};
        n.raw={...n.raw,ui:{...n.raw.ui,layout:n.ui.layout}};
        mark(n);
        return c;
    }
    const size=(n,a)=>n?.rect?.[a+2]||0;
    const controlled=(g,a)=>g['childControl'+dim[a]];
    const expand=(g,a)=>g['childForceExpand'+dim[a]];
    const factor=(g,n,a)=>g['childScale'+dim[a]]?n.s[key[a]]:1;
    const align=(g,a)=>(a?Math.floor(g.childAlignment/3):g.childAlignment%3)*.5;
    const inset=(g,a)=>a?g.padding.top:g.padding.left;
    const padding=(g,a)=>inset(g,a)+(a?g.padding.bottom:g.padding.right);
    function offsets(left=0,right=0,top=0,bottom=0){
        return {$type:'RectOffset',left,right,top,bottom};
    }
    function attach(n){
        const u=n.ui;
        u.anchorMin=v2(...(u.anchorMin||[.5,.5]));
        u.anchorMax=v2(...(u.anchorMax||[.5,.5]));
        if(!u.layout)return;
        n.layout={};
        for(const role of Object.keys(u.layout))configure(n,role,u.layout[role]);
    }
    function layoutRoot(n){
        if(!n?.ui||n.dead)return null;
        let root=n;
        while(group(parent(root)))root=parent(root);
        return root!==n||members(root,'Controller').some(on)?root:null;
    }
    function mark(n){
        const root=layoutRoot(n);
        if(!refreshing&&root){
            pending.add(root);
            S.canvasUpdates?.install();
        }
    }
    function anchored(n,k){return n.p[k]-n.ui.offset[k]}
    function span(n,a){
        const u=n.ui,k=key[a];
        return size(parent(n),a)*(u.anchorMax[k]-u.anchorMin[k]);
    }
    // Changes flow down stretch anchors immediately. Child positions are
    // relative to the parent's lower-left plus the pivot-weighted anchor.
    const changedRects=new Set();
    function notifyRects(){
        if(!changedRects.size)return;
        const records=Array.from(changedRects);
        changedRects.clear();
        for(const node of records)if(!node.dead){
            S.canvasUpdates?.dimensions(node);
            const message=(target,event)=>{
                for(const s of target.scripts?.slice()||[])
                    if(!s.$dead&&!s.$dying&&s.$awake)S.invoke(s,event);
            };
            message(node,'OnRectTransformDimensionsChange');
            const p=parent(node);
            if(p?.ui?.sendChildDimensionsChange)message(p,'OnChildRectTransformDimensionsChange');
        }
    }
    function sync(n,a,pos){
        const r=n.rect,u=n.ui,k=key[a],p=parent(n);
        if(pos===undefined)pos=anchored(n,k);
        const extent=span(n,a),length=u.size[k]+extent,lo=-u.pivot[k]*length;
        u.offset[k]=p?.rect?p.rect[a]+size(p,a)*u.anchorMin[k]+u.pivot[k]*extent:0;
        n.p[k]=u.offset[k]+pos;
        if(r[a]===lo&&r[a+2]===length)return;
        r[a]=lo;r[a+2]=length;
        if((S.canvasUpdates&&(u.customGraphic||u.meshGraphic))||n.scripts?.length||p?.ui?.sendChildDimensionsChange)
            changedRects.add(n);
        for(const child of S.childNodes(n))if(child.ui){
            sync(child,a);
            if(child.layout&&!refreshing)mark(child);
        }
    }
    function reparent(n,keep){
        if(!n.ui)return;
        for(let a=0;a<2;a++){
            const k=key[a],p=n.p[k];
            if(keep)n.ui.size[k]=n.rect[a+2]-span(n,a);
            sync(n,a);
            if(keep)n.p[k]=p;
        }
        mark(n);
    }
    // Sliders and scroll views drive anchors but keep the authored
    // pivot, inset and sizeDelta on axes they do not own.
    function anchors(n,a,min,max,delta,position){
        const u=n.ui,k=key[a],size=delta??u.size[k];
        if(u.anchorMin[k]===min&&u.anchorMax[k]===max&&u.size[k]===size&&
            (position===undefined||position===anchored(n,k)))return;
        u.anchorMin[k]=min;u.anchorMax[k]=max;u.size[k]=size;
        sync(n,a,position);
        mark(n);
    }
    function setSize(n,a,length){
        n.ui.size[key[a]]=length-span(n,a);
        sync(n,a);
    }
    function drive(n,a,start,width,scale=1){
        const u=n.ui,k=key[a];
        u.anchorMin[k]=u.anchorMax[k]=a;
        if(width!=null)u.size[k]=width;
        const distance=start+u.size[k]*scale*(a?1-u.pivot[k]:u.pivot[k]);
        sync(n,a,a?-distance:distance);
    }
    function property(x,name){
        const id=callbacks(x)?.['get_'+name];
        if(id!=null)return S.run(id,[x]);
        if(x[name]!==undefined)return x[name];
        const n=x.$node;
        if(name==='layoutPriority')return n.ui?.intrinsic?.[6]??0;
        const a=+name.endsWith('Height'),i=metric.findIndex(p=>name.startsWith(p));
        if(i<0)return 0;
        if(x.total)return x.total[a]?.[i]??(i===3?Infinity:0);
        if(i===3)return x.$type==='UI.LayoutElement'?-1:n.ui?.intrinsic?.[7+a]??Infinity;
        if(i===1&&x.$type==='UI.Text'&&n.ui.legacy)
            return S.typography.metrics(n)[a?'height':'width'];
        if(x.$type==='UI.Image'&&n.ui.sprite!==undefined&&S.doc.pictures)
            return S.ui.call('UI.Image','get_'+name,x,[]);
        if(x.$type==='UI.ScrollRect')return 0;
        return n.ui?.intrinsic?.[3*a+i]??(i===2?-1:0);
    }
    function select(n,read,initial=0,source=null,prefer=null){
        let priority=-2147483648,result=initial,winner=null;
        if(S.active(n))for(const x of members(n,'Element')){
            if(!on(x))continue;
            const rank=property(x,'layoutPriority');
            if(rank<priority)continue;
            const v=typeof read==='string'?property(x,read):S.broadcast(read,[x]);
            if(!(v>=0))continue;
            if(rank>priority||(prefer===-1?v<result:prefer?S.broadcast(prefer,[v,result]):v>result)){
                priority=rank;result=v;winner=x;
            }
        }
        if(source)S.write(source,winner);
        return result;
    }
    function preferred(n,a){
        // Resolve three independent priorities in component order. A custom
        // element can supply just one bound and delegate the rest to a graphic.
        let min=0,want=0,max=3.4028234663852886e+38;
        let lowRank=-2147483648,wantRank=lowRank,highRank=lowRank;
        if(S.active(n))for(const x of members(n,'Element')){
            if(!on(x))continue;
            const rank=property(x,'layoutPriority');
            if(rank>=lowRank){
                const v=property(x,'min'+dim[a]);
                if(v>=0&&(rank>lowRank||v>min)){min=v;lowRank=rank}
            }
            if(rank>=wantRank){
                const v=property(x,'preferred'+dim[a]);
                if(v>=0&&(rank>wantRank||v>want)){want=v;wantRank=rank}
            }
            if(rank>=highRank){
                const v=property(x,'max'+dim[a]);
                if(v>=0&&(rank>highRank||v<max)){max=v;highRank=rank}
            }
        }
        return want<min?min:Math.min(want,max);
    }
    function value(n,a,i){
        if(i===1)return preferred(n,a);
        if(i===3)return select(n,'max'+dim[a],Infinity,null,-1);
        return select(n,metric[i]+dim[a]);
    }
    function demand(n,a,control=true,force=false){
        if(!control){
            const width=n.ui.size[key[a]];
            return [width,width,force?1:0,Infinity];
        }
        const min=value(n,a,0),max=value(n,a,3),pref=value(n,a,1);
        return [min,pref,Math.max(force?1:0,value(n,a,2)),max];
    }
    function cells(g,a){
        const k=key[a],cell=g.cellSize[k]+g.spacing[k];
        if(cell<=0)return 0x7fffffff;
        return Math.max(1,Math.floor((size(g.$node,a)-padding(g,a)+g.spacing[k]+.001)/cell));
    }
    function gridMeasure(g,count,a){
        const c=Math.max(1,g.constraintCount),k=key[a];
        const preferred=g.constraint===a+1?c:g.constraint?Math.ceil(count/c-.001):
            a?Math.ceil(count/cells(g,0)):Math.ceil(Math.sqrt(count));
        const total=n=>padding(g,a)+(g.cellSize[k]+g.spacing[k])*n-g.spacing[k];
        return [total(!a&&!g.constraint?1:preferred),total(preferred),-1];
    }
    function measure(g,a){
        if(!a)g.items=S.childNodes(g.$node).filter(participates);
        const children=g.items;
        if(g.axis===2){g.total[a]=gridMeasure(g,children.length,a);return}
        const main=g.axis===a,space=padding(g,a),gaps=main?g.spacing*Math.max(0,children.length-1):0;
        let min=0,pref=0,flex=0,max=main&&children.length?0:Infinity;
        for(const n of children){
            const k=factor(g,n,a),d=demand(n,a,controlled(g,a),expand(g,a));
            min=main?min+k*d[0]:Math.max(min,k*d[0]);
            pref=main?pref+k*d[1]:Math.max(pref,k*d[1]);
            flex=main?flex+k*d[2]:Math.max(flex,k*d[2]);
            const limit=d[3]===Infinity?Infinity:k*d[3];
            max=main?max+limit:Math.min(max,limit);
        }
        max=Math.max(min,max);
        const fixed=space+gaps;
        g.total[a]=[fixed+min,fixed+clamp(pref,min,max),flex,fixed+max];
    }
    function grid(g,a){
        const count=g.items.length;
        if(!count)return;
        const main=g.startAxis,k=key[a],c=Math.max(1,g.constraintCount);
        const stride=!g.constraint?cells(g,main):g.constraint===main+1?c:Math.max(1,Math.ceil(count/c));
        const bands=Math.ceil(count/stride),constrained=g.constraint===2-main;
        const used=a===main?Math.min(count,stride):constrained?Math.min(c,count):Math.min(g.constraint?bands:cells(g,a),bands);
        const gap=g.spacing[k],step=g.cellSize[k]+gap;
        const first=inset(g,a)+align(g,a)*(size(g.$node,a)-padding(g,a)-used*step+gap);
        for(let i=0;i<count;i++){
            // With a fixed cross-axis count leave at least one item in
            // each remaining band, even on a partly filled last row.
            const band=constrained?Math.max(Math.floor(i/stride),c-count+i):Math.floor(i/stride);
            const within=band*stride>i?0:i%stride;
            const cell=a===main?within:band;
            const fromEnd=(g.startCorner&(1<<a))!==0;
            drive(g.items[i],a,first+(fromEnd?used-cell-1:cell)*step,g.cellSize[k]);
        }
    }
    // Each flexible child consumes increasing space until its cap. Process
    // caps in order, then share the rest among the still flexible children.
    function distribute(cells,available,weight){
        if(available<=0||weight<=0)return [0,Math.max(available,0)];
        let units=available/weight,limits=null;
        for(const c of cells)if(c.grow>0&&Number.isFinite(c.cap)){
            c.until=(c.cap-c.base)/c.grow;
            (limits||(limits=[])).push(c);
        }
        if(limits){
            limits.sort((x,y)=>x.until-y.until);
            let remaining=0;
            for(const c of cells)if(c.grow>0)remaining++;
            for(const c of limits){
                if(c.until>units)break;
                c.full=true;
                available-=(c.cap-c.base)*c.scale;
                weight-=c.grow*c.scale;
                if(--remaining===0||weight<=0)return [units,Math.max(0,available)];
                units=available/weight;
            }
        }
        return [units,0];
    }
    function place(g,a){
        if(!a){
            disown(g);
            for(const child of g.items)own(g,child);
        }
        if(g.axis===2){grid(g,a);return}
        const main=g.axis===a,length=size(g.$node,a),inner=length-padding(g,a),alignBy=align(g,a);
        const [min,pref,flex]=g.total[a];
        const fraction=pref!==min?clamp((length-min)/(pref-min)):0;
        const control=controlled(g,a),force=expand(g,a);
        const first=g.reverseArrangement?g.items.length-1:0,step=g.reverseArrangement?-1:1;
        if(!main){
            for(let i=first;i>=0&&i<g.items.length;i+=step){
                const n=g.items[i],scale=factor(g,n,a);
                const [lo,hi,grow,cap]=demand(n,a,control,force);
                const width=clamp(inner,lo,Math.max(lo,Math.min(cap,grow>0?length:hi)));
                let start=inset(g,a)+(inner-width*scale)*alignBy;
                if(!control)start+=alignBy*(width-n.ui.size[key[a]]);
                drive(n,a,start,control?width:null,scale);
            }
            return;
        }
        let used=g.spacing*Math.max(0,g.items.length-1);
        const sizes=[];
        for(const n of g.items){
            const [lo,hi,grow,limit]=demand(n,a,control,force),scale=factor(g,n,a);
            const base=mix(lo,hi,fraction);
            sizes.push({base,scale,grow,cap:Math.max(limit,lo,base)});
            used+=base*scale;
        }
        const [units,unused]=distribute(sizes,inner-used,flex);
        let cursor=inset(g,a)+unused*alignBy;
        for(let i=first;i>=0&&i<g.items.length;i+=step){
            const n=g.items[i],c=sizes[i];
            const width=c.full?c.cap:Math.min(c.cap,c.base+c.grow*units);
            const offset=control?0:alignBy*(width-n.ui.size[key[a]]);
            drive(n,a,cursor+offset,control?width:null,c.scale);
            cursor+=width*c.scale+g.spacing;
        }
    }
    function validAspect(n){
        if(!n.ui.canvas||!n.ui.screen)return true;
        for(let p=parent(n);p;p=parent(p))if(p.ui?.canvas)return true;
        return false;
    }
    function fit(n,a,x){
        if(!a)disown(x);
        if(x===n.layout.fit){
            const mode=a?x.verticalFit:x.horizontalFit;
            if(mode){own(x,n);setSize(n,a,value(n,a,mode-1))}
            return;
        }
        if(!validAspect(n))return;
        const ratio=Math.max(.001,x.aspectRatio),mode=x.aspectMode;
        if(mode)own(x,n);
        if(mode===1&&a===1)setSize(n,1,size(n,0)/ratio);
        else if(mode===2&&a===0)setSize(n,0,size(n,1)*ratio);
        else if(mode>=3){
            const p=parent(n),width=size(p,0),height=size(p,1);
            if(!p?.rect)return;
            const useWidth=(width<height*ratio)===(mode===3);
            const w=useWidth?width:height*ratio;
            n.ui.anchorMin[key[a]]=0;n.ui.anchorMax[key[a]]=1;
            n.ui.size[key[a]]=(a?w/ratio:w)-size(p,a);
            sync(n,a,0);
        }
    }
    const building=new Set();
    let refreshing=false;
    function calculate(n,a){
        const elements=members(n,'Element').filter(on);
        if(!elements.length&&!members(n,'Group').length)return;
        // Unity measures children in sibling order, then the parent.
        // Reversing a pre-order list would reverse the siblings as well.
        for(const child of children(n))calculate(child,a);
        for(const x of elements)stage(x,'CalculateLayoutInput'+axes[a],a,true);
    }
    function control(n,a){
        const controllers=members(n,'Controller').filter(on);
        if(!controllers.length)return;
        for(const self of [true,false])for(const x of controllers){
            const own=x===n.layout?.fit||x===n.layout?.aspect||S.matches(x,'UI.ILayoutSelfController');
            if(!!own===self)stage(x,'SetLayout'+axes[a],a,false);
        }
        for(const child of children(n))control(child,a);
    }
    function stage(x,name,a,measuring){
        const id=callbacks(x)?.[name];
        if(id!=null)return S.run(id,[x]);
        const n=x.$node,l=n.layout;
        if(x===l?.group){
            if(measuring)measure(x,a);
            else if(x.total[a])place(x,a);
        }else if(!measuring&&(x===l?.fit||x===l?.aspect))fit(n,a,x);
    }
    function rebuild(root){
        if(!root?.ui||root.dead||!S.active(root)||building.has(root))return;
        building.add(root);refreshing=true;
        try{
            for(let a=0;a<2;a++){calculate(root,a);control(root,a)}
        }finally{
            building.delete(root);
            refreshing=building.size!==0;
        }
        if(!refreshing)notifyRects();
    }
    function flush(){
        if(refreshing)return;
        const depth=n=>{let d=0;while((n=parent(n)))d++;return d};
        const work=Array.from(pending).filter(n=>!n.dead);
        pending.clear();
        work.sort((a,b)=>depth(a)-depth(b));
        for(const root of work)rebuild(root);
        notifyRects();
    }
    // Resolve both rectangles in the target plane. Screen-space bounds
    // lose the depth and basis information needed by rotated world canvases.
    const fitResult={ok:0,inside:1,tooLarge:2,plane:3,rotation:4,size:5};
    // Compose the transform only along the path between panels. Going
    // through world space and back amplifies rounding by 1 / canvas scale,
    // so a tilted world canvas can appear non-coplanar with its own child.
    function relative(from,to){
        const up=[],down=[],steps=new Map();
        for(let n=from;n;n=parent(n)){
            if(steps.has(n)||up.length>128)throw Error('Scene hierarchy depth or cycle');
            steps.set(n,up.length);up.push(n);
        }
        for(let n=to;n;n=parent(n)){
            if(steps.has(n)){up.length=steps.get(n);break}
            if(down.length>128)throw Error('Scene hierarchy depth or cycle');
            down.push(n);
        }
        return (p,vector=false)=>{
            for(let i=0;i<up.length;i++)p=M.transformPoint(S.viewLocal(up[i]),p,false,vector);
            for(let i=down.length-1;i>=0;i--)p=M.transformPoint(S.viewLocal(down[i]),p,true,vector);
            return p;
        };
    }
    function fitInside(n,target,shrink,method){
        const t=target?.$node;
        if(!t?.rect||t.dead)throw S.exception('target','System.ArgumentNullException');
        const local=relative(n,t);
        const origin=local(v()),dx=local(v(1,0,0),true),dy=local(v(0,1,0),true);
        const eps=1e-5;
        const coplanar=Math.abs(origin.z)<=eps&&Math.abs(dx.z)<=eps&&Math.abs(dy.z)<=eps;
        if(method==='IsCoplanarWith')return +coplanar;
        if(method==='TryFitInsideCoplanarRectTransform'){
            if(!coplanar)return fitResult.plane;
            if(Math.abs(dx.y)>eps||Math.abs(dy.x)>eps)return fitResult.rotation;
        }
        const box=t.rect,r=n.rect;
        if(!(box[2]>0&&box[3]>0))return fitResult.size;
        const x0=r[0]*dx.x,x1=(r[0]+r[2])*dx.x,y0=r[1]*dy.y,y1=(r[1]+r[3])*dy.y;
        const w=Math.abs(x1-x0),h=Math.abs(y1-y0);
        const ratio=Math.min(1,w?box[2]/w:1,h?box[3]/h:1);
        if(ratio<1&&!shrink)return fitResult.tooLarge;
        const x=clamp(origin.x,box[0]-Math.min(x0,x1)*ratio,box[0]+box[2]-Math.max(x0,x1)*ratio);
        const y=clamp(origin.y,box[1]-Math.min(y0,y1)*ratio,box[1]+box[3]-Math.max(y0,y1)*ratio);
        if(ratio===1&&Math.abs(origin.x-x)<=eps&&Math.abs(origin.y-y)<=eps)return fitResult.inside;
        if(ratio<1){
            // Fit changes the anchored dimensions. Scaling the transform
            // changes both descendant graphics and the local hit bounds.
            const width=r[2]*ratio,height=r[3]*ratio;
            setSize(n,0,width);setSize(n,1,height);
        }
        const point=v(x,y,origin.z);
        n.p=M.single(relative(t,parent(n))(point));
        if(S.spatialRead)S.physics.moved(n);
        mark(n);
        return fitResult.ok;
    }
    function adjustedPivot(n,next,keepChildren){
        const u=n.ui,before=n.rect.slice();
        const delta=v((next.x-u.pivot.x)*before[2],(next.y-u.pivot.y)*before[3],0);
        const p=add(n.p,rotate(n.q,mul(n.s,delta)));
        const kids=keepChildren?S.childNodes(n).map(c=>[c,M.sub(c.p,delta)]):[];
        u.pivot=copy(next);
        sync(n,0);sync(n,1);
        n.p=p;
        for(const [child,position] of kids)child.p=position;
        mark(n);
    }
    const drivers=new WeakMap();
    function own(controller,n){
        if(!on(controller)||!n?.ui)return;
        let driven=drivers.get(controller);
        if(!driven)drivers.set(controller,driven=new Set());
        driven.add(n);
        n.ui.drivenByObject=controller;
    }
    function disown(controller){
        const driven=drivers.get(controller);
        if(!driven)return;
        for(const n of driven)if(n.ui?.drivenByObject===controller){
            n.ui.drivenProperties=0;
            n.ui.drivenByObject=null;
        }
        drivers.delete(controller);
    }
    function controller(x,enabled){
        if(!enabled)disown(x);
        const n=x.$node;
        if(n.layout?.group===x)n.ui.sendChildDimensionsChange=enabled;
        mark(n);
    }
    let reapplied;
    function reapply(n){
        if(!n.ui||n.dead)return;
        mark(n);
        if(reapplied)S.broadcast(reapplied,[n.components.Transform]);
    }
    function rect(n,name,args){
        const [a,b,c]=args,u=n.ui,r=n.rect;
        if(name==='get_sendChildDimensionsChange')return +!!u.sendChildDimensionsChange;
        if(name==='set_sendChildDimensionsChange'){u.sendChildDimensionsChange=!!a;return}
        if(name==='get_drivenByObject')return u.drivenByObject&&!u.drivenByObject.$dead&&!u.drivenByObject.$node?.dead?u.drivenByObject:null;
        if(name==='set_drivenByObject'){u.drivenByObject=a;return}
        if(name==='get_drivenProperties')return u.drivenProperties||0;
        if(name==='set_drivenProperties'){u.drivenProperties=a;return}
        if(name==='SetPivotWithCounterAdjust')return adjustedPivot(n,a,b);
        if(name==='IsCoplanarWith'||name==='FitInsideCoplanarRectTransform'||name==='TryFitInsideCoplanarRectTransform')
            return fitInside(n,a,b,name);
        if(name==='get_rect')return {x:r[0],y:r[1],width:r[2],height:r[3]};
        if(name==='GetLocalCorners'||name==='GetWorldCorners'){
            if(!a||a.length<4)return;
            const world=name==='GetWorldCorners';
            for(let i=0;i<4;i++){
                const p=v(r[0]+(i>=2?r[2]:0),r[1]+(i===1||i===2?r[3]:0),0);
                a[i]=world?S.unityProject(n,p):p;
            }
            return;
        }
        if(name==='ForceUpdateRectTransforms'){flush();return}
        if(name==='SetSizeWithCurrentAnchors'){setSize(n,a,b);mark(n);return}
        if(name==='SetInsetAndSizeFromParentEdge'){
            const axis=a>>1,k=key[axis],far=a===1||a===2;
            u.anchorMin[k]=u.anchorMax[k]=+far;u.size[k]=c;
            sync(n,axis,far?-b-c*(1-u.pivot[k]):b+c*u.pivot[k]);mark(n);return;
        }
        const property=name.slice(4),read=name.startsWith('get_');
        if(property==='anchoredPosition'||property==='anchoredPosition3D'){
            if(read)return property.endsWith('3D')?v(anchored(n,'x'),anchored(n,'y'),n.p.z):v2(anchored(n,'x'),anchored(n,'y'));
            n.p.x=u.offset.x+a.x;n.p.y=u.offset.y+a.y;
            if(a.z!==undefined)n.p.z=a.z;
            return;
        }
        if(property==='offsetMin'||property==='offsetMax'){
            const high=property==='offsetMax',result=v2();
            for(let i=0;i<2;i++){
                const k=key[i],base=anchored(n,k),old=base+u.size[k]*(+high-u.pivot[k]);
                result[k]=old;
                if(!read){
                    const change=a[k]-old;
                    u.size[k]+=high?change:-change;
                    sync(n,i,base+change*(high?u.pivot[k]:1-u.pivot[k]));
                }
            }
            if(read)return result;
        }else{
            const field=property==='sizeDelta'?'size':property;
            if(read)return copy(u[field]);
            u[field]=copy(a);
            sync(n,0);sync(n,1);
        }
        mark(n);
    }
    function call(type,name,x,args){
        const [a,b]=args,k=name.slice(4);
        if(type==='RectTransform'){
            if(name==='add_reapplyDrivenProperties'||name==='remove_reapplyDrivenProperties'){
                reapplied=S.combine(reapplied,a,name.startsWith('remove_'));
                return;
            }
            const result=rect(x.$node,name,args);
            if(!refreshing)notifyRects();
            return result;
        }
        if(type==='RectOffset'){
            if(name==='.ctor')return offsets(...args);
            if(name==='get_horizontal')return x.left+x.right;
            if(name==='get_vertical')return x.top+x.bottom;
            if(name==='Add'||name==='Remove'){
                const sign=name==='Add'?1:-1;
                return {x:a.x-sign*x.left,y:a.y-sign*x.top,
                    width:a.width+sign*(x.left+x.right),height:a.height+sign*(x.top+x.bottom)};
            }
            if(name.startsWith('get_'))return x[k];
            x[k]=a;mark(x.owner);return;
        }
        if(type==='UI.LayoutRebuilder'){
            if(name==='IsLayoutRebuildPending'){
                const root=layoutRoot(a?.$node);
                return +(pending.has(root)||building.has(root));
            }
            if(name==='ForceRebuildLayoutImmediate')rebuild(a?.$node);
            else mark(a?.$node);
            return;
        }
        if(type==='UI.LayoutUtility'){
            const custom=name==='GetLayoutProperty'&&args.length===5;
            if(!a){const source=args[custom?4:3];if(source)S.write(source,null);return 0}
            if(name==='GetLayoutProperty')return custom?select(a.$node,b,args[3],args[4],args[2]):select(a.$node,b,args[2],args[3]);
            const axis=name.endsWith('Size')?+!!b:+name.endsWith('Height');
            return value(a.$node,axis,name.startsWith('GetMin')?0:name.startsWith('GetPreferred')?1:name.startsWith('GetMax')?3:2);
        }
        if(name==='IsComponentValidOnObject')return +validAspect(x.$node);
        if(name==='IsAspectModeValid')return +(x.aspectMode<3||!!parent(x.$node));
        if(name.startsWith('CalculateLayoutInput')||name.startsWith('SetLayout'))
            return stage(x,name,+name.endsWith('Vertical'),name.startsWith('Calculate'));
        if(name.startsWith('get_')){
            if(k==='layoutPriority'||k==='ignoreLayout'||/^(min|max|preferred|flexible)(Width|Height)$/.test(k))
                return +property(x,k);
            return typeof x[k]==='boolean'?+x[k]:copy(x[k]);
        }
        if(name.startsWith('set_')){
            x[k]=k==='constraintCount'?Math.max(1,a):k==='aspectRatio'?clamp(a,.001,1000):copy(a);
            if(k==='padding')x.padding.owner=x.$node;
            mark(x.$node);return;
        }
        rebuild(x.$node);
    }
    return {attach,mark,flush,reparent,call,rect,anchors,rebuild,create,supports,own,disown,reapply,controller};
}
