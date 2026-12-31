using System;
using UnityEngine.EventSystems;
using UnityEngine;
using TMPro;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PalmtopTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
    public float[] samples = new float[512];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public Font sourceFont;
    TextMeshProUGUI label;
    GameObject root;
    int tick;
    void Start() {
#if UNITY_ANDROID
        Check(Application.platform==RuntimePlatform.Android&&TouchScreenKeyboard.isSupported, "Android branch");
#elif UNITY_STANDALONE_OSX
        Check(Application.platform==RuntimePlatform.OSXPlayer&&!TouchScreenKeyboard.isSupported, "desktop branch");
#else
        Check(false,"Expected desktop or Android player symbols");
#endif
        root=new GameObject("HUD",typeof(RectTransform));
        var canvas=root.AddComponent<Canvas>(); canvas.renderMode=RenderMode.WorldSpace;
        var shell=new GameObject("Name",typeof(RectTransform));
        shell.SetActive(false);
        shell.transform.SetParent(root.transform,false);
        var viewport=new GameObject("Viewport",typeof(RectTransform));
        viewport.transform.SetParent(shell.transform,false);
        var item=new GameObject("Points",typeof(RectTransform));
        item.transform.SetParent(viewport.transform,false);
        item.SetActive(false);
        var face=TMP_FontAsset.CreateFontAsset(sourceFont, 40, 5, UnityEngine.TextCore.LowLevel.GlyphRenderMode.SDFAA, 512, 512);
        Check(face!=null,"missing font");
        label=item.AddComponent<TextMeshProUGUI>();
        label.font=face; label.fontSize=32;
        label.rectTransform.sizeDelta=new Vector2(280,92);
        label.text="Points 100";
        item.SetActive(true);
        Note(label.fontSize);Note(label.text=="Points 100"); Note(label.enabled);Note(label.canvasRenderer!=null);
        End();

        field=shell.AddComponent<TMP_InputField>();
        field.textComponent=label;field.textViewport=(RectTransform)viewport.transform;
        field.contentType=TMP_InputField.ContentType.Standard;
        field.characterLimit=12;
        field.onValueChanged.AddListener(value=>{Note(value.Length);++changes;});
        shell.SetActive(true);

        field.shouldHideSoftKeyboard=false;
        field.shouldHideMobileInput=false;
        field.SetTextWithoutNotify("Luna");
        field.onFocusSelectAll=false;
        field.onEndEdit.AddListener(v=>{++ended;saved=v;});
        field.onSubmit.AddListener(v=>{++submitted;});
        field.onTouchScreenKeyboardStatusChanged.AddListener(value=>{lastStatus=(int)value;++statusCount;});
        if(EventSystem.current==null)new GameObject("Events").AddComponent<EventSystem>();
        Check(EventSystem.current!=null,"events");
        Check(changes==0,"notify");
        Note(field.text=="Luna"); Note(changes);
        End();
        field.ActivateInputField();
    }
    TMP_InputField field;
    int ended,submitted,changes,lastStatus=-1,phase,statusCount;
    string saved;
    void LateUpdate(){
        if(complete)return;
        if(!TouchScreenKeyboard.isSupported&&field.isFocused){
            int dt=++phase;
            if(dt==1)field.MoveTextEnd(false);
            if(dt==2||dt==3||dt==5||dt==6){
                char letter=dt==2?'c':dt==3?'i':dt==5?'ó':'n';
                field.ProcessEvent(new Event{type=EventType.KeyDown,character=letter});
            }
            if(dt==7){
                if(tick<12){
                    field.ProcessEvent(new Event{type=EventType.KeyDown,keyCode=KeyCode.Return});
                    field.OnSubmit(null);
                }else field.ProcessEvent(new Event{type=EventType.KeyDown,keyCode=KeyCode.Escape});
                field.DeactivateInputField();
            }
        }
        switch(++tick){
            case 11:
            case 23:
                Note(field.text.Length); Note(field.text=="Lunación"); Note(field.text=="Lunaciónción");
                Note(saved==field.text); Note(field.wasCanceled); Note(field.isFocused);
                Note(changes); Note(ended); Note(submitted);
                bool cancel=tick==23;
                Check(field.wasCanceled==cancel,"gesture status");
                Check(field.text=="Lunación"&&saved==field.text,"committed text");
                Check(changes==(cancel?9:4)&&submitted==1&&ended==(cancel?2:1),"event counts");
                Check(!TouchScreenKeyboard.isSupported||(lastStatus==(int)(cancel?TouchScreenKeyboard.Status.Canceled:TouchScreenKeyboard.Status.Done)&&statusCount==(cancel?2:1)), "keyboard status");
                Check(!field.isFocused,"close");
                End();
                if(tick==11){
                    field.characterLimit=14;phase=0;lastStatus=-1;
                    field.ActivateInputField();
                }
                break;
            case 25:
                Note(changes);Note(ended);Note(submitted);
                Check(!field.isFocused&&saved=="Lunación"&&changes==9&&ended==2&&submitted==1,"settled");
                Check(!TouchScreenKeyboard.isSupported||statusCount==2,"no repeated close");
                End();
                complete=true;Destroy(root); break;
        }
    }
}
