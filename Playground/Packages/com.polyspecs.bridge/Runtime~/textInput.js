// One SPECS text session per scene. Process input on the gameplay tick so
// UnityEvent listeners can edit the field, switch focus or destroy the owner.
function polyTextInput(S,usable){
    const at=id=>S.map[id];
    let session=null;
    function setup(c,map){
        const opts=c.config.edit;
        c.edit={...opts,label:map(opts.label),placeholder:map(opts.placeholder)};
        c.value=opts.text||'';
        c.anchor=c.focus=c.value.length;
        const label=at(c.edit.label);
        if(label&&label.ui)label.ui.plain=true;
        paint(c);
    }
    function paint(c){
        if(c.edit.panel)return;
        const label=at(c.edit.label),hint=at(c.edit.placeholder);
        if(label&&label.label){
            label.label.text=c.edit.mask?c.edit.mask.repeat(c.value.length):c.value;
        }
        if(hint&&hint.ui){
            hint.ui.checked=!c.value;
            if(hint.components[hint.kind])hint.components[hint.kind].$enabled=hint.visible=!c.value;
        }
    }
    // Unity measures string lengths and caret offsets in UTF-16 units.
    function boundary(text,position){
        let i=Math.min(text.length,Math.max(0,position|0));
        if(i>0&&i<text.length&&/[\uD800-\uDBFF]/.test(text[i-1])&&/[\uDC00-\uDFFF]/.test(text[i]))--i;
        return i;
    }
    function clean(c,raw,typed){
        const e=c.edit;
        let value=String(raw??'').replace(/\0/g,'');
        // TMP's programmatic setter bypasses the interactive validators.
        if(!typed&&c.$type==='TMPro.TMP_InputField')return value;
        value=e.line==='MultiLineNewline'||e.line==='MultiLineSubmit'?value.replace(/\r\n?/g,'\n'):value.replace(/[\r\n\t]/g,'');
        if(!typed&&e.limit>0)value=value.slice(0,boundary(value,e.limit));
        if(e.validation==='Integer'||e.validation==='Decimal'||e.validation==='Digit'){
            let valid='',decimal=false;
            for(let i=0;i<value.length;i++){
                const ch=value[i];
                if(ch>='0'&&ch<='9'||ch==='-'&&e.validation!=='Digit'&&!valid)valid+=ch;
                else if(e.validation==='Decimal'&&ch==='.'&&!decimal){valid+=ch;decimal=true}
            }
            value=valid;
        }else if(e.validation==='Alphanumeric')value=value.replace(/[^0-9a-z]/gi,'');
        else if(e.validation==='EmailAddress'){
            const source=value.replace(/[^0-9a-z.!#$%&'*+/=?^_{}|~@-]/gi,'');
            let out='',hasAt=false;
            for(const ch of source){
                if(ch==='@'){if(hasAt)continue;hasAt=true}
                if(ch==='.'&&out.endsWith('.'))continue;
                out+=ch;
            }
            value=out;
        }else if(e.validation==='Name'){
            const source=value.replace(/[^a-z '\u0080-\uFFFF]/gi,'');
            let name='',apostrophe=false;
            for(let ch of source){
                if(ch===' '||ch==="'"){
                    if(!name||name.endsWith(' ')||name.endsWith("'"))continue;
                    if(ch==="'"){if(apostrophe)continue;apostrophe=true}
                }else ch=!name||name.endsWith(' ')?ch.toUpperCase():name.endsWith("'")?ch:ch.toLowerCase();
                name+=ch;
            }
            value=name;
        }
        return e.limit>0?value.slice(0,boundary(value,e.limit)):value;
    }
    const focused=c=>!!session&&session.owner===c;
    function push(c){
        if(!focused(c)||!session.driver?.update)return;
        session.driver.update(c.value,c.anchor,c.focus);
    }
    function set(c,raw,notify=true,typed=false,anchor,focus){
        const value=clean(c,raw,typed),changed=c.value!==value;
        c.value=value;
        c.anchor=boundary(value,anchor??c.anchor);c.focus=boundary(value,focus??c.focus);
        if(changed){
            paint(c);
            if(notify)S.signal(c,'onValueChanged',[value]);
        }
        if(typed?value!==raw:changed)push(c);
    }
    function close(c,submit=false,dismiss=true,silent=false){
        if(!focused(c))return;
        const previous=session;
        session=null;
        previous.pending.length=0;
        if(dismiss)previous.driver?.close();
        if(silent||c.$node.dying||c.$node.dead)return;
        if(submit)S.signal(c,'onSubmit',[c.value]);
        if(!c.$node.dead)S.signal(c,'onEndEdit',[c.value]);
        if(!c.$node.dead&&c.$type==='TMPro.TMP_InputField')S.signal(c,'onDeselect',[c.value]);
    }
    function check(){
        const c=session?.owner;
        if(c&&(!usable(c)||c.edit.readOnly||!at(c.edit.label)))close(c);
    }
    function open(c){
        if(focused(c)||!usable(c)||c.edit.readOnly||!at(c.edit.label))return;
        if(session)close(session.owner);
        if(session||!usable(c)||c.edit.readOnly)return;
        const entry=session={owner:c,pending:[],driver:null};
        c.anchor=c.edit.selectAll?0:c.value.length;c.focus=c.value.length;
        if(c.$type==='TMPro.TMP_InputField')S.signal(c,'onSelect',[c.value]);
        check();
        if(session!==entry||c.edit.hideKeyboard||!S.adapter.keyboard)return;
        const enqueue=(kind,value,start,end)=>{
            if(session!==entry)return;
            const q=entry.pending;
            // Bound work if an input method floods selection or compose events.
            if(q.length>=64){entry.pending.length=0;q.push({kind:'error'});return}
            q.push({kind,value,start,end});
        };
        try{
            const request=S.softInput?S.softInput.requestField:opts=>S.adapter.keyboard(opts);
            entry.driver=request({
                multiline:c.edit.line==='MultiLineNewline',
                layout:c.edit.layout,text:c.value,secure:!!c.edit.mask,anchor:c.anchor,focus:c.focus,
                change:(value,start,end)=>enqueue('change',String(value),start,end),
                selection:(start,end)=>enqueue('range',null,start,end),
                submit:()=>enqueue('submit'),dismiss:()=>enqueue('dismiss'),error:()=>enqueue('error')
            });
        }catch(_){enqueue('error')}
    }
    function tick(){
        check();
        const entry=session;
        if(!entry)return;
        const c=entry.owner;
        for(const msg of entry.pending.splice(0)){
            if(session!==entry)break;
            if(c.edit.panel&&(msg.kind==='range'||msg.kind==='change'))S.toolkit.fields.typed(c,msg);
            else if(msg.kind==='change')set(c,msg.value,true,true,msg.start??msg.value.length,msg.end??msg.value.length);
            else if(msg.kind==='range'){c.anchor=boundary(c.value,msg.start);c.focus=boundary(c.value,msg.end)}
            else if(msg.kind==='submit'&&c.edit.line==='MultiLineNewline'){
                const i=Math.min(c.anchor,c.focus),j=Math.max(c.anchor,c.focus);
                set(c,c.value.slice(0,i)+'\n'+c.value.slice(j),true,true,i+1,i+1);
                push(c);
            }
            else{
                if(msg.kind==='error'&&S.adapter.log)S.adapter.log('Text input unavailable. Check the Input Framework (Text) permission.');
                close(c,msg.kind==='submit',msg.kind!=='dismiss');
            }
            check();
        }
    }
    function call(c,name,a){
        const e=c.edit;
        switch(name){
            case 'get_text':return c.value;
            case 'set_text':return set(c,a);
            case 'SetTextWithoutNotify':return set(c,a,false);
            case 'get_isFocused':return +focused(c);
            case 'ActivateInputField':case 'Select':return open(c);
            case 'DeactivateInputField':return close(c);
            case 'ReleaseSelection':c.anchor=c.focus;push(c);return;
            case 'get_resetOnDeActivation':return +(e.reset!==false);
            case 'set_resetOnDeActivation':e.reset=!!a;return;
            case 'get_shouldHideSoftKeyboard':return +!!e.hideKeyboard;
            case 'set_shouldHideSoftKeyboard':e.hideKeyboard=!!a;return;
            case 'ForceLabelUpdate':return paint(c);
            case 'get_readOnly':return +e.readOnly;
            case 'set_readOnly':e.readOnly=!!a;check();return;
            case 'get_characterLimit':return e.limit;
            case 'set_characterLimit':e.limit=Math.max(0,a|0);return;
            case 'get_textComponent':return S.component(at(e.label),c.$type==='TMPro.TMP_InputField'?'TMPro.TMP_Text':'UI.Text');
            case 'get_placeholder':return S.component(at(e.placeholder),'UI.Graphic');
            case 'get_stringPosition':case 'get_selectionStringFocusPosition':case 'get_caretPosition':case 'get_selectionFocusPosition':return c.focus;
            case 'get_selectionStringAnchorPosition':case 'get_selectionAnchorPosition':return c.anchor;
            case 'set_stringPosition':case 'set_caretPosition':c.anchor=c.focus=boundary(c.value,a);return push(c);
            case 'set_selectionStringAnchorPosition':case 'set_selectionAnchorPosition':c.anchor=boundary(c.value,a);return push(c);
            case 'set_selectionStringFocusPosition':case 'set_selectionFocusPosition':c.focus=boundary(c.value,a);return push(c);
            case 'MoveTextEnd':c.focus=c.value.length;if(!a)c.anchor=c.focus;return push(c);
            case 'MoveTextStart':c.focus=0;if(!a)c.anchor=0;return push(c);
            case 'get_onSubmit':case 'get_onEndEdit':case 'get_onSelect':case 'get_onDeselect':
            case 'get_onValueChanged':return {signals:c.events,key:name.slice(4)};
        }
        throw Error('Unsupported text field API '+name);
    }
    return {setup,open,call,tick,check,focused,push,boundary,get panelFocused(){return !!session?.owner.edit.panel},dispose:c=>close(c,false,true,true),
        blurExcept:c=>{if(session&&session.owner!==c)close(session.owner)},
        reset:(silent=false)=>{if(session)close(session.owner,false,true,silent)}};
}
