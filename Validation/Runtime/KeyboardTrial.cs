using System.Collections;
using UnityEngine;
using UnityEngine.EventSystems;

// The test writes only controlled sample strings. User input is never
// logged, persisted, sent across the network or included in the receipt.
public sealed class KeyboardTrial : MonoBehaviour
{
    public int checks;
    public string failure;
    public bool complete;
    void Check(bool pass,string message){
        checks++;
        if(!pass&&string.IsNullOrEmpty(failure))failure=message;
    }
    IEnumerator Start(){
        var range=new RangeInt(2,3);
        Check(range.start==2&&range.length==3&&range.end==5,"range");
        Check(TouchScreenKeyboard.isSupported,"software keyboard");
        var module=EventSystem.current.currentInputModule;
        Check(module!=null&&module.input!=null,"input module");
        Check(module.input.compositionString==Input.compositionString,"composition");
        var cursor=new Vector2(12,17);
        Input.compositionCursorPos=cursor;
        Check(module.input.compositionCursorPos==cursor,"composition cursor");
        TouchScreenKeyboard.hideInput=true;
        var first=TouchScreenKeyboard.Open("Delta",TouchScreenKeyboardType.Default,false,false,false,false,"Label",12);
        Check(first.active&&first.status==TouchScreenKeyboard.Status.Visible,"open");
        Check(first.text=="Delta"&&first.characterLimit==12,"initial value");
        Check(first.type==TouchScreenKeyboardType.Default&&TouchScreenKeyboard.visible,"type");
        first.text="AB🌱CD";
        first.characterLimit=3;
        Check(first.text=="AB","surrogate boundary");
        first.text="AXY";
        if(first.canSetSelection)first.selection=new RangeInt(1,2);
        Check(!first.canSetSelection||first.selection.end==3&&first.selection.start==1,"selection");
        first.active=false;
        Check(!first.active&&first.status==TouchScreenKeyboard.Status.Done,"close");
        TouchScreenKeyboard.hideInput=false;
        yield return null;
        yield return null;
        Check(!TouchScreenKeyboard.hideInput&&!TouchScreenKeyboard.visible,"session ended");
        complete=true;
    }
}
