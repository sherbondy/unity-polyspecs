using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

// Compare the public edit state, validation decisions and the event sequence
// of runtime-created legacy fields. Strings here are synthetic test inputs.
public sealed class FormsTrial : MonoBehaviour
{
    public bool complete;
    [System.NonSerialized] public string failure;
    public int count,checks;
    public float[] samples=new float[4096];
    InputField field;
    int calls,validations,submits,ends;
    void Record(float value){samples[count++]=value;}
    void Test(bool ok){
        if(!ok)throw new InvalidOperationException("Forms check "+checks);
        Record(1);checks++;
    }
    void Text(string value){
        Record(value.Length);
        foreach(char ch in value)Record(ch);
    }
    void Shade(Color color){
        Record(color.r);Record(color.g);Record(color.b);Record(color.a);
    }
    void Observe(){
        Record((int)field.contentType);Record((int)field.inputType);Record((int)field.characterValidation);
        Record((int)field.lineType);Record((int)field.keyboardType);Record(field.multiLine?1:0);
        Record((int)field.textComponent.horizontalOverflow);
        Record(field.characterLimit);
        Text(field.text);Text(field.textComponent.text);
        Record(field.caretPosition);Record(field.selectionAnchorPosition);Record(field.selectionFocusPosition);
        Record(field.placeholder.enabled?1:0);Record(calls);
    }
    char Filter(string text,int index,char ch){
        validations++;
        if(index!=text.Length)throw new Exception("Not appended");
        if(ch=='!')return '\0';
        return ch=='x'?'*':ch;
    }
    void Presets(){
        string[] input={"A\0b\tc\n","Green","-2-5a8","1.3,4.0","a#2 Z9","ann-mArie o'neIl","ab@@cd..e!","a1C","123z-9","z16"};
        for(int i=0;i<10;i++){
            field.SetTextWithoutNotify("");
            field.contentType=(InputField.ContentType)i;
            field.text=input[i];
            field.ForceLabelUpdate();
            Observe();
            Test(field.textComponent.text.Length==field.text.Length);
            Test(field.contentType==(InputField.ContentType)i);
        }
        field.lineType=InputField.LineType.MultiLineNewline;
        field.characterValidation=InputField.CharacterValidation.None;
        field.inputType=InputField.InputType.Standard;
        field.keyboardType=TouchScreenKeyboardType.EmailAddress;
        field.SetTextWithoutNotify("Hi\nAll");
        Observe();
        Test(field.contentType==InputField.ContentType.Custom);
        field.contentType=InputField.ContentType.Standard;
        field.lineType=InputField.LineType.SingleLine;
        field.characterLimit=-1;
        Test(field.characterLimit==0);
        field.characterLimit=5;
        field.onValidateInput=Filter;
        field.text="x!xy!x";
        Observe();
        // uGUI 2.7 applies the limit to accepted characters. The two
        // rejected punctuation marks leave room for the final x.
        Test(validations==6&&field.text=="**y*");
        Test(field.onValidateInput!=null);
        field.onValidateInput=null;
        field.SetTextWithoutNotify("Riverbend");
        Test(field.text=="River");
        field.caretPosition=3;
        field.selectionAnchorPosition=1;
        field.selectionFocusPosition=4;
        Observe();field.MoveTextStart(true);Observe();field.MoveTextEnd(false);Observe();
        Test(field.caretPosition==field.text.Length);
        field.characterLimit=0;
    }
    void Appearance(){
        field.caretBlinkRate=.5f;
        field.caretWidth=3;
        field.caretColor=new Color(.2f,.3f,.6f,.5f);
        field.customCaretColor=true;
        field.selectionColor=new Color(.12f,.24f,.5f,.75f);
        field.asteriskChar='~';
        field.contentType=InputField.ContentType.Password;
        field.text="fox";
        field.ForceLabelUpdate();
        Test(field.customCaretColor&&field.caretWidth==3);
        Test(field.asteriskChar=='~');
        Shade(field.caretColor);Shade(field.selectionColor);Record(field.caretBlinkRate);
        field.customCaretColor=false;
        Shade(field.caretColor);Observe();
        field.readOnly=true;
        field.shouldActivateOnSelect=false;
        field.shouldHideMobileInput=true;
        Test(field.readOnly&&!field.shouldActivateOnSelect);
        Test(field.shouldHideMobileInput&&!field.wasCanceled&&!field.isFocused);
        Test(field.touchScreenKeyboard==null);
        field.CalculateLayoutInputHorizontal();
        field.CalculateLayoutInputVertical();
        Record(field.layoutPriority);
        Record(field.minWidth);Record(field.minHeight);Record(field.flexibleWidth);Record(field.flexibleHeight);
        Record(field.preferredWidth);Record(field.preferredHeight);
        field.readOnly=false;
        field.shouldActivateOnSelect=true;
    }
    void Events(){
        var old=field.onValueChanged;
        var fresh=new InputField.OnChangeEvent();
        field.onValueChanged=fresh;
        Test(ReferenceEquals(field.onValueChanged,fresh));
        int countA=calls,amount=0;
        fresh.AddListener(s=>amount+=s.Length);
        field.text="Boat";
        Test(amount==4&&calls==countA);
        old.Invoke("old");
        Test(calls==countA+1&&amount==4);
        field.onValueChanged=old;
        field.text="Sea";
        Test(calls==countA+2&&amount==4);
        field.onEndEdit=new InputField.EndEditEvent();
        field.onSubmit=new InputField.SubmitEvent();
        field.onEndEdit.AddListener(s=>ends+=s.Length);
        field.onSubmit.AddListener(s=>submits+=s.Length);
        field.onEndEdit.Invoke("Fin");
        field.onSubmit.Invoke("Done");
        Test(ends==3&&submits==4);
        field.onEndEdit.RemoveAllListeners();
        field.onEndEdit.Invoke("No");
        Test(ends==3);
        var button=new GameObject("Button",typeof(RectTransform),typeof(Button));
        button.transform.SetParent(transform,false);
        var press=button.GetComponent<Button>();
        press.onClick=new Button.ButtonClickedEvent();
        press.onClick.AddListener(()=>++amount);
        press.OnSubmit(null);
        Test(amount==5);
    }
    EventSystem system;
    int phase;
    void Key(KeyCode code,char ch='\0',EventModifiers flags=EventModifiers.None){
        field.ProcessEvent(new Event{type=EventType.KeyDown,keyCode=code,character=ch,modifiers=flags});
        field.ForceLabelUpdate();
        Record(field.text.Length);Record(field.selectionAnchorPosition);Record(field.selectionFocusPosition);
        Record(calls);Record(field.wasCanceled?1:0);
    }
    void Begin(){
        var input=new GameObject("Events",typeof(EventSystem));
        input.transform.SetParent(transform,false);
        system=input.GetComponent<EventSystem>();
        Test(EventSystem.current==system);
        field.contentType=InputField.ContentType.Standard;
        field.SetTextWithoutNotify("Orbit");
        field.OnUpdateSelected(new BaseEventData(system));
        field.OnSubmit(new BaseEventData(system));
        phase=1;
    }
    void Update(){
        if(complete||failure!=null||phase==0)return;
        try{
            var ev=new BaseEventData(system);
            if(phase==1){
                if(!field.isFocused)return;
                Test(system.currentSelectedGameObject==field.gameObject);
                field.MoveTextEnd(false);
                Key(KeyCode.LeftArrow);Key(KeyCode.LeftArrow,'\0',EventModifiers.Shift);
                Key(KeyCode.None,'X');
                Test(field.text=="OrbXt");Text(field.text);
                Key(KeyCode.Home);Key(KeyCode.Delete);
                Test(field.text=="rbXt");
                Key(KeyCode.End);Key(KeyCode.Backspace);
                Test(field.text=="rbX");
                Key(KeyCode.None,'7');Key(KeyCode.None,'8');Key(KeyCode.Escape);
                Test(field.wasCanceled);
                field.DeactivateInputField();
                Test(field.text=="Orbit"&&!field.isFocused);
                Observe();
                system.SetSelectedGameObject(null);
                phase++;return;
            }
            if(phase==2){
                field.OnSelect(ev);
                field.ActivateInputField();
                phase++;return;
            }
            if(phase==3){
                if(!field.isFocused)return;
                Test(!field.wasCanceled);
                var pointer=new PointerEventData(system);
                pointer.button=PointerEventData.InputButton.Left;
                pointer.position=new Vector2(10,0);
                pointer.pointerPressRaycast=new RaycastResult{screenPosition=new Vector2(-300,0)};
                field.OnPointerDown(pointer);
                field.OnBeginDrag(pointer);field.OnDrag(pointer);field.OnEndDrag(pointer);
                Record(field.selectionAnchorPosition);Record(field.selectionFocusPosition);
                Record(pointer.used?1:0);
                field.OnPointerClick(pointer);
                field.MoveTextStart(false);
                field.MoveTextEnd(true);
                Key(KeyCode.None,'K');
                Test(field.text=="K");
                field.lineType=InputField.LineType.MultiLineNewline;
                Key(KeyCode.Return,'\r');
                Key(KeyCode.None,'Z');
                Test(field.text=="K\nZ");
                field.Rebuild(CanvasUpdate.PreRender);
                field.LayoutComplete();field.GraphicUpdateComplete();
                field.OnDeselect(ev);
                Test(!field.isFocused);
                Test(field.text=="K\nZ");
                RectTransformUtility.ScreenPointToLocalPointInRectangle(
                    field.textComponent.rectTransform,new Vector2(14,-3),null,out var point);
                Record(point.x);Record(point.y);
                Observe();
                complete=true;
            }
        }catch(Exception e){failure=phase+" "+e.GetType().Name+" "+e.Message;}
    }
    void Start(){
        try{
            var go=DefaultControls.CreateInputField(new DefaultControls.Resources());
            go.transform.SetParent(transform,false);
            field=go.GetComponent<InputField>();
            field.onValueChanged.AddListener(s=>++calls);
            Presets();
            Appearance();
            Events();
            Begin();
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;}
    }
}
