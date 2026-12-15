// One portable pass per OnGUI callback. Keep a per-behaviour control pool
// so ray/poke capture, text focus and fade survive the immediate API.
function polyIMGUI(M,S){
    const {v,v2,q,ar,color,copy,add,rotate,clamp}=M;
    const rows=new Map(),white=[1,1,1,1],quad=S.doc.imgui;
    const tints=[white,[.68,1.35,1.23,1],[.44,1.16,.94,1],[.7,.7,.7,.45],white];
    const states=['normal','hover','active','focused','onNormal','onHover','onActive','onFocused'];
    const skin={$type:'GUISkin'},styles=Object.create(null);
    const rect=(x=0,y=0,width=0,height=0)=>({x,y,width,height});
    const state=()=>({$type:'GUIStyleState',textColor:color(),background:null});
    function style(name,from){
        const obj={$type:'GUIStyle',name,alignment:name==='label'?3:4,fontSize:0,fontStyle:0,
            fixedWidth:0,fixedHeight:0,contentOffset:v2(),wordWrap:false,richText:true,
            clipping:0,imagePosition:0,stretchWidth:0,stretchHeight:0,...from};
        for(const k of states)obj[k]=from?{...from[k],textColor:copy(from[k].textColor)}:state();
        return obj;
    }
    function find(name){return styles[name]||(styles[name]=style(name))}
    let gui,event,stack,last,root,current,ordinal,width,height,focus='',prev=v2();
    const text=c=>typeof c==='string'?c:(c?.text||'');
    const image=c=>c?.image||c?.id&&c||null;
    const size=(style,c)=>{
        const h=style.fontSize||16;
        return v2(style.fixedWidth||Math.ceil(text(c).length*h*.55)+16,style.fixedHeight||Math.ceil(h*1.6));
    };
    const tint=(a,b)=>color(a.r*b.r,a.g*b.g,a.b*b.b,a.a*b.a);
    function controlSignal(c,key,args){
        const item=c.immediate;
        if(key==='onClick')item.click=true;
        if(key==='onValueChanged')item.pending=args[0];
    }
    function panel(){
        const doc=S.doc,cam=S.map[doc.camera],pose=cam?S.world(cam):null;
        const origin=pose?.p||v(...(doc.origin||[])),orientation=pose?.q||q(...(doc.rotation||[]));
        const distance=doc.display?(cam?.projection?.near||.3)+.17:Math.max(.01,60/(doc.scale||100));
        const unit=doc.display?(cam?.projection?.size||doc.ortho)*2/height:
            Math.min(distance*.5/width,distance*.62/height);
        if(!root||root.dead)root=S.makeNode({generated:true,name:'Immediate controls',ui:{canvas:true},
            spatialCanvas:true,panelProxy:true});
        root.p=add(origin,rotate(orientation,v(0,0,distance)));
        root.s=v(unit,unit,unit);root.q=copy(orientation);
    }
    function measure(name,content,style,options){
        const parent=stack[stack.length-1],hint=size(style,content);
        let w=style.fixedWidth||(parent.horizontal?Math.max(55,hint.x):parent.r.width);
        let h=style.fixedHeight||(name==='VerticalSlider'?120:Math.max(26,hint.y));
        if(name==='HorizontalSlider')w=Math.max(130,w);
        if(name==='VerticalSlider')w=28;
        for(const option of options||[]){
            switch(option?.name){
                case 'Width':w=option.value;break;
                case 'Height':h=option.value;break;
                case 'MinWidth':w=Math.max(w,option.value);break;
                case 'MaxWidth':w=Math.min(w,option.value);break;
                case 'MinHeight':h=Math.max(h,option.value);break;
                case 'MaxHeight':h=Math.min(h,option.value);break;
                case 'ExpandWidth':if(!option.value)w=hint.x;break;
                case 'ExpandHeight':if(option.value)h=parent.r.height-parent.y;break;
            }
        }
        const result=rect(parent.x,parent.y,w,h);
        advance(parent,w,h);
        return result;
    }
    function advance(parent,w,h){
        if(parent.horizontal){parent.x+=w+4;parent.cross=Math.max(parent.cross,h)}
        else{parent.y+=h+4;parent.cross=Math.max(parent.cross,w)}
    }
    function begin(r,horizontal=false,group=false){
        stack.push({r,horizontal,group,cross:0,x:0,y:0});
    }
    function automatic(name,args,options){
        const parent=stack[stack.length-1];
        switch(name){
            case 'Space':case 'FlexibleSpace':{
                const n=name==='Space'?args[0]:4;
                if(parent.horizontal)parent.x+=n;else parent.y+=n;
                return true;
            }
            case 'BeginHorizontal':case 'BeginVertical':{
                const horizontal=name==='BeginHorizontal';
                const r=rect(parent.r.x+parent.x,parent.r.y+parent.y,parent.r.width-parent.x,parent.r.height-parent.y);
                for(const item of options||[]){
                    if(item?.name==='Width')r.width=item.value;
                    if(item?.name==='Height')r.height=item.value;
                }
                begin(r,horizontal);return true;
            }
            case 'BeginGroup':case 'BeginArea':{
                const r=args[0];begin(rect(r.x+parent.r.x,r.y+parent.r.y,r.width,r.height),false,true);return true;
            }
            case 'EndHorizontal':case 'EndVertical':case 'EndGroup':case 'EndArea':{
                if(stack.length<2)throw S.exception('Unmatched '+name);
                const prev=stack.pop();
                if(!prev.group)advance(stack[stack.length-1],prev.horizontal?prev.x-4:prev.cross,prev.horizontal?prev.cross:prev.y-4);
                return true;
            }
        }
        return false;
    }
    function graphic(parent,name,control,style,label,order){
        const n=S.makeNode({generated:true,parent:parent.id,name,kind:'UI.Image',rect:[-.5,-.5,1,1],order,
            parts:[{...quad,color:white,transparent:true,overlay:true}],
            label:label?{text:'',color:white,size:style.fontSize||16}:null,
            ui:{ray:!!control,control,toolkit:true,alignment:style.alignment,base:[-.5,-.5,1,1]}});
        if(control){
            control.target=n.id;
            if(control.edit)control.edit.label=n.id;
        }
        S.ui.hydrate(n);return n;
    }
    function place(n,x,y,w,h,order){
        n.p=v(x,y,0);
        n.order=order;n.ui.order=order;
        n.rect=[-w*.5,-h*.5,w,h];
        n.ui.size=v2(w,h);n.visible=w>0&&h>0;
    }
    function dispose(item){
        if(!item.node.dead)S.dispose(item.node);
    }
    function render(name,r,style,content,value,low,high,active=false,coords=null){
        const slider=name==='HorizontalSlider'||name==='VerticalSlider',vertical=name==='VerticalSlider';
        const toggle=name==='Toggle',press=name==='Button'||name==='RepeatButton';
        const edit=name==='TextField'||name==='TextArea';
        const plain=name==='Label'||name.startsWith('DrawTexture');
        const label=!slider&&!name.startsWith('DrawTexture');
        const id=current.index++,key=gui.next||String(id);gui.next='';
        if(id>=2048)throw S.exception('Too many immediate controls per behaviour');
        const order=12000000-Math.round(clamp(gui.depth,-500,500))*4096+(ordinal++)*3;
        let item=current.pool[id];
        if(!item||item.node.dead||item.key!==key||item.name!==name){
            if(item)dispose(item);
            const config=!(press||slider||toggle||edit)?null:{type:slider?'UI.Slider':toggle?'UI.Toggle':edit?'UI.InputField':'UI.Button',
                colors:tints,fade:.085,value,min:0,max:1,direction:0};
            if(edit)config.edit={text:value||'',limit:low||0,validation:'None',selectAll:true};
            const node=graphic(root,name,config,style,label,order);
            item=current.pool[id]={name,key,node};
            if(node.control)node.control.immediate=item;
            if(slider)item.thumb=graphic(node,'Thumb',null,style,false,order+1);
        }
        const n=item.node,c=n.control;
        const w=Math.max(0,r.width),h=Math.max(0,r.height);
        place(n,r.x+w*.5-width*.5,height*.5-r.y-h*.5,w,h,order);
        let result=value;
        if(c){
            c.interactable=!!gui.enabled;
            if(press){
                result=+(!!item.click||name==='RepeatButton'&&S.ui.slots.some(p=>p.capture===c&&p.hover===c));
                item.click=false;
            }else if(item.pending!==undefined){
                result=item.pending;item.pending=undefined;
            }
            if(!press&&result!==value)gui.changed=1;
            if(toggle){active=!!result;c.value=+active}
            if(edit){
                c.edit.limit=low||0;
                if(c.value!==result)S.ui.call(c.$type,'SetTextWithoutNotify',c,[result??'']);
                if(gui.focus===key)S.ui.call(c.$type,'ActivateInputField',c,[]);
                if(S.ui.call(c.$type,'get_isFocused',c,[]))focus=key;
            }
            const hover=S.ui.slots.some(p=>p.hover===c);
            if(hover&&content?.tooltip)gui.tooltip=content.tooltip;
            if(slider){
                c.min=Math.min(low,high);c.max=Math.max(low,high);
                c.direction=vertical?(low>high?2:3):(low>high?1:0);
                c.value=result=clamp(result,c.min,c.max);
                const t=low===high?0:(result-low)/(high-low);
                const size=Math.max(8,Math.min(24,vertical?w:h));
                const x=vertical?0:(t-.5)*Math.max(0,w-size);
                const y=vertical?(.5-t)*Math.max(0,h-size):0;
                place(item.thumb,x,y,vertical?w:size,vertical?size:h,order+1);
                item.thumb.parts[0].color=tint(gui.color,color(.97,.98,.46,1));
            }
        }
        const part=n.parts[0],source=image(content)||style.normal.background;
        part.texture=source?.id||null;
        if(coords){
            const old=part.uv;
            if(!old||old[0]!==coords.width||old[1]!==coords.height||old[2]!==coords.x||old[3]!==coords.y)
                part.uv=[coords.width,coords.height,coords.x,coords.y];
        }else part.uv=null;
        const base=source?color():plain?color(0,0,0,0):active?color(.08,.53,.43,1):
            slider?color(.17,.31,.38,.93):name==='Box'?color(.05,.09,.14,.8):color(.13,.22,.31,.96);
        part.color=tint(tint(gui.color,gui.backgroundColor),base);
        if(n.label){
            const length=Math.max(1,(edit?String(result??''):text(content)).length);
            n.label.size=style.fontSize||Math.max(8,Math.min(34,h*.55,(w-12)/(.55*length)));
            n.label.color=tint(tint(gui.color,gui.contentColor),style.normal.textColor);
            if(!edit)n.label.text=(toggle&&style.name!=='button'?(active?'✓  ':'○  '):'')+text(content);
        }
        return result;
    }
    function draw(type,name,args){
        const auto=type==='GUILayout',end=args[args.length-1];
        const options=auto&&Array.isArray(end)?end:[];
        if(automatic(name,args,options))return;
        const data=auto?args:args.slice(1),[a,b,c]=data;
        const style=args.find(x=>x?.$type==='GUIStyle')||find(name==='Toggle'?'toggle':name==='Label'?'label':name==='Box'?'box':'button');
        let r=auto?measure(name,name==='Toggle'?b:a,style,options):args[0];
        last=copy(r);
        const group=stack[stack.length-1].r;
        r=rect(r.x+group.x,r.y+group.y,r.width,r.height);
        switch(name){
            case 'Label':case 'Box':return render(name,r,style,a);
            case 'Button':case 'RepeatButton':return render(name,r,style,a,0);
            case 'Toggle':return render(name,r,style,b,+!!a);
            case 'HorizontalSlider':case 'VerticalSlider':return render(name,r,style,null,a,b,c);
            case 'TextArea':case 'TextField':return render(name,r,style,null,a,typeof b==='number'?b:0);
            case 'DrawTextureWithTexCoords':return render(name,r,style,a,null,null,null,false,b);
            case 'DrawTexture':return render(name,r,style,a);
            case 'Toolbar':case 'SelectionGrid':{
                const columns=Math.max(1,name==='Toolbar'?b.length:c);
                const w=r.width/columns,h=r.height/Math.max(1,Math.ceil(b.length/columns));
                let selected=a;
                for(let i=0;i<b.length;i++){
                    const cell=rect(r.x+w*(i%columns),r.y+h*Math.floor(i/columns),w-1,h-1);
                    if(render('Button',cell,style,b[i],0,0,0,i===a))selected=i;
                }
                if(a!==selected)gui.changed=1;
                return selected;
            }
        }
        throw Error(type+'.'+name);
    }
    // The event queue belongs to one player loop. A text keyboard edits
    // its full buffer via TouchScreenKeyboard. Only hardware/button events
    // are queued here so a software edit cannot be inserted a second time.
    const pending=[],events=[],modifier={shift:1,control:2,alt:4,command:8,numeric:16,capsLock:32,functionKey:64};
    let activeEvent=null,clipboard='';
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    function createEvent(source){
        const e={$type:'Event',type:1003,rawType:1003,mousePosition:v2(),delta:v2(),button:0,
            displayIndex:0,modifiers:0,clickCount:0,character:0,keyCode:0,commandName:'',
            pressure:1,pointerType:0,penStatus:0,tilt:v2(),twist:0};
        if(typeof source==='number')e.displayIndex=source;
        else if(source){
            Object.assign(e,source);
            e.mousePosition=copy(source.mousePosition||v2());
            e.delta=copy(source.delta||v2());e.tilt=copy(source.tilt||v2());
            e.rawType=source.rawType??e.type;
        }
        return e;
    }
    function keyEvent(value){
        const e=createEvent();
        e.type=e.rawType=4;
        let name=String(value??'').toLowerCase();
        for(;name.length;name=name.slice(1)){
            const bit={'#':1,'^':2,'&':4,'%':8}[name[0]];
            if(!bit)break;
            e.modifiers|=bit;
        }
        if(name.length===1){
            e.keyCode=name.charCodeAt(0);
            if(!e.modifiers)e.character=e.keyCode;
        }else{
            const set=S.doc.eventKeys||{};
            if(own(set,name)){
                const [key,unit,bits]=set[name];
                e.keyCode=key;e.character=unit;e.modifiers|=bits;
            }
        }
        return e;
    }
    function post(e){
        if(pending.length>=8192)throw S.exception('Too many input events in a single frame','System.InvalidOperationException');
        pending.push(createEvent(e));
    }
    function beginFrame(){
        activeEvent=null;
        events.length=0;
        if(!S.doc.eventKeys&&!pending.length)return;
        for(const e of pending)events.push(e);
        pending.length=0;
        S.panel?.keyEvents?.((name,down,flags)=>{
            const e=keyEvent(name);
            e.modifiers|=flags;
            if(!down){e.type=e.rawType=5;e.character=0}
            else if(flags&14)e.character=0;
            else if((flags&1)&&e.character>=97&&e.character<=122)e.character-=32;
            events.push(e);
        });
        const input=S.input,mouse=S.screen.mouse,w=S.screen.width;
        const point=v2(input.point.x*w,(1-input.point.y)*Math.round(w/(S.doc.aspect||1.5)));
        if(input.down||input.up||input.held||mouse?.scroll?.x||mouse?.scroll?.y){
            const type=input.down?0:input.up?1:input.held?3:6;
            events.push(createEvent({type,mousePosition:point,delta:type===6?copy(mouse.scroll):v2(point.x-prev.x,point.y-prev.y),
                clickCount:input.down?1:0,pressure:input.held?1:0}));
        }
    }
    function unityEvent(name,x,a,k){
        if(name==='.ctor')return createEvent(a);
        if(name==='get_current')return activeEvent??(current?event:null);
        if(name==='set_current'){activeEvent=a;return}
        if(name==='KeyboardEvent')return keyEvent(a);
        if(name==='GetEventCount')return events.length;
        if(name==='PopEvent'){
            if(!a)throw S.exception('A destination event is required','System.ArgumentNullException');
            if(!events.length)return 0;
            Object.assign(a,events.shift());
            return 1;
        }
        if(!x)throw S.exception('Null event','System.NullReferenceException');
        const key=x.type===4||x.type===5,mouse=x.type>=0&&x.type<=3||x.type===20||x.type===21;
        if(name==='Use'){x.rawType=x.type=12;return}
        if(name==='get_isMouse')return +mouse;
        if(name==='get_isKey')return +key;
        if(name==='get_isScrollWheel')return +(x.type===6);
        if(name==='GetTypeForControl')return x.type;
        if(name==='GetHashCode'){
            const code=key?x.keyCode:mouse?M.floatHash(x.mousePosition.x)^(M.floatHash(x.mousePosition.y)<<2):1;
            return Math.imul(code,37)|(key||mouse?x.modifiers:0);
        }
        if(name==='Equals'){
            if(x===a)return 1;
            if(!a||a.$type!=='Event'||x.type!==a.type||(x.modifiers&~32)!==(a.modifiers&~32))return 0;
            if(key)return +(x.keyCode===a.keyCode);
            return +(mouse&&x.mousePosition.x===a.mousePosition.x&&x.mousePosition.y===a.mousePosition.y);
        }
        if(own(modifier,k)){
            if(name.startsWith('get_'))return +!!(x.modifiers&modifier[k]);
            x.modifiers=a?x.modifiers|modifier[k]:x.modifiers&~modifier[k];return;
        }
        if(name==='set_type'){x.rawType=x.type=a;return}
        if(name.startsWith('get_'))return copy(x[k]??0);
        if(name.startsWith('set_')){x[k]=copy(a);return}
        throw Error('Unsupported Event.'+name);
    }
    function call(type,name,x,args){
        const [a,b]=args,k=name.slice(4);
        if(type==='GUIStyle'&&name==='.ctor')return style(a?.name||'',a);
        if(type==='GUIStyleState'&&name==='.ctor')return state();
        if(type==='GUIContent'){
            if(name==='.ctor'){
                if(a?.$type===type)return {...a};
                const strings=args.filter(s=>typeof s==='string');
                return {$type:type,text:typeof a==='string'?a:'',tooltip:strings[typeof a==='string'?1:0]||'',
                    image:args.find(i=>i?.id!=null)||null};
            }
            if(name==='ToString')return x.text;
        }
        if(type==='GUIStyle'){
            if(name==='op_Implicit')return find(a);
            if(name==='get_none')return find('none');
            if(name==='get_lineHeight')return x.fontSize||16;
            if(name==='CalcSize')return size(x,a);
            if(name==='CalcHeight'){
                const m=size(x,a);
                return x.wordWrap?m.y*Math.max(1,Math.ceil(m.x/Math.max(1,b))):m.y;
            }
        }
        if(type==='GUISkin'){
            if(name==='FindStyle'||name==='GetStyle')return x[a]||find(a);
            if(name.startsWith('get_'))return x[k]||find(k);
        }
        if(type==='Event')return unityEvent(name,x,a,k);
        if(type==='GUIUtility'&&k==='systemCopyBuffer'){
            if(name.startsWith('get_'))return clipboard;
            clipboard=String(a??'');return;
        }
        if(type==='GUILayoutUtility')return copy(last||rect());
        if(type==='GUILayout'&&['Width','MinWidth','MaxWidth','Height','MinHeight','MaxHeight','ExpandWidth','ExpandHeight'].includes(name))
            return {$type:'GUILayoutOption',name,value:a};
        if(type==='GUI'||type==='GUILayout'){
            if(name==='get_skin')return skin;
            if(!current)throw S.exception('Call '+type+'.'+name+' inside OnGUI');
            if(name==='SetNextControlName'){gui.next=a;return}
            if(name==='GetNameOfFocusedControl')return focus;
            if(name==='FocusControl'){gui.focus=a;return}
            if(!name.includes('_'))return draw(type,name,args);
            x=gui;
        }
        if(name.startsWith('get_'))return copy(x[k]??0);
        if(name.startsWith('set_')){x[k]=copy(a);return}
        throw Error('Immediate UI '+type+'.'+name);
    }
    function frame(scripts,invoke){
        const id=S.time.frameCount,input=S.input;
        width=S.screen.width;height=Math.round(width/(S.doc.aspect||1.5));
        const point=v2(input.point.x*width,(1-input.point.y)*height);
        const type=input.down?0:input.up?1:input.held?3:7;
        event=createEvent({type,mousePosition:point,delta:v2(point.x-prev.x,point.y-prev.y),clickCount:input.down?1:0});
        prev=point;ordinal=0;focus='';
        let started=false;
        for(const s of scripts)if(s.$enabled&&S.active(s.$node)){
            if(!started){panel();started=true}
            current=rows.get(s);
            if(!current){current={pool:[]};rows.set(s,current)}
            current.stamp=id;current.index=0;stack=[];last=null;
            gui={enabled:1,changed:0,depth:0,tooltip:'',color:color(),backgroundColor:color(),contentColor:color()};
            begin(rect(0,0,width,height));
            invoke(s,'OnGUI');
            while(current.pool.length>current.index)dispose(current.pool.pop());
            current=null;
        }
        for(const [script,row] of rows)if(row.stamp!==id){
            for(const item of row.pool)dispose(item);
            rows.delete(script);
        }
        if(!started&&root){if(!root.dead)S.dispose(root);root=null}
    }
    return {frame,beginFrame,post,signal:controlSignal,call};
}
