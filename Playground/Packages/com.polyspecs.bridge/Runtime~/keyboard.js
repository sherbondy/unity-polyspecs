// The builder emits this file only for a Lens using editable fields.
// This static require declares Input Framework (Text) for the Lens.
function polyKeyboard(field){
    require('LensStudio:TextInputModule');
    const input=global.textInputSystem,opts=new TextInputSystem.KeyboardOptions();
    opts.keyboardType=TextInputSystem.KeyboardType[field.layout]??TextInputSystem.KeyboardType.Text;
    opts.returnKeyType=TextInputSystem.ReturnKeyType.Done;
    opts.enablePreview=!field.secure;
    opts.initialText=field.text;
    opts.initialSelectedRange=new vec2(field.anchor,field.focus);
    opts.onTextChanged=(value,range)=>field.change(value,range?.x,range?.y);
    opts.onSetSelection=field.selection;
    opts.onReturnKeyPressed=field.submit;
    opts.onKeyboardStateChanged=open=>{if(!open)field.dismiss()};
    opts.onError=()=>field.error();
    input.requestKeyboard(opts);
    return {
        update(text,start,end){
            if(!input.updateText||!TextInputSystem.TextUpdate)return;
            try{
                const update=new TextInputSystem.TextUpdate();
                update.text=text;update.selectionStart=start;update.selectionEnd=end;
                input.updateText(update);
            }catch(_){field.error()}
        },
        close(){try{input.dismissKeyboard()}catch(_){}}
    };
}
