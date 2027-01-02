// UI Toolkit option controls keep a logical content container separate
// from generated visuals. A group can contain choices and authored
// children at the same time. Membership follows the panel hierarchy.
function polyPanelGroups(M,S,{element,insert,remove,dirty,validate,setMixed,emit,coords}){
    const radio='RadioButton',group='RadioButtonGroup',box='GroupBox',fold='Foldout';
    const handles=k=>k===radio||k===group||k===box||k===fold;
    const changeProperty=(e,k)=>{dirty(e);S.panelData?.changed(e,k)};
    function part(parent,kind,css,attrs={}){
        const e=element({type:'UIElements.'+kind,classes:[css],...attrs},parent);
        if(parent)parent.children.push(e);
        return e;
    }
    function check(e,value){
        e.checkedState=!!value;
        e.repaint=true;
        dirty(e);
    }
    function label(e,v){
        const text=v||'';
        if(e.kind===box){
            if(text&&!e.heading){
                const heading=part(null,'Label','unity-group-box__label',{text,ignore:true});
                heading.dynamic=true;
                insert(e,heading,0);
                e.heading=heading;
            }else if(!text&&e.heading){
                remove(e.heading);e.heading=null;
            }else if(e.heading){
                e.heading.text=text;dirty(e.heading,'text');
            }
        }
        if(e.kind===fold&&e.header.text!==text){
            e.header.text=text;
            dirty(e.header,'text');
        }
        if(e.text!==text){e.text=text;changeProperty(e,'text')}
    }
    function expansion(e,value){
        e.value=+!!value;
        e.header.value=e.value;
        check(e,value);check(e.header,value);
        e.content.style.display=value?0:1;
        dirty(e.content);
    }
    function owner(e){
        for(let p=e.parent;p;p=p.parent)
            if(p.kind===group||p.kind===box)return p;
        return e.panel;
    }
    function options(e){
        const result=[];
        function gather(z){
            // Removal dispatches DetachFromPanel before the hierarchy
            // array is spliced. Do not select or clear the departing item.
            if(z.removing)return;
            if(z.kind===radio)result.push(z);
            else if(z.kind!==box&&z.kind!==group)for(const child of z.children)gather(child);
        }
        gather(e.generated);
        gather(e.content);
        return result;
    }
    function attach(e){
        if(e.kind===fold){
            const prefix='unity-foldout--depth-';
            let depth=0;
            for(let p=e.parent;p;p=p.parent)if(p.kind===fold)depth++;
            for(const k of e.classes)if(k.startsWith(prefix))e.classes.delete(k);
            e.classes.add(prefix+(depth>4?'max':depth));
        }
        if(e.kind!==radio||!e.panel)return;
        const p=owner(e);
        if(e.radioScope===p)return;
        if(e.radioScope)detach(e);
        e.radioScope=p;
        (p.radioMembers??=new Set()).add(e);
        if(p.kind===group){
            if(p.value===-1&&e.value)p.value=options(p).indexOf(e);
            refresh(p,false);
        }else if(e.value)select(e,false);
    }
    function detach(e){
        const p=e.radioScope;
        if(!p)return;
        p.radioMembers.delete(e);
        e.radioScope=null;
        if(p.kind!==group||p.removing||p.changingChoices)return;
        if(p.selectedOption===e){
            p.selectedOption=null;
            assign(p,-1,true);
        }
    }
    function select(e,notify){
        const p=e.radioScope;
        if(!p||!e.value)return;
        if(p.kind===group){
            if(!p.updating)assign(p,options(p).indexOf(e),notify);
            return;
        }
        for(const other of [...p.radioMembers]){
            if(other!==e&&other.radioScope===p&&other.value)assign(other,0,notify);
        }
    }
    function refresh(e,notify){
        if(!e.panel||e.updating||e.changingChoices)return;
        const all=options(e);
        const selected=e.selectedOption=all[e.value]||null;
        e.updating=true;
        try{
            if(selected)assign(selected,1,notify);
            for(const child of all)if(child!==selected)assign(child,0,notify);
        }finally{e.updating=false}
    }
    function choices(e,list,initial=false){
        const values=list==null?[]:Array.isArray(list)?list.slice():S.collections.items(list).slice();
        if(!initial&&e.choices.length===values.length&&values.every((s,i)=>s===e.choices[i]))return;
        e.choices=values;
        const p=e.generated;
        e.changingChoices=true;
        try{
            for(let i=0;i<values.length;i++){
                if(i<p.children.length)label(p.children[i],values[i]);
                else{
                    const item=part(null,radio,'unity-radio-button',{text:values[i]||''});
                    insert(p,item,i);
                }
            }
            while(p.children.length>values.length)remove(p.children[p.children.length-1]);
        }finally{e.changingChoices=false}
        refresh(e,false);
        dirty(p);
        if(!initial)changeProperty(e,'choices');
    }
    function setup(e,children){
        const raw=e.raw;
        if(e.kind===box){
            e.optionFlow=true;
            e.classes.add('unity-group-box');
            e.children=children;
            label(e,e.text);
        }else if(e.kind===fold){
            e.classes.add('unity-foldout');
            e.focusable=raw.focusable??true;
            const header=e.header=part(e,'Toggle','unity-foldout__toggle',
                {text:e.text,focusable:e.focusable,rect:raw.headerRect||[0,0,0,24]});
            header.foldParent=e;
            header.fieldBody.classes.add('unity-foldout__input');
            e.toggleOnLabelClick=raw.toggleOnLabelClick!==false;
            const body=e.content=part(e,'VisualElement','unity-foldout__content',
                {name:'unity-content',rect:raw.bodyRect,auto:3,padding:raw.bodyPadding||[14,0,0,0]});
            body.optionFlow=e.optionFlow=true;
            body.children=children;
            for(const child of children)child.parent=body;
            expansion(e,raw.value??1);
        }else if(e.kind===radio){
            e.focusable=raw.focusable??true;
            e.value=+!!e.value;
            check(e,e.value);
        }else{
            e.focusable=raw.focusable??true;
            e.value=raw.value??-1;
            const cls='unity-radio-button-group__container';
            e.generated=part(e.fieldBody,'VisualElement',cls,{name:'choicesContentContainer',auto:3});
            e.content=part(e.fieldBody,'VisualElement',cls,{name:'contentContainer',auto:3});
            e.content.optionFlow=e.generated.optionFlow=e.fieldBody.optionFlow=true;
            e.content.optionsOwner=e;
            e.content.children=children;
            for(const child of children)child.parent=e.content;
            choices(e,raw.choices,true);
        }
    }
    function construct(e,args){
        if(e.kind===group)choices(e,args[1]);
        if(e.kind===box)label(e,args[0]);
    }
    function assign(e,value,notify){
        if(e.foldParent){
            assign(e.foldParent,value,notify);
            return;
        }
        const previousValue=e.value;
        const n=e.kind===group?value|0:+!!value;
        if(notify&&previousValue===n&&!e.mixed)return;
        value=notify&&e.validators?.length?validate(e,n):n;
        if(e.mixed&&notify)setMixed(e,false);
        if(e.kind===fold)expansion(e,value);
        else if(e.kind===group){
            e.value=value;
            refresh(e,true);
            dirty(e);
        }else{
            e.value=+!!value;
            check(e,e.value);
        }
        if(!notify)return;
        if(e.panel){
            const local=e.kind===radio&&e.radioScope?.kind===group&&!!e.value;
            emit(e,'Change',{previousValue,newValue:e.value},!local);
            if(e.kind===radio&&e.value)select(e,true);
        }
        S.panelData?.changed(e,'value');
    }
    function method(e,name,value){
        switch(name){
            // The setter owns only generated choices. The public iterator
            // queries generated and authored labels at enumeration time.
            case 'get_choices':return {$sequence:()=>options(e).map(x=>x.text||'')};
            case 'set_choices':return choices(e,value);
            case 'get_contentContainer':return e.content;
            case 'get_text':return e.kind===box?e.heading?.text??null:e.kind===fold?e.header.text:e.text;
            case 'set_text':return label(e,value);
            case 'get_toggleOnLabelClick':return +(e.toggleOnLabelClick!==false);
            case 'set_toggleOnLabelClick':
                e.toggleOnLabelClick=!!value;return changeProperty(e,'toggleOnLabelClick');
            case 'get_focusable':return +!!e.focusable;
            case 'set_focusable':
                e.focusable=!!value;
                if(e.header)e.header.focusable=e.focusable;
                return;
            case 'SetSelected':case 'set_value':return assign(e,value,true);
            case 'SetValueWithoutNotify':return assign(e,value,false);
            case 'get_value':return e.value;
        }
        throw S.exception('Unsupported option control '+name,'System.NotSupportedException');
    }
    function navigation(e,evt,kind){
        const f=e.foldParent||e;
        if(f.kind===fold&&kind==='NavigationMove'&&(evt.direction===1||evt.direction===3)){
            expansion(f,evt.direction===3);
            evt.focusIgnored=true;
        }else if(kind==='NavigationSubmit'&&(f.kind===fold||f.kind===radio)){
            assign(f,f.kind===radio?1:!f.value,true);
        }else return false;
        evt.stopped=true;return true;
    }
    function pointer(e){
        const pos=e.clickEvent?.position;
        if(e.clickEvent?.defaultPrevented)return false;
        if(pos&&(e.foldParent?.toggleOnLabelClick===false||e.toggleOnLabelClick===false)){
            const x=coords(e,pos,-1).x;
            if(e.foldParent?x>24:x<(e.captionPixels||0))return false;
        }
        return true;
    }
    return {handles,setup,construct,attach,detach,refresh,assign,method,navigation,pointer};
}
