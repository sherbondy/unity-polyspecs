// The static require declares Input Framework (Text) for the Lens.
// SPECS exposes both full editor snapshots and IME replacement operations.
// Track the preedit separately so a marked word is never a committed keystroke.
function polyKeyboard(field){
    require('LensStudio:TextInputModule');
    return polyKeyboardSession(global.textInputSystem,field);
}
function polyKeyboardSession(input,field){
    const opts=new TextInputSystem.KeyboardOptions();
    opts.keyboardType=TextInputSystem.KeyboardType[field.layout]??TextInputSystem.KeyboardType.Text;
    const action=field.multiline?'Return':field.search?'Search':'Done';
    opts.returnKeyType=TextInputSystem.ReturnKeyType[action]??TextInputSystem.ReturnKeyType.Done;
    opts.enablePreview=!field.secure&&!field.hidePreview;
    let value=String(field.text??''),anchor=index(value,field.anchor),focus=index(value,field.focus??anchor);
    let draft=null,snapshot=null,returns=0,syncLine=false,pending=null,depth=0,closed=false;
    opts.initialText=value;
    opts.initialSelectedRange=new vec2(anchor,focus);
    function index(s,i){
        i=Number.isFinite(i)?Math.min(s.length,Math.max(0,Math.trunc(i))):s.length;
        return i>0&&i<s.length&&/[\uD800-\uDBFF]/.test(s[i-1])&&/[\uDC00-\uDFFF]/.test(s[i])?i-1:i;
    }
    function span(){
        return draft||{start:Math.min(anchor,focus),end:Math.max(anchor,focus)};
    }
    function setDraft(next){
        if(draft===next)return;
        draft=next;
        if(!field.secure)field.compose?.(next?.text||'',next?.start,next?.end);
    }
    function replace(source,d,text){
        return source.slice(0,d.start)+text+source.slice(d.end);
    }
    function publish(next,a,b,typed){
        const changed=value!==next,oldA=anchor,oldB=focus;
        value=next;anchor=index(value,a);focus=index(value,b??anchor);
        if(typed!==undefined&&field.commit)field.commit(value,anchor,focus,typed);
        else if(changed)field.change(value,anchor,focus);
        else if(oldA!==anchor||oldB!==focus)field.selection(anchor,focus);
    }
    function complete(next,a,b){
        if(closed||typeof next!=='string')return;
        // Some keyboards echo the visible preedit in a full update before
        // sending the commit. Wait for the final replacement to publish it.
        if(draft&&next===replace(value,draft,draft.text))return;
        let inserted;
        if(next!==value){
            if(next===replace(value,span(),'\n')||next===replace(value,span(),'\r\n')||
                next===replace(value,span(),'\r'))return submit(8);
            returns=0;
            const range=span(),end=next.length-(value.length-range.end);
            // A full snapshot may be the only commit notification. Preserve
            // the selected range even when the replacement shares letters
            // with it. A minimal diff would emit backspaces as text input.
            if(end>=range.start&&next.startsWith(value.slice(0,range.start))&&next.endsWith(value.slice(range.end)))
                inserted=next.slice(range.start,end);
            snapshot={before:value,range};
            setDraft(null);
        }
        publish(next,a,b,inserted);
    }
    function commit(text,offset=1){
        if(closed)return;
        const d=span(),prior=snapshot;
        snapshot=null;
        setDraft(null);
        if(typeof text!=='string')return;
        // A full snapshot may have arrived first in the same dispatch.
        // Consume that echo once. Two equal commit operations are two edits.
        if(prior&&replace(prior.before,prior.range,text)===value)return;
        const next=replace(value,d,text);
        // Positive cursor offsets are relative to the last inserted UTF-16
        // unit. Zero or negative offsets are relative to the first.
        const pos=d.start+(offset>0?text.length+offset-1:offset);
        publish(next,pos,pos,text);
    }
    function flush(){
        if(depth)return;
        snapshot=null;
        returns=0;
        if(syncLine){
            syncLine=false;
            update(value,anchor,focus);
        }
    }
    // One Return can be announced as a key, editor action, committed
    // newline and full snapshot, in any order. A second notification from
    // the same source starts a new key. Reset at the update boundary.
    function submit(source,offset=1){
        if(closed)return;
        if(returns&&!(returns&source)){
            returns|=source;
            return;
        }
        returns=source;
        if(draft)commit(draft.text);
        if(!field.multiline){field.submit();return}
        // Apply immediately to the shadow buffer. A later commit in this
        // dispatch must see the line break before the next game update.
        commit('\n',offset);
        if(source===1||source===2)syncLine=true;
    }
    function forget(){
        closed=true;pending=snapshot=draft=null;value='';anchor=focus=depth=0;
    }
    function update(text,start,end){
        if(closed||!input.updateText||!TextInputSystem.TextUpdate)return;
        if(depth){pending=[text,start,end];return}
        try{
            const patch=new TextInputSystem.TextUpdate();
            if(value!==text||anchor!==start||focus!==end)setDraft(null);
            snapshot=null;
            patch.text=value=text;
            patch.selectionStart=anchor=index(value,start);
            patch.selectionEnd=focus=index(value,end??anchor);
            input.updateText(patch);
        }catch(_){field.error()}
    }
    opts.onTextChanged=(text,range)=>complete(text,range?.x,range?.y);
    opts.onSetSelection=(a,b)=>{
        if(closed)return;
        if(draft){
            // Cursor indices within the provisional text refer to a different
            // buffer. Preserve the application's selection until commit.
            if(a>=draft.start&&b>=draft.start&&a<=draft.start+draft.text.length&&b<=draft.start+draft.text.length)return;
            const adjust=i=>i<=draft.start?i:i>=draft.start+draft.text.length?i-draft.text.length+draft.end-draft.start:draft.start;
            a=adjust(a);b=adjust(b);
        }
        publish(value,a,b);
    };
    opts.onReturnKeyPressed=()=>submit(1);
    opts.onKeyboardStateChanged=open=>{if(!open&&!closed){forget();field.dismiss()}};
    // A session can move from the AR keyboard to a paired device or a
    // physical keyboard without ending its text or composition stream.
    let serving='Unknown';
    if('onKeyboardKindChanged' in opts&&TextInputSystem.KeyboardKind){
        const kinds=TextInputSystem.KeyboardKind;
        opts.onKeyboardKindChanged=value=>{
            if(closed||value==null)return;
            serving=value===kinds.Physical?'Physical':value===kinds.AR?'AR':
                value===kinds.Mobile?'Mobile':value===kinds.None?'None':'Unknown';
        };
    }
    opts.onError=()=>{if(!closed)field.error()};
    // Older hosts only offer the complete text callback. Never send changes
    // to the system keyboard while a batch edit is open, including nested edits.
    if('onBeginBatchEdit' in opts&&'onEndBatchEdit' in opts){
        opts.onBeginBatchEdit=()=>{if(!closed){flush();depth++}};
        opts.onEndBatchEdit=()=>{
            if(closed||!depth)return;
            depth--;
            if(!depth&&pending){const args=pending;pending=null;update(...args)}
            flush();
        };
    }
    if('onUpdateText' in opts)opts.onUpdateText=e=>complete(e.text,e.selectionStart,e.selectionEnd);
    if('onSetComposingRegion' in opts)opts.onSetComposingRegion=(a,b)=>{
        if(closed)return;
        snapshot=null;
        if(a<0||b<0){setDraft(null);return}
        const start=index(value,Math.min(a,b)),end=index(value,Math.max(a,b));
        setDraft(start===end?null:{start,end,text:value.slice(start,end)});
    };
    if('onSetComposingText' in opts)opts.onSetComposingText=text=>{
        if(closed)return;
        snapshot=null;
        const {start,end}=span();
        setDraft(text?{start,end,text}:null);
    };
    if('onCommitText' in opts)opts.onCommitText=(text,offset)=>{
        if(text==='\n'||text==='\r'||text==='\r\n')return submit(4,offset);
        returns=0;
        commit(text,offset);
    };
    if('onPerformEditorAction' in opts)opts.onPerformEditorAction=action=>{
        if(action!=null&&action!==TextInputSystem.TextFieldAction?.Unset)submit(2);
    };
    input.requestKeyboard(opts);
    return {
        get keyboardKind(){return closed?'None':serving},
        update:input.updateText&&TextInputSystem.TextUpdate?update:null,
        flush,
        close(){
            if(closed)return;
            forget();
            try{input.dismissKeyboard()}catch(_){}
        }
    };
}
