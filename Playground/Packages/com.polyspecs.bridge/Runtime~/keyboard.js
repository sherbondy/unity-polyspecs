// This static require declares Input Framework (Text) for the Lens.
function polyKeyboard(field){
    require('LensStudio:TextInputModule');
    const input=global.textInputSystem,opts=new TextInputSystem.KeyboardOptions();
    opts.keyboardType=TextInputSystem.KeyboardType[field.layout]??TextInputSystem.KeyboardType.Text;
    const action=field.multiline?'Return':field.search?'Search':'Done';
    opts.returnKeyType=TextInputSystem.ReturnKeyType[action]??TextInputSystem.ReturnKeyType.Done;
    opts.enablePreview=!field.secure&&!field.hidePreview;
    opts.initialText=field.text;
    opts.initialSelectedRange=new vec2(field.anchor,field.focus);
    let current=field.text,depth=0,pending=null,closed=false;
    function change(value,a,b){
        if(closed)return;
        current=value;
        field.change(value,a,b);
    }
    function update(text,start,end){
        if(closed||!input.updateText||!TextInputSystem.TextUpdate)return;
        if(depth){pending=[text,start,end];return}
        try{
            const patch=new TextInputSystem.TextUpdate();
            patch.text=current=text;patch.selectionStart=start;patch.selectionEnd=end;
            input.updateText(patch);
        }catch(_){field.error()}
    }
    opts.onTextChanged=(value,range)=>change(value,range?.x,range?.y);
    opts.onSetSelection=field.selection;
    opts.onReturnKeyPressed=field.submit;
    opts.onKeyboardStateChanged=open=>{if(!open&&!closed){closed=true;field.dismiss()}};
    opts.onError=()=>field.error();
    // On older scripting hosts only the complete text event is available.
    // Never send programmatic selection changes during an IME batch edit.
    if('onBeginBatchEdit' in opts&&'onEndBatchEdit' in opts){
        opts.onBeginBatchEdit=()=>{depth++};
        opts.onEndBatchEdit=()=>{
            depth=Math.max(0,depth-1);
            if(!depth&&pending){const args=pending;pending=null;update(...args)}
        };
    }
    if('onUpdateText' in opts)opts.onUpdateText=e=>change(e.text,e.selectionStart,e.selectionEnd);
    if(field.compose&&!field.secure){
        if('onSetComposingRegion' in opts)opts.onSetComposingRegion=(start,end)=>field.compose(start<0?'':current.slice(start,end));
        if('onSetComposingText' in opts)opts.onSetComposingText=text=>field.compose(text||'');
        if('onCommitText' in opts)opts.onCommitText=()=>field.compose('');
    }
    input.requestKeyboard(opts);
    return {
        update:input.updateText&&TextInputSystem.TextUpdate?update:null,
        close(){
            if(closed)return;
            closed=true;pending=null;current='';
            try{input.dismissKeyboard()}catch(_){}
        }
    };
}
