// SpriteMask coverage is the union of the masks affecting each sprite.
// One stencil bit represents all writers with the same sorting scope and
// range. The bit assignment is independent of mask count and draw order.
function polySpriteMasks(M,S){
    const writers=new Set(),readers=new Set();
    const layer=id=>S.sorting?.lookup('GetLayerValueFromID',null,id)||0;
    function attach(n,raw){
        if(raw.stencil){
            n.stencil=Object.assign(n.components.SpriteMask,raw.stencil);
            n.drawOrder=-2000000;
            writers.add(n);
        }else if(raw.maskInteraction){
            n.maskInteraction=raw.maskInteraction;
            readers.add(n);
        }
    }
    function dispose(n){writers.delete(n);readers.delete(n)}
    function call(n,name,x,value){
        if(name==='get_maskInteraction')return n.maskInteraction||0;
        if(name==='set_maskInteraction'){
            n.maskInteraction=value;
            if(value)readers.add(n);
            else{n.stencilRead=0;readers.delete(n)}
            return;
        }
        if(name==='get_sprite')return n.sprite;
        if(name==='set_sprite'){S.visual.sprite(n,value?.index??-1);return}
        const k=name.slice(4);
        if(name.startsWith('get_'))return k==='isCustomRangeActive'?+x[k]:x[k];
        if(k==='alphaCutoff')n.parts[0].color.a=x[k]=M.clamp(value);
        else x[k]=value;
    }
    function scope(n){
        for(let cur=n;cur;cur=S.map[cur.parent])if(cur.group?.$enabled)return cur.group;
        return null;
    }
    function covers(n,band){
        // A group is a single item in the parent's sorting range. A mask
        // inside a group only affects the contents of that group.
        let item=n;
        for(let cur=n;cur;cur=S.map[cur.parent]){
            const g=cur.group;
            if(!g?.$enabled)continue;
            if(g===band.group)return inRange(item,band);
            item=g;
            if(g.root)break;
        }
        return !band.group&&inRange(item,band);
    }
    function inRange(item,band){
        if(!band.custom)return true;
        const value=item.sortLayer*65536+item.order;
        return value>band.back&&value<=band.front;
    }
    let warned=false;
    function prepare(){
        const bands=[];
        for(const n of writers){
            n.stencilWrite=0;
            if(!n.visible||n.forceRenderingOff||!n.sprite||!S.active(n))continue;
            const c=n.stencil,group=scope(n),custom=!!c.isCustomRangeActive;
            const front=custom?layer(c.frontSortingLayerID)*65536+c.frontSortingOrder:0;
            const back=custom?layer(c.backSortingLayerID)*65536+c.backSortingOrder:0;
            let band=bands.find(b=>b.group===group&&b.custom===custom&&b.front===front&&b.back===back);
            if(!band){
                if(bands.length===8){
                    if(!warned&&S.adapter.log)S.adapter.log('PS169 More than eight distinct active SpriteMask ranges');
                    warned=true;continue;
                }
                band={group,custom,front,back,bit:1<<bands.length};
                bands.push(band);
            }
            n.stencilWrite=band.bit;
        }
        for(const n of readers){
            if(!n.visible||n.forceRenderingOff||!S.active(n))continue;
            let bits=0;
            for(const band of bands)if(covers(n,band))bits|=band.bit;
            n.stencilRead=bits;
        }
        return bands.length;
    }
    function clone(n,raw){
        if(n.stencil){
            raw.stencil={};
            for(const k of Object.keys(n.raw.stencil))raw.stencil[k]=n.stencil[k];
        }
        if(n.maskInteraction!==undefined)raw.maskInteraction=n.maskInteraction;
    }
    return {attach,dispose,call,prepare,clone};
}
