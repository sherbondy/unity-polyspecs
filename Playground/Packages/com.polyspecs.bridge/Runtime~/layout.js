// uGUI auto layout. Resolve horizontal measurements and apply widths
// before computing vertical requirements. Keep geometry in canvas units.
function polyLayout(M,S){
    const {v,v2,copy,clamp,mix,add,mul,rotate}=M;
    const pending=new Set(),key=['x','y'],dim=['Width','Height'];
    const parent=n=>S.map[n.parent];
    const groupTypes=['UI.HorizontalLayoutGroup','UI.VerticalLayoutGroup','UI.GridLayoutGroup'];
    const kinds={element:'UI.LayoutElement',fit:'UI.ContentSizeFitter',aspect:'UI.AspectRatioFitter'};
    const on=c=>!!c?.$enabled;
    const participates=n=>n.ui&&S.active(n)&&!(on(n.layout?.element)&&n.layout.element.ignoreLayout);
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
        for(const role of Object.keys(u.layout)){
            const d=u.layout[role],type=role==='group'?groupTypes[d.axis]:kinds[role];
            const c=n.layout[role]=Object.assign(S.attach(n,type),d);
            c.$enabled=d.enabled;
            if(role==='group'){
                c.padding=offsets(...d.padding);
                c.padding.owner=n;c.total=[];
                if(d.axis===2){c.spacing=v2(...d.spacing);c.cellSize=v2(...d.cellSize)}
            }
        }
    }
    function mark(n){
        if(!n?.ui||n.dead)return;
        let root=n;
        while(on(parent(root)?.layout?.group))root=parent(root);
        if(root.layout)pending.add(root);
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
        for(const node of records)if(!node.dead)S.canvasUpdates.dimensions(node);
    }
    function sync(n,a,pos){
        const r=n.rect,u=n.ui,k=key[a],p=parent(n);
        if(pos===undefined)pos=anchored(n,k);
        const extent=span(n,a),length=u.size[k]+extent,lo=-u.pivot[k]*length;
        u.offset[k]=p?.rect?p.rect[a]+size(p,a)*u.anchorMin[k]+u.pivot[k]*extent:0;
        n.p[k]=u.offset[k]+pos;
        if(r[a]===lo&&r[a+2]===length)return;
        r[a]=lo;r[a+2]=length;
        if(S.canvasUpdates&&(u.customGraphic||u.meshGraphic))changedRects.add(n);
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
    function value(n,a,i){
        const l=n.layout,el=l?.element,intrinsic=n.ui?.intrinsic;
        let priority=-Infinity,result=0;
        if(intrinsic&&n.visible!==false&&intrinsic[3*a+i]>=0){
            priority=intrinsic[6];result=intrinsic[3*a+i];
            if(i===1&&n.ui.legacy)result=S.typography.metrics(n)[a?'height':'width'];
        }
        const total=l?.group?.total[a];
        if(total&&on(l.group)&&total[i]>=0&&priority<=0){
            result=priority<0?total[i]:Math.max(result,total[i]);
            priority=0;
        }
        if(on(el)&&el.layoutPriority>=priority){
            const v=el[['min','preferred','flexible'][i]+dim[a]];
            if(v>=0)result=el.layoutPriority===priority?Math.max(result,v):v;
        }
        return result;
    }
    function demand(n,a,control=true,force=false){
        const min=control?value(n,a,0):n.ui.size[key[a]];
        return [min,control?Math.max(min,value(n,a,1)):min,Math.max(force?1:0,control?value(n,a,2):0)];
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
        const children=g.items=S.childNodes(g.$node).filter(participates);
        if(g.axis===2){g.total[a]=gridMeasure(g,children.length,a);return}
        if(g.reverseArrangement)children.reverse();
        const main=g.axis===a,space=padding(g,a),gaps=main?g.spacing*Math.max(0,children.length-1):0;
        let min=0,pref=0,flex=0;
        for(const n of children){
            const k=factor(g,n,a),d=demand(n,a,controlled(g,a),expand(g,a));
            min=main?min+k*d[0]:Math.max(min,k*d[0]);
            pref=main?pref+k*d[1]:Math.max(pref,k*d[1]);
            flex=main?flex+k*d[2]:Math.max(flex,k*d[2]);
        }
        g.total[a]=[space+gaps+min,space+gaps+Math.max(min,pref),flex];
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
    function place(g,a){
        if(g.axis===2){grid(g,a);return}
        const main=g.axis===a,length=size(g.$node,a),inner=length-padding(g,a),alignBy=align(g,a);
        const [min,pref,flex]=g.total[a],extra=Math.max(0,length-pref);
        const fraction=pref>min?clamp((length-min)/(pref-min)):0;
        let cursor=inset(g,a)+(flex>0?0:extra*alignBy);
        const control=controlled(g,a);
        for(const n of g.items){
            const [lo,hi,grow]=demand(n,a,control,expand(g,a)),scale=factor(g,n,a);
            const lengthInCell=main?mix(lo,hi,fraction)+(flex>0?extra*grow/flex:0):clamp(inner,lo,grow>0?length:hi);
            let start=main?cursor:inset(g,a)+(inner-lengthInCell*scale)*alignBy;
            if(!control)start+=alignBy*(lengthInCell-n.ui.size[key[a]]);
            drive(n,a,start,control?lengthInCell:null,scale);
            cursor+=lengthInCell*scale+g.spacing;
        }
    }
    function fit(n,a,l){
        if(on(l.fit)){
            const mode=a?l.fit.verticalFit:l.fit.horizontalFit;
            if(mode)setSize(n,a,demand(n,a)[mode-1]);
        }
        if(!on(l.aspect))return;
        const ratio=Math.max(.001,l.aspect.aspectRatio),mode=l.aspect.aspectMode;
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
    let refreshing=false;
    function rebuild(root){
        if(!root?.ui||root.dead||!S.active(root)||refreshing)return;
        const work=[];
        function gather(n){
            if(n.layout)work.push(n);
            for(const c of S.childNodes(n))if(c.ui&&S.active(c))gather(c);
        }
        gather(root);
        refreshing=true;
        try{
            for(let a=0;a<2;a++){
                for(let i=work.length-1;i>=0;i--){
                    const g=work[i].layout.group;
                    if(on(g))measure(g,a);
                }
                for(const n of work){
                    fit(n,a,n.layout);
                    if(on(n.layout.group))place(n.layout.group,a);
                }
            }
        }finally{refreshing=false}
        pending.delete(root);
    }
    function flush(){
        if(refreshing)return;
        for(const root of pending)rebuild(root);
        pending.clear();
        notifyRects();
    }
    function rect(n,name,args){
        const [a,b,c]=args,u=n.ui,r=n.rect;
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
            if(name==='ForceRebuildLayoutImmediate')rebuild(a?.$node);
            else mark(a?.$node);
            return;
        }
        if(type==='UI.LayoutUtility'){
            if(!a)return 0;
            const axis=name.endsWith('Size')?b:+name.endsWith('Height');
            return demand(a.$node,axis)[name.startsWith('GetMin')?0:name.startsWith('GetPreferred')?1:2];
        }
        if(name.startsWith('get_')){
            if(x.total&&/^(min|preferred|flexible)(Width|Height)$/.test(k)){
                const a=+k.endsWith('Height');
                return x.total[a]?.[k.startsWith('min')?0:k.startsWith('preferred')?1:2]??-1;
            }
            return typeof x[k]==='boolean'?+x[k]:copy(x[k]);
        }
        if(name.startsWith('set_')){
            x[k]=k==='constraintCount'?Math.max(1,a):k==='aspectRatio'?clamp(a,.001,1000):copy(a);
            if(k==='padding')x.padding.owner=x.$node;
            mark(x.$node);return;
        }
        rebuild(x.$node);
    }
    return {attach,mark,flush,reparent,call,anchors,rebuild};
}
