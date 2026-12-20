// UI Toolkit sliders share the pointer projection, capture and editable
// fields used by the rest of a panel. A range belongs to its visual element.
// Thumb selection belongs to the pointer, never to the most recent hand.
function polyPanelRanges(M,S,{element,insert,remove,dirty,emit,fields,unit,setMixed,validate}){
    const {clamp,v,v2}=M;
    const view=e=>e.kind==='MinMaxSlider';
    const integer=e=>e.kind==='SliderInt';
    const slider=e=>e.kind==='Slider'||integer(e)||view(e);
    const F=Math.fround;
    const limit=F(3.4028234663852886e38);
    const snap=(e,n)=>integer(e)?M.scalar('Round',[n]):F(n);
    const fraction=(e,n)=>e.low===e.high?1:clamp((n-e.low)/(e.high-e.low));
    const width=e=>Math.abs(e.high-e.low);
    const page=(e,n)=>integer(e)?M.scalar('Round',[n]):n;
    const pair=(e,a)=>{
        // The order is observable when endpoints cross or both sit past
        // the same limit. Retain the requested x to clamp y before the
        // final pass over the pair.
        const b=Math.min(a.y,e.high);
        const x=clamp(clamp(a.x,e.low,b),e.low,e.high);
        const y=clamp(clamp(b,a.x,e.high),x,e.high);
        return v2(x,y);
    };
    function guard(lo,hi,low){
        if(lo>hi)throw S.exception(low?'lowLimit is greater than highLimit':'highLimit is smaller than lowLimit','System.ArgumentException');
    }
    function refreshText(e){
        const text=e.editor;
        if(!text||text.editing)return;
        const value=fields.displayNumber(integer(e)?'IntegerField':'FloatField',e.value,'g7');
        if(value!==text.value)fields.set(text,value,false);
    }
    function set(e,value,notify){
        const old=e.value;
        if(e.validators?.length){
            if(notify&&!view(e)){
                value=snap(e,clamp(value,Math.min(e.low,e.high),Math.max(e.low,e.high)));
                if(old===value&&!e.mixed)return;
            }
            value=validate(e,value);
        }
        if(view(e)){
            value=pair(e,value);
            if(old.x===value.x&&old.y===value.y&&!e.mixed)return;
        }else{
            value=snap(e,clamp(value,Math.min(e.low,e.high),Math.max(e.low,e.high)));
            if((old===value||Number.isNaN(old)&&Number.isNaN(value))&&!e.mixed)return;
        }
        if(e.mixed)setMixed(e,false);
        e.value=value;refreshText(e);dirty(e,'repaint');
        if(notify&&e.panel){
            emit(e,'Change',{previousValue:old,newValue:value},true);
            S.panelData?.changed(e,'value');
            if(view(e)){
                if(old.x!==value.x)S.panelData?.changed(e,'minValue');
                if(old.y!==value.y)S.panelData?.changed(e,'maxValue');
            }
        }
    }
    function editor(e,show){
        if(!!e.editor===!!show)return;
        if(show){
            if(!fields)throw Error('Slider input needs the panel text field module');
            const text=e.editor=element({type:'UIElements.TextField',position:1,name:'unity-text-field',
                classes:['unity-base-slider__text-field'],focusable:true});
            const bind=(name,fn)=>{text.handlers[name]=[{fn:{$nativeDelegate:fn},trickle:false}]};
            bind('Change',data=>{
                const value=data.newValue.trim().replace(',','.');
                const valid=integer(e)?/^[+-]?\d+$/.test(value):/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value);
                const n=Number(value);
                set(e,valid&&Number.isFinite(n)?n:0,true);
                data.stopped=true;
            });
            bind('FocusIn',()=>{text.editing=true});
            bind('FocusOut',()=>{text.editing=false;refreshText(e)});
            insert(e.fieldBody,text,e.fieldBody.children.length);
            refreshText(e);
        }else{
            const text=e.editor;e.editor=null;
            remove(text);
        }
        dirty(e);
    }
    function orient(e,vertical){
        e.raw={...e.raw,vertical};
        e.classes[vertical?'delete':'add']('unity-base-slider--horizontal');
        e.classes[vertical?'add':'delete']('unity-base-slider--vertical');
        dirty(e);
    }
    function setup(e){
        e.range=true;
        if(view(e)){
            const a=e.raw.value;
            e.low=e.raw.low??-limit;e.high=e.raw.high??limit;
            guard(e.low,e.high,false);
            e.value=pair(e,v2(a?.[0]??a?.x??0,a?.[1]??a?.y??10));
        }else{
            e.filled=!!e.raw.fill;
            e.inverted=!!e.raw.inverted;
            e.pageSize=page(e,e.raw.pageSize||0);
            orient(e,!!e.raw.vertical);
            editor(e,e.raw.showInputField);
        }
    }
    function construct(e,args){
        const i=typeof args[0]==='string'||args[0]===null?1:0;
        if(view(e)){
            e.low=args[i+2]??-limit;e.high=args[i+3]??limit;
            guard(e.low,e.high,false);
            set(e,v2(args[i]??0,args[i+1]??10),false);
        }else{
            e.low=args[i]??0;e.high=args[i+1]??10;
            orient(e,args[i+2]===1);
            e.pageSize=page(e,args[i+3]??0);
            set(e,0,false);
        }
    }
    function property(e,k,get,a){
        if(get){
            switch(k){
                case 'range':return integer(e)?Math.min(width(e),2147483647):F(width(e));
                case 'inverted':return +e.inverted;
                case 'fill':return +e.filled;
                case 'showInputField':return +!!e.editor;
                case 'minValue':return e.value.x;
                case 'maxValue':return e.value.y;
                case 'lowLimit':return e.low;
                case 'highLimit':return e.high;
            }
        }
        switch(k){
            case 'inverted':e.inverted=!!a;break;
            case 'fill':e.filled=!!a;break;
            case 'showInputField':editor(e,a);break;
            case 'direction':orient(e,a===1);break;
            case 'pageSize':e.pageSize=page(e,a);break;
            case 'minValue':return set(e,pair(e,v2(a,e.value.y)),true);
            case 'maxValue':return set(e,pair(e,v2(e.value.x,a)),true);
            case 'lowLimit':case 'highLimit':case 'lowValue':case 'highValue':{
                const low=k.startsWith('low');
                if(view(e))guard(low?a:e.low,low?e.high:a,low);
                e[low?'low':'high']=a;
                set(e,e.value,true);
                S.panelData?.changed(e,'range');
                break;
            }
        }
        S.panelData?.changed(e,k);dirty(e);
    }
    function child(e,n,name,tint){
        return S.makeNode({name,parent:n.id,layer:n.layer,kind:'UI.Image',rect:[-.5,-.5,1,1],
            ui:{ray:false,base:[-.5,-.5,1,1],toolkit:true},
            parts:[{mesh:unit.mesh,color:tint,transparent:true,overlay:true}]});
    }
    function draw(e,n){
        e.track=child(e,n,'Track',[.28,.37,.46,1]);
        e.knob=child(e,n,'Handle',[.3,.96,.76,1]);
        e.extent=view(e)?child(e,n,'Upper handle',[.3,.96,.76,1]):null;
        e.barFill=null;
    }
    function paint(e,n,w,h,alpha,order){
        const vertical=e.raw.vertical,start=e.captionPixels||0;
        const end=e.editor?Math.min((w-start)*.42,Math.max(44,Math.min(76,h*2.3))):0;
        if(e.editor)e.editor.slot=[w-start-end,0,end,h];
        const span=Math.max(0,w-start-end),center=(start-end)/2;
        const k=Math.max(0,Math.min(span,h)*.65);
        const length=vertical?h:span,thick=Math.max(k*.18,1);
        const position=t=>(e.inverted ? .5-t : t-.5)*length;
        function box(item,along,size,height,z,show){
            const x=vertical?center:center+along,y=vertical?along:0;
            const [bw,bh]=vertical?[height,size]:[size,height];
            item.p=v(x,y);
            item.rect=[-bw/2,-bh/2,bw,bh];item.order=order+z;
            item.parts[0].color.a=alpha;S.enable(item,!!show&&span>0&&h>0);
        }
        const a=fraction(e,view(e)?e.value.x:e.value);
        const b=view(e)?fraction(e,e.value.y):0;
        box(e.track,0,length,thick,1,true);
        if(n.control){
            n.control.track=e.track.id;
            n.control.direction=(vertical?2:0)+(e.inverted?1:0);
        }
        if((view(e)||e.filled)&&!e.barFill)e.barFill=child(e,n,'Fill',[.15,.73,.6,1]);
        if(e.barFill)box(e.barFill,position((a+b)/2),Math.abs(a-b)*length,thick,2,
            (view(e)||e.filled)&&!e.mixed&&a!==b);
        box(e.knob,position(a),k,k,3,!e.mixed);
        if(e.extent)box(e.extent,position(b),k,k,3,!e.mixed);
    }
    function drag(e,t,p,down,span){
        const r=span?Math.min(.12,e.knob.rect[2]/(span*2)):0;
        const delta=e.high-e.low;
        if(!delta||!span)return;
        const x=view(e)?e.value.x:e.value,y=view(e)?e.value.y:x;
        if(down||p.range?.e!==e){
            const nx=fraction(e,x),ny=fraction(e,y);
            const a=Math.abs(nx-t),b=Math.abs(ny-t);
            const part=a<=r&&a<=b?'low':b<=r?'high':t<nx?'lower':t>ny?'upper':'band';
            const start=p.range={e,x,y,part,t};
            if(view(e)){
                if(part==='lower'||part==='upper'){
                    start.part=part==='lower'?'low':'high';
                    const z=F(e.low+t*delta);
                    set(e,v2(part==='lower'?z:x,part==='upper'?z:y),true);
                    start.x=e.value.x;start.y=e.value.y;
                }
                return;
            }
            if(a<=r){start.offset=nx-t;return}
            if(e.pageSize){
                const size=integer(e)?e.pageSize:e.pageSize*width(e)/span;
                set(e,x+Math.sign((t-nx)*delta)*size,true);
                start.stepped=true;return;
            }
        }
        const d=p.range;
        if(!view(e)){
            if(!d.stepped)set(e,e.low+(t+(d.offset||0))*delta,true);
            return;
        }
        const amount=(t-d.t)*delta;
        if(d.part==='band'){
            const step=clamp(amount,e.low-d.x,e.high-d.y);
            set(e,v2(F(d.x+step),F(d.y+step)),true);
        }else if(d.part==='low')set(e,v2(F(Math.min(d.x+amount,y)),y),true);
        else set(e,v2(x,F(Math.max(d.y+amount,x))),true);
    }
    return {slider,setup,construct,property,draw,paint,set,drag};
}
