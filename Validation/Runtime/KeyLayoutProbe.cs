using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

// Walk the public keyboard layout with the same C# player calls a key binding
// menu uses. Keep synthetic text separate from any host keyboard session.
public sealed class KeyLayoutProbe : MonoBehaviour
{
    public int count, index, code, lookup, changes, length, commits;
    public string label, path, layout, full, compact, text, preedit;
    public bool subscribed, matched, canceled, done;

    void Start()
    {
        var device=Keyboard.current;
        if(device==null)return;
        device.onTextInput+=Type;
        device.onIMECompositionChange+=Compose;
        subscribed=true;
        text=preedit="";
        count=device.allKeys.Count;
        device.SetIMEEnabled(true);
        device.SetIMECursorPosition(new Vector2(180,52));
    }

    void Type(char c)
    {
        commits++;
        text+=c;
    }

    void Compose(IMECompositionString value)
    {
        changes++;
        length=value.Count;
        preedit=value.ToString();
        var pieces="";
        for(int i=0;i<value.Count;i++)pieces+=value[i];
        if(pieces!=preedit)throw new System.InvalidOperationException("Composition index");
    }

    void Update()
    {
        if(done||!subscribed)return;
        var keyboard=Keyboard.current;
        if(index==0)keyboard.OnIMECompositionChanged(new IMECompositionString("にほ"));
        if(index==1){
            keyboard.OnIMECompositionChanged(new IMECompositionString(""));
            keyboard.OnTextInput('日');
            keyboard.OnTextInput('本');
        }
        if(index==2){
            keyboard.onTextInput-=Type;
            keyboard.onIMECompositionChange-=Compose;
            keyboard.OnTextInput('!');
            keyboard.OnIMECompositionChanged(new IMECompositionString("canceled"));
            canceled=commits==2&&changes==2&&length==0;
        }
        if(index==count){
            keyboard.SetIMEEnabled(false);
            done=true;
            return;
        }
        var key=keyboard.allKeys[index];
        index++;
        code=(int)key.keyCode;
        label=key.name;
        full=key.displayName;
        compact=key.shortDisplayName??"";
        layout=key.layout;
        path=key.path;
        var result=keyboard.FindKeyOnCurrentKeyboardLayout(full);
        lookup=result==null?0:(int)result.keyCode;
        matched=keyboard[key.keyCode]==key&&key.device==keyboard&&key.parent==keyboard;
    }
}
