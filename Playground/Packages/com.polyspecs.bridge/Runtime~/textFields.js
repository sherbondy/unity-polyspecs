// UI Toolkit editable fields share the game's uGUI keyboard. A field owns
// the committed value and a separate string while the user is editing.
function polyTextFields(M,S,input,dirty,enabled,unit,validate,element,insert,remove,insets){
    const {copy,clamp,color,v,ar}=M;
    const api='UIElements.',keyboard=S.ui.text;
    const formats={IntegerField:'#######0',UnsignedIntegerField:'#######0',LongField:'#######0',
        UnsignedLongField:'#######0',FloatField:'g7',DoubleField:'R'};
    const numeric=kind=>Object.prototype.hasOwnProperty.call(formats,kind);
    const handles=kind=>kind==='TextField'||numeric(kind);
    const wide=kind=>kind==='LongField'||kind==='UnsignedLongField';
    const unsigned=kind=>kind==='UnsignedIntegerField'||kind==='UnsignedLongField';
    const fractional=kind=>kind==='FloatField'||kind==='DoubleField';
    const selected=e=>e.panel?.focus?.focusedElement===e;
    const boundary=keyboard.boundary;
    const safe=(e,i)=>boundary(e.text,i);
    const limit=(e,text)=>e.entry.maxLength<0?text:text.slice(0,boundary(text,e.entry.maxLength));
    const mask=d=>String.fromCharCode(d.maskChar||42);
    function displayNumber(kind,value,format){
        if(wide(kind))return S.i64.string(value,unsigned(kind));
        if(!Number.isFinite(value))return String(value);
        if(!fractional(kind))return String(unsigned(kind)?value>>>0:value|0);
        const defaultFmt=formats[kind],fmt=format||defaultFmt;
        if(/^[fF]\d{0,2}$/.test(fmt))return value.toFixed(Math.min(15,fmt.length===1?2:Number(fmt.slice(1))));
        if(!value)return '0';
        const digits=/^[gG]\d{1,2}$/.test(fmt)?clamp(Number(fmt.slice(1)),1,17):
            kind==='FloatField'?7:Number(value.toPrecision(15))===value?15:17;
        const [base,power]=value.toExponential(digits-1).split('e'),p=Number(power);
        if(p>=-4&&p<digits)return String(Number(value.toPrecision(digits)));
        return Number(base)+(fmt[0]==='g'?'e':'E')+(p<0?'-':'+')+String(Math.abs(p)).padStart(2,'0');
    }
    function integer64(raw,u){
        const neg=raw[0]==='-';
        if(neg&&u)return 0;
        const digits=raw.replace(/^[+-]?0*/,'')||'0';
        const max=u?'18446744073709551615':neg?'9223372036854775808':'9223372036854775807';
        const text=digits.length>max.length||digits.length===max.length&&digits>max?max:digits;
        let value=0;
        for(let i=0;i<text.length;i++)value=S.i64.op('add',S.i64.op('mul',value,10),text.charCodeAt(i)-48);
        return neg?S.i64.neg(value):value;
    }
    function parse(e,text,final=false){
        if(!e.entry.number)return text;
        text=text.trim();
        if(!text)return final?0:e.value;
        if(fractional(e.kind)){
            if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text))return e.value;
            const n=e.kind==='FloatField'?Math.fround(Number(text)):Number(text);
            return Number.isFinite(n)?n:e.value;
        }
        if(!/^[+-]?\d+$/.test(text))return e.value;
        if(wide(e.kind))return integer64(text,unsigned(e.kind));
        return unsigned(e.kind)?clamp(Number(text),0,4294967295):clamp(Number(text),-2147483648,2147483647);
    }
    const asText=(e,value)=>e.entry.number?displayNumber(e.kind,value,e.entry.formatString):String(value??'');
    const same=(e,a,b)=>wide(e.kind)?S.i64.compare(a,b)===0:a===b||Number.isNaN(a)&&Number.isNaN(b);
    function setup(e,raw){
        const number=numeric(e.kind);
        e.label=raw.label||'';
        e.entry={number,selectAllOnFocus:true,selectAllOnMouseUp:true,maskChar:42,isSelectable:true,
            doubleClickSelectsWord:true,tripleClickSelectsLine:true,hideSoftKeyboard:false,emojiFallbackSupport:true,
            maxLength:number?1000:-1,formatString:formats[e.kind],isReadOnly:false,isPasswordField:false,multiline:false,verticalScrollerVisibility:2,
            keyboardType:0,autoCorrection:false,hideMobileInput:false,hidePlaceholderOnFocus:false,isDelayed:false,
            cursorIndex:0,selectIndex:0,cursorColor:color(1,1,1,1),selectionColor:color(.4,.7,1,.36),
            placeholder:'',...raw.entry};
        if(!number)e.value=raw.value===undefined?'':raw.value;
        else if(wide(e.kind)&&typeof e.value==='string')e.value=integer64(e.value,unsigned(e.kind));
        e.text=limit(e,raw.text??asText(e,e.value));
        e.focusable=raw.focusable??true;
    }
    function construct(e,args){
        const label=typeof args[0]==='string'||args[0]===null,i=label?1:0;
        if(label)e.label=args[0]||'';
        const d=e.entry;
        if(args.length>i)d.maxLength=args[i];
        if(!d.number&&args.length>i+1){
            d.multiline=!!args[i+1];d.isPasswordField=!!args[i+2];d.maskChar=args[i+3]??42;
        }
        e.text=limit(e,asText(e,e.value));
    }
    function layout(d){
        if(d.isPasswordField)return d.number?'Pin':'Password';
        if(d.number||[2,4,11].includes(d.keyboardType))return 'Num';
        return ({3:'Url',5:'Phone',7:'Email'})[d.keyboardType]||'Text';
    }
    function options(e){
        const d=e.entry;
        return {panel:true,label:e.node.id,placeholder:0,text:e.text,mask:d.isPasswordField?mask(d):'',
            layout:layout(d),keyboardType:d.keyboardType,shouldHideMobileInput:d.hideMobileInput,hideKeyboard:d.hideSoftKeyboard,
            line:d.multiline&&!d.number&&!d.isPasswordField?'MultiLineNewline':'SingleLine',
            selectAll:d.selectAllOnFocus,readOnly:d.isReadOnly};
    }
    function synchronize(e,push){
        dirty(e);
        const c=e.node?.control,d=e.entry;
        if(!c?.edit)return;
        c.value=e.text;c.anchor=safe(e,d.selectIndex);c.focus=safe(e,d.cursorIndex);
        if(push&&keyboard.focused(c))keyboard.push(c);
    }
    function range(e,cursor,anchor,push=true,logical=false){
        const d=e.entry;
        // Unity's Advanced ITextSelection preserves explicit UTF-16 offsets,
        // even inside a grapheme. Keep OS selections and edits on safe edges.
        d.cursorIndex=logical?cursor:safe(e,cursor);
        d.selectIndex=d.isSelectable?(logical?anchor:safe(e,anchor)):d.cursorIndex;
        synchronize(e,push);
    }
    function notify(e,previousValue,newValue){
        if(!e.panel||same(e,previousValue,newValue))return;
        if(S.panelData)S.panelData.changed(e,'value');
        input.emit(e,'Change',{previousValue,newValue},true);
    }
    function inputEvent(e,previousData,newData){
        if(e.panel&&previousData!==newData)input.emit(e,'Input',{previousData,newData},true);
    }
    function set(e,value,send=true){
        const previous=e.value,oldText=e.text,d=e.entry;
        if(send&&same(e,previous,value)&&!e.mixed)return;
        if(e.validators)value=validate(e,value);
        if(e.mixed){e.mixed=false;e.classes.delete('unity-base-field__label--mixed-value')}
        e.value=value;
        const text=asText(e,value);
        // SetValueWithoutNotify keeps the raw value. A single-line field
        // strips line feeds only from its display buffer.
        e.text=limit(e,!send&&!d.multiline&&!d.number?text.replace(/\n/g,''):text);
        synchronize(e,true);
        if(!send)return;
        if(d.number)inputEvent(e,oldText,e.text);
        notify(e,previous,value);
        if(!d.number&&e.text!==text)inputEvent(e,e.text,text);
    }
    // InputEvent observes the edited string immediately. ChangeEvent follows
    // the committed value, which can remain unchanged during delayed input.
    function typed(c,message){
        const e=c.element,d=e.entry;
        if(!enabled(e)||d.isReadOnly||!selected(e))return;
        if(message.kind==='range'){
            range(e,message.end,message.start,false);
            return;
        }
        const old=e.text,was=e.value;
        if(e.mixed){e.mixed=false;e.classes.delete('unity-base-field__label--mixed-value')}
        let next=message.value.replace(/\0/g,'');
        if(!d.multiline||d.number||d.isPasswordField)next=next.replace(/[\r\n]/g,'');
        e.text=limit(e,next);
        const value=d.isDelayed?was:validate(e,parse(e,e.text));
        e.value=value;
        range(e,message.end??e.text.length,message.start??e.text.length,e.text!==message.value);
        inputEvent(e,old,next);
        if(same(e,value,e.value))notify(e,was,value);
    }
    function commit(e){
        const old=e.value,value=validate(e,parse(e,e.text,true));
        e.value=value;
        if(e.entry.number)e.text=limit(e,asText(e,value));
        synchronize(e,false);
        notify(e,old,value);
    }
    function enter(e){
        const d=e.entry;
        if(!d)return;
        if(d.selectAllOnFocus)range(e,0,e.text.length,false);
        d.waiting=true;
        connect(e);
        dirty(e);
    }
    function connect(e){
        const d=e?.entry,c=e?.node?.control;
        if(!d?.waiting||!c?.edit||!selected(e)||!enabled(e)||!S.active(e.node))return;
        d.waiting=false;
        if(d.isReadOnly)return;
        keyboard.open(c);
        if(keyboard.focused(c))synchronize(e,!d.selectAllOnFocus);
    }
    function leave(e){
        const d=e?.entry;
        if(!d||d.leaving)return;
        d.leaving=true;d.waiting=false;
        try{
            if(e.node?.control)keyboard.dispose(e.node.control);
            if(!d.number&&d.isDelayed)commit(e);
            range(e,d.cursorIndex,d.cursorIndex,false);
        }finally{d.leaving=false}
    }
    function finish(e){
        if(e?.entry?.number)commit(e);
    }
    function ended(e){
        if(selected(e)&&!e.entry.leaving)input.focus(e,false);
    }
    function call(e,name,args){
        const d=e.entry,[a,b]=args;
        switch(name){
            case 'get_textEdition':case 'get_textSelection':return e.editText||e;
            case 'SetVerticalScrollerVisibility':case 'set_verticalScrollerVisibility':
                if(!d.multiline)return name==='SetVerticalScrollerVisibility'?0:undefined;
                d.verticalScrollerVisibility=a;
                if(e.fieldView?.scrolling)e.fieldView.scrolling.verticalScrollerVisibility=a;
                else mount(e);
                dirty(e);
                if(name==='SetVerticalScrollerVisibility')return 1;
                return;
            case 'get_touchScreenKeyboard':return keyboard.activeKeyboard(e.node?.control);
            case 'get_text':return e.text;
            case 'get_value':return e.value;
            case 'get_label':return e.label;
            case 'set_label':e.label=a||'';dirty(e);return;
            case 'SetValueWithoutNotify':case 'set_value':return set(e,a,name==='set_value');
            case 'SelectAll':return range(e,0,e.text.length);
            case 'SelectNone':return range(e,d.cursorIndex,d.cursorIndex);
            case 'SelectRange':return range(e,a,b);
            case 'HasSelection':return +(d.cursorIndex!==d.selectIndex);
            case 'set_cursorIndex':return range(e,a,d.selectIndex);
            case 'set_selectIndex':return range(e,d.cursorIndex,a);
            case 'set_formatString':
                d.formatString=a||formats[e.kind];set(e,e.value,false);return;
            case 'set_maxLength':{
                const old=e.text;
                d.maxLength=a|0;
                e.text=limit(e,old);
                synchronize(e,true);
                if(!d.number&&e.text!==old){
                    notify(e,old,e.text);
                    inputEvent(e,e.text,asText(e,e.value));
                }
                return;
            }
        }
        let key=name.slice(4);
        if(key==='isPassword')key='isPasswordField';
        if(!Object.prototype.hasOwnProperty.call(d,key))throw S.exception('Unsupported field option '+name);
        if(name.startsWith('get_'))return typeof d[key]==='boolean'?+d[key]:copy(d[key]);
        if(!name.startsWith('set_'))throw S.exception('Unsupported field operation '+name);
        const next=typeof d[key]==='boolean'?!!a:copy(a);
        if(d[key]===next&&!(key==='multiline'&&!next&&e.text.includes('\n')))return;
        d[key]=next;
        if(key==='multiline'){
            e.text=limit(e,next?asText(e,e.value):e.text.replace(/\n/g,''));
            mount(e);
            synchronize(e,true);
        }
        if(!d.isSelectable)d.selectIndex=d.cursorIndex;
        const c=e.node?.control;
        if(c?.edit){
            const reopen=['isReadOnly','isPasswordField','keyboardType','maskChar','multiline','hideMobileInput','hideSoftKeyboard'].includes(key);
            if(reopen&&keyboard.focused(c))keyboard.dispose(c);
            c.edit=options(e);
            if(reopen&&selected(e)){d.waiting=true;connect(e)}
        }
        dirty(e);
    }
    // Keep a single text element through a change in scrolling mode.
    // The field owns the text buffer and the native keyboard connection.
    // A real ScrollView manages clipping, wheel/pointer input and inertia.
    function mount(e){
        const body=e.fieldBody;
        if(!body)return;
        const d=e.entry;
        const state=!d.multiline?0:d.verticalScrollerVisibility===2&&!e.fieldView?.scrolling?1:2;
        if(state===e.editMode){
            if(state===2)e.fieldView.scrolling.verticalScrollerVisibility=d.verticalScrollerVisibility;
            return;
        }
        let leaf=e.editText;
        if(!leaf){
            leaf=e.editText=element({type:'UIElements.TextElement',position:1,plain:true,ignore:true,
                classes:['unity-text-element','unity-text-element--selectable']});
            leaf.editOwner=e;
            Object.defineProperty(leaf,'text',{enumerable:true,configurable:true,
                get(){return e.text},set(text){set(e,text,true)}});
        }else{
            remove(leaf);
            if(e.fieldView)remove(e.fieldView);
        }
        e.editMode=state;
        body.selectorCache=null;
        leaf.selectorCache=null;
        e.fieldView=null;
        d.caretKey=null;
        d.offsetX=d.offsetY=0;
        if(state){
            const scroll=state===2;
            const shell=e.fieldView=element({type:scroll?'UIElements.ScrollView':'UIElements.VisualElement',
                position:1,ignore:true,classes:[scroll?'unity-base-text-field__input--inner-scrollview':
                    'unity-base-text-field__multiline-container'],
                scroll:{horizontalScrollerVisibility:2,verticalScrollerVisibility:d.verticalScrollerVisibility}});
            shell.editShell=e;
            insert(shell,leaf,0);
            insert(body,shell,0);
        }else insert(body,leaf,0);
    }
    function draw(e){
        e.node.control.config.edit=options(e);
        e.fieldNodes={marks:[]};
    }
    function paint(e,w,h,alpha,order){
        const n=e.node,d=e.entry,r=e.raw,style=e.style;
        const size=Math.max(1,Number(style.fontSize?.value??style.fontSize??r.fontSize)||16);
        const focused=selected(e),available=enabled(e);
        const g=S.toolkit.metrics;
        const width=e.captionPixels??0;
        const draft=focused&&!d.isPasswordField?n.control?.preedit:null;
        let text=draft?.value??e.text;
        const hint=!text&&(!focused||!d.hidePlaceholderOnFocus);
        if(d.isPasswordField)text=mask(d).repeat(text.length);
        const caption=e.mixed?'—':hint?d.placeholder:text;
        const em=e.editText?.style.unityTextAlign??style.unityTextAlign??r.align??3;
        const ink=style.color??r.color??[.88,.93,1,1];
        const toned=(c,a=1)=>{
            const v=Array.isArray(c)?c:ar(c);
            return color(v[0],v[1],v[2],v[3]*alpha*a*(available?1:.54));
        };
        const a=draft?.end??safe(e,d.cursorIndex),b=draft?.start??safe(e,d.selectIndex);
        const show=focused&&available&&(!d.isReadOnly||a!==b);
        const face=g?.font(e);
        const measured=!!face?.panelMetrics;
        const pad=measured?0:Math.min(size*.5,w*.05);
        const input=e.fieldBody,leaf=e.editText;
        const inset=input?insets(input,w):[0,0,0,0];
        const edges=leaf?insets(leaf,w):[0,0,0,0];
        const left=pad+inset[0],top=inset[1];
        const inner=Math.max(0,w-width-2*pad-inset[0]-inset[2]);
        h=Math.max(0,h-top-inset[3]);
        const wrap=d.multiline&&(leaf?.style.whiteSpace??style.whiteSpace??r.whiteSpace??0)===0;
        const view=e.fieldView,scroll=view?.scrolling;
        if(view)view.slot=[left,top,inner,h];
        if(scroll)view.mode=wrap?0:2;
        let room=inner;
        // Reflow once if the vertical bar occupies part of the text area.
        // On unmeasured fonts keep native label drawing and a conservative
        // width estimate. The keyboard still edits the original UTF-16 value.
        let tw,th,rect,data;
        const px=edges[0]+edges[2],py=edges[1]+edges[3];
        for(let pass=0;pass<2;pass++){
            if(measured){
                const preferred=g.measure(e,caption,Math.max(0,room-px),wrap?2:0,NaN,0);
                tw=wrap?Math.max(px,room):Math.max(room,preferred.x+px);
                th=Math.max(h,preferred.y+py);
            }else{
                tw=wrap?room:Math.max(room,Array.from(caption).length*size*.56+px);
                const count=caption.split('\n').reduce((n,s)=>n+Math.max(1,wrap?Math.ceil(size*.56*s.length/Math.max(1,room-px)):1),0);
                th=Math.max(h,size*1.12*count+py);
            }
            if(pass||!scroll||d.verticalScrollerVisibility===2||!(d.verticalScrollerVisibility===1||th>h+.01))break;
            room=Math.max(0,inner-(view.editGutter??Math.min(24,inner*.2,h*.2)));
        }
        rect={x:edges[0],y:edges[1],width:Math.max(0,tw-px),height:Math.max(0,th-py)};
        if(measured)data=g.layout(e,rect,caption);
        d.editRect=rect;
        const marks=[];
        if(show&&room>0&&h>0){
            const start=Math.min(a,b),end=Math.max(a,b);
            const before=Array.from(text.slice(0,start)).length;
            const after=before+Array.from(text.slice(start,end)).length;
            if(data){
                if(before===after){
                    const item=data.items[before],prev=data.items[before-1];
                    const line=item?.line||data.lines[data.lines.length-1];
                    const x=item?item.x:prev?.line===line?prev.next:0;
                    marks.push([Math.min(tw-1,line.left+x),line.top,1,line.bottom-line.top]);
                }else{
                    let block,prior;
                    for(let i=before;i<after&&i<data.items.length;i++){
                        const it=data.items[i],line=it.line;
                        if(line!==prior){
                            prior=line;block=[line.left+it.x,line.top,0,line.bottom-line.top];marks.push(block);
                        }
                        block[2]=Math.max(1,line.left+it.next-block[0]);
                    }
                }
            }else{
                const step=size*.56;
                const lead=Math.max(0,tw-step*Array.from(text).length)*(em%3)*.5;
                const ch=Math.min(size*1.12,h*.87);
                marks.push([Math.min(tw-2,lead+step*before),(h-ch)*.5,Math.max(2,step*(after-before)),ch]);
            }
        }
        if(!r.background&&!style.backgroundColor&&!r.graphic){
            const base=focused?[.11,.26,.32,1]:r.entryBackground||[.11,.15,.22,1];
            n.parts[0].color=toned(base);
        }
        const offset=scroll&&(view.pendingScroll||{x:-view.body?.p.x||0,y:view.body?.p.y||0});
        let dx=offset?offset.x:d.offsetX,dy=offset?offset.y:d.offsetY;
        if(marks.length&&(a===b||draft)){
            const key=[a,b,text,width,h,room,tw,th].join('|');
            if(d.caretKey!==key){
                const [x,y,mw,mh]=marks[marks.length-1];
                dx=Math.min(x,Math.max(dx,x+mw-room));
                dy=Math.min(y,Math.max(dy,y+mh-h));
                if(scroll)view.pendingScroll={x:dx,y:dy};
                d.caretKey=key;
            }
        }else d.caretKey=null;
        d.offsetX=clamp(dx,0,tw-room);d.offsetY=clamp(dy,0,th-h);
        e.editText.slot=[(view?0:left)-(scroll?0:d.offsetX),(view?0:top)-(scroll?0:d.offsetY),tw,th];
        e.editPaint={caption,color:toned(ink,hint?.62:1),mark:toned(a===b?d.cursorColor:d.selectionColor),
            size,align:em,face,data,marks};
    }
    function paintText(leaf,node,w,h,order){
        const e=leaf.editOwner,t=e.editPaint,parts=e.fieldNodes;
        if(!t)return;
        parts.face=node;
        const label=node.label;
        node.ui.alignment=t.align;
        label.size=t.size;label.color=t.color;label.text=t.caption;
        label.face=t.face||null;label.panelLayout=t.data||null;
        const marks=parts.marks;
        for(let i=0;i<Math.max(t.marks.length,marks.length);i++){
            let obj=marks[i];
            if(obj?.editParent!==node){
                if(i>=t.marks.length){marks.length=i;break}
                obj=marks[i]=S.makeNode({name:'Selection',parent:node.id,layer:node.layer,kind:'UI.Image',
                    rect:[-.5,-.5,1,1],ui:{ray:false,base:[-.5,-.5,1,1],toolkit:true},
                    parts:[{mesh:unit.mesh,color:[0,0,0,0],transparent:true,overlay:true}]});
                obj.editParent=node;
            }
            if(i>=t.marks.length){S.enable(obj,false);continue}
            const [x,y,bw,bh]=t.marks[i];
            obj.rect=[-bw*.5,-bh*.5,bw,bh];
            obj.p=v(x+bw*.5-w*.5,h*.5-y-bh*.5,0);
            obj.ui.order=obj.order=order+2;
            obj.parts[0].color=t.mark;
            S.enable(obj,bw>0&&bh>0);
        }
        parts.caret=marks[0]||null;
    }
    return {handles,displayNumber,setup,construct,set,options,call,draw,paint,paintText,mount,enter,connect,leave,finish,ended,typed,range,redraw:dirty};
}
