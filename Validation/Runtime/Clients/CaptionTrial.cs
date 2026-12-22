using System;
using TMPro;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

// A roster name flows into a rich-text score header. Compare the label
// mesh, fit, overflow, editing state and callbacks after each change.
public sealed class CaptionTrial : HallTrial
{
    public TMP_InputField field;
    public TMP_Text caption;
    public EventSystem system;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var font=Resources.Load<TMP_FontAsset>("Fonts & Materials/LiberationSans SDF");
        if(!font)throw new InvalidOperationException("Import TMP Essential Resources.");
        system=new GameObject("Events",typeof(EventSystem)).GetComponent<EventSystem>();
        var canvas=new GameObject("Panel",typeof(RectTransform),typeof(Canvas),typeof(GraphicRaycaster)).GetComponent<Canvas>();
        canvas.renderMode=RenderMode.WorldSpace;
        canvas.worldCamera=camera;
        canvas.transform.position=Vector3.forward;
        canvas.transform.localScale=Vector3.one*.0015f;
        ((RectTransform)canvas.transform).sizeDelta=new Vector2(520,320);
        var input=new GameObject("Edit",typeof(RectTransform),typeof(Image),typeof(TMP_InputField));
        input.transform.SetParent(canvas.transform,false);
        var rect=(RectTransform)input.transform;
        rect.sizeDelta=new Vector2(456,68);
        rect.anchoredPosition=new Vector2(0,-90);
        var bg=input.GetComponent<Image>();
        bg.color=new Color(.04f,.1f,.17f);
        TMP_Text Label(string title,RectTransform parent,int w,int h,int y){
            var label=new GameObject(title,typeof(RectTransform),typeof(TextMeshProUGUI)).GetComponent<TextMeshProUGUI>();
            label.transform.SetParent(parent,false);label.font=font;
            label.rectTransform.sizeDelta=new Vector2(w,h);
            label.rectTransform.anchoredPosition=new Vector2(0,y);
            label.fontSize=30;label.raycastTarget=false;
            label.alignment=TextAlignmentOptions.MidlineLeft;
            return label;
        }
        field=input.GetComponent<TMP_InputField>();
        field.textViewport=rect;
        field.textComponent=Label("Text",rect,428,52,0);
        field.textComponent.richText=false;field.targetGraphic=bg;
        field.text="Kai";field.onFocusSelectAll=false;
        field.shouldHideSoftKeyboard=true;field.shouldHideMobileInput=true;
        field.resetOnDeActivation=false;
        caption=Label("Team",(RectTransform)canvas.transform,416,126,40);
        caption.richText=true;caption.text="Team A";
    }
#endif
    int tick,writes,edits;
    string submitted="";
    void Preview(string value){
        writes++;
        caption.text="<b>"+value+"</b>  ·  12 points";
    }
    void Commit(string value){edits++;submitted=value;}
    void Connect(){
        field.onEndEdit=new TMP_InputField.SubmitEvent();
        field.onEndEdit.AddListener(Commit);
        field.onValueChanged.AddListener(Preview);
    }
    void Shape(TMP_Text t){
        t.ForceMeshUpdate();
        Add(t.GetRenderedValues());Add(t.GetRenderedValues(true));
        Add(t.fontSize);Add(t.fontSizeMax);Add(t.lineSpacing);
        Add(t.isTextOverflowing);Add(t.firstOverflowCharacterIndex);Add((int)t.overflowMode);
        var info=t.textInfo;
        Add(info.characterCount);Add(info.lineCount);Add(info.wordCount);Add(info.pageCount);
        Add(info.materialCount);Add(info.meshInfo[0].vertexCount);
        Check(info.characterCount>0&&info.lineCount>0);
        int n=0;
        for(int i=0;i<info.characterCount;i++){
            var c=info.characterInfo[i];
            if(!c.isVisible)continue;
            n++;
            if(n>2&&i+1<info.characterCount)continue;
            Add(c.character);Add(c.index);Add(c.lineNumber);Add(c.xAdvance);
            Add(c.bottomLeft);Add(c.topRight);
        }
        Add(n);Check(n>0&&info.meshInfo[0].vertexCount>=4);
    }
    void Snapshot(){
        Add(phase);Add(writes);Add(edits);Add(submitted.Length);
        Add(field.text.Length);Add(field.caretPosition);Add(field.selectionAnchorPosition);
        Add(field.selectionFocusPosition);Add(field.stringPosition);Add(field.isFocused);
        Add(field.textComponent.text.Length);
        Shape(caption);Shape(field.textComponent);
    }
    void Type(KeyCode code,char c){
        field.ProcessEvent(new Event{type=EventType.KeyDown,keyCode=code,character=c});
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(tick++==0){Connect();return;}
            if(tick%4!=0)return;
            Snapshot();
            switch(phase){
                case 0:
                    field.SetTextWithoutNotify("River");
                    caption.enableAutoSizing=true;
                    caption.fontSizeMin=14;caption.fontSizeMax=42;
                    caption.text="Welcome to the tournament";
                    break;
                case 1:
                    Check(field.text=="River"&&writes==0);
                    field.text="Lake";
                    caption.fontSizeMax=32;
                    break;
                case 2:
                    Check(writes==1&&caption.text.Contains("Lake"));
                    caption.enableAutoSizing=false;caption.fontSize=28;
                    caption.textWrappingMode=TextWrappingModes.Normal;
                    caption.lineSpacing=4;
                    caption.rectTransform.sizeDelta=new Vector2(218,108);
                    caption.text="Team roster\n<b>Blue</b> and green";
                    break;
                case 3:
                    Check(caption.textInfo.lineCount>=2);
                    caption.textWrappingMode=TextWrappingModes.NoWrap;
                    caption.overflowMode=TextOverflowModes.Ellipsis;
                    caption.text="0123456789 0123456789 0123456789";
                    break;
                case 4:
                    caption.overflowMode=TextOverflowModes.Truncate;
                    break;
                case 5:
                    caption.overflowMode=TextOverflowModes.Overflow;
                    caption.textWrappingMode=TextWrappingModes.Normal;
                    caption.rectTransform.sizeDelta=new Vector2(416,126);
                    field.ActivateInputField();
                    break;
                case 6:Check(field.isFocused);field.caretPosition=2;break;
                case 7:
                    Check(field.caretPosition==2);
                    field.MoveTextEnd(false);
                    Type(KeyCode.S,'s');
                    break;
                case 8:
                    Check(field.text=="Lakes");
                    field.caretPosition=field.text.Length;
                    field.stringPosition=field.text.Length;
                    Type(KeyCode.Backspace,'\b');
                    break;
                case 9:
                    Check(field.text.Length==4);
                    for(int k=0;k<field.text.Length;k++)Add(field.text[k]);
                    field.DeactivateInputField(true);break;
                case 10:
                    Check(edits==1&&submitted==field.text);
                    field.onValueChanged.RemoveListener(Preview);
                    field.text="Hill";
                    caption.SetText("Round {0}: {1} pts",3,950);
                    break;
                case 11:
                    Check(writes==3&&field.text=="Hill");
                    Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
