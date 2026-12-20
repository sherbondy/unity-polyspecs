// UI Toolkit editable fields share the game's uGUI keyboard. A field owns
// the committed value and a separate string while the user is editing.
function polyTextFields(M,S,input,dirty,enabled,unit,validate){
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
            maxLength:number?1000:-1,formatString:formats[e.kind],isReadOnly:false,isPasswordField:false,multiline:false,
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
            layout:layout(d),keyboardType:d.keyboardType,shouldHideMobileInput:d.hideMobileInput,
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
    function range(e,cursor,anchor,push=true){
        const d=e.entry;
        d.cursorIndex=safe(e,cursor);
        d.selectIndex=d.isSelectable?safe(e,anchor):d.cursorIndex;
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
        e.text=limit(e,text);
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
            case 'get_textEdition':case 'get_textSelection':return e;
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
        if(d[key]===next)return;
        d[key]=next;
        if(!d.isSelectable)d.selectIndex=d.cursorIndex;
        const c=e.node?.control;
        if(c?.edit){
            const reopen=['isReadOnly','isPasswordField','keyboardType','maskChar','multiline','hideMobileInput'].includes(key);
            if(reopen&&keyboard.focused(c))keyboard.dispose(c);
            c.edit=options(e);
            if(reopen&&selected(e)){d.waiting=true;connect(e)}
        }
        dirty(e);
    }
    function draw(e){
        const n=e.node;
        const part=(name,text=false)=>S.makeNode({name,parent:n.id,layer:n.layer,kind:'UI.Image',rect:[-.5,-.5,1,1],
            ui:{ray:false,base:[-.5,-.5,1,1],alignment:3,plain:true,toolkit:true},
            parts:[{mesh:unit.mesh,color:[0,0,0,0],transparent:true,overlay:true}],
            label:text?{text:'',color:[1,1,1,1],size:16}:null});
        n.control.config.edit=options(e);
        e.fieldNodes={caption:part('Field caption',true),face:part('Text input',true),caret:part('Selection')};
    }
    function paint(e,w,h,alpha,order){
        const n=e.node,d=e.entry,r=e.raw,{caption,face,caret}=e.fieldNodes;
        const style=e.style;
        const size=Math.max(1,Number(style.fontSize?.value??style.fontSize??r.fontSize)||16);
        const focused=selected(e),available=enabled(e);
        const pad=Math.min(size*.5,w*.05);
        const width=e.captionPixels??(e.label?clamp(r.captionWidth||w*.32,0,w*.55):0);
        const inner=Math.max(0,w-width-2*pad);
        const colorize=(c,a=1)=>{
            const v=Array.isArray(c)?c:ar(c);
            return color(v[0],v[1],v[2],v[3]*alpha*a*(available?1:.54));
        };
        function box(obj,x,y,bw,bh,z){
            obj.rect=[-bw*.5,-bh*.5,bw,bh];
            obj.p=v(x+bw*.5-w*.5,h*.5-y-bh*.5,0);
            obj.ui.order=obj.order=order+z;
            S.enable(obj,bw>0&&bh>0);
        }
        let ink=style.color??r.color??[.88,.93,1,1];
        box(caption,pad,0,e.fieldLabel?0:Math.max(0,width-pad),h,1);
        caption.label.size=face.label.size=size;
        caption.label.text=e.label;
        caption.label.color=colorize(ink);
        box(face,width+pad,0,inner,h,2);
        face.ui.alignment=style.unityTextAlign??r.align??3;
        const draft=focused&&!d.isPasswordField?n.control?.preedit:null;
        let text=draft?.value??e.text;
        const hint=!text&&(!focused||!d.hidePlaceholderOnFocus);
        if(d.isPasswordField)text=mask(d).repeat(text.length);
        face.label.text=e.mixed?'—':hint?d.placeholder:text;
        face.label.color=colorize(ink,hint?.62:1);
        // Glyph advances are approximated here. Preserve complete UTF-16
        // characters in the field even when the caret reaches the right edge.
        const a=draft?.end??safe(e,d.cursorIndex),b=draft?.start??safe(e,d.selectIndex);
        const step=size*.56;
        const lead=Math.max(0,inner-step*text.length)*(face.ui.alignment%3)*.5;
        const pos=Math.min(inner,lead+step*Math.min(a,b));
        const span=Math.min(Math.max(0,inner-pos),step*Math.abs(b-a));
        const ch=Math.min(size*1.12,h*.87);
        const show=focused&&available&&(!d.isReadOnly||a!==b);
        box(caret,width+pad+Math.min(pos,Math.max(0,inner-2)),(h-ch)*.5,show?(a===b?Math.min(inner,2):span):0,ch,3);
        caret.parts[0].color=colorize(a===b?d.cursorColor:d.selectionColor);
        if(!r.background&&!style.backgroundColor&&!r.graphic){
            const base=focused?[.11,.26,.32,1]:r.entryBackground||[.11,.15,.22,1];
            n.parts[0].color=colorize(base);
        }
    }
    return {handles,displayNumber,setup,construct,set,options,call,draw,paint,enter,connect,leave,finish,ended,typed,redraw:dirty};
}
