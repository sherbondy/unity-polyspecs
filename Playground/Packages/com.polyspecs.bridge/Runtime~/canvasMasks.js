// A Mask owns one stencil bit while its subtree is drawn, then clears
// that same bit. Siblings reuse it. SpriteMask bands grow from the low
// bits, canvas masks from the high bits. Never overwrite another scope.
function polyCanvasMasks(S){
    const sources=new Set(),canvases=new Set();
    let dirty=true,previous=-1,warned=false,order=0;
    function attach(n){
        if(n.ui.mask?.stencil)sources.add(n);
        if(n.ui.canvas)canvases.add(n);
        dirty=true;
    }
    function dispose(n){sources.delete(n);canvases.delete(n);dirty=true}
    function mark(){dirty=true}
    function visit(n,bits,bit,minimum,root){
        if(!S.active(n))return;
        const u=n.ui;
        if(n!==root&&u?.canvas&&u.overrideSorting)return;
        const mask=u?.mask;
        if(mask){
            mask.bit=0;
            if(mask.eligible&&bit>=minimum){
                mask.bit=bit;
                mask.parentBits=bits;
                mask.open=order++;
            }else if(mask.eligible&&!warned){
                warned=true;
                S.adapter.log?.('PS222 No free stencil bit. Using the rectangular mask bounds.');
            }
        }
        if(u&&u.ray!==undefined){
            u.stencil=u.maskable===false?0:bits;
            u.order=order;
            n.drawOrder=order;
            order+=2;
        }
        if(mask?.bit){bits|=bit;bit>>=1}
        for(const child of S.childNodes(n))visit(child,bits,bit,minimum,root);
        if(mask?.bit)mask.close=order++;
    }
    function prepare(){
        const count=S.spriteMasks?.prepare()||0;
        if(count!==previous){dirty=true;previous=count}
        for(const n of sources){
            const mask=n.ui.mask;
            const eligible=mask.component.$enabled&&(!mask.rectOnly||n.visible)&&S.adapter.canvasMasks!==false;
            if(eligible!==mask.eligible){mask.eligible=eligible;dirty=true}
        }
        if(!dirty)return;
        dirty=false;
        const roots=[];
        for(const n of canvases){
            if(!S.active(n))continue;
            let outer=false;
            if(!n.ui.overrideSorting)for(let p=S.map[n.parent];p;p=S.map[p.parent])if(p.ui?.canvas){outer=true;break}
            if(!outer)roots.push(n);
        }
        roots.sort((a,b)=>(a.ui.layerValue||0)-(b.ui.layerValue||0)||(a.ui.sorting||0)-(b.ui.sorting||0)||a.instance-b.instance);
        order=1001000;
        for(const root of roots)visit(root,0,128,1<<count,root);
    }
    return {attach,dispose,mark,prepare};
}
