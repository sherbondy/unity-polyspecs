using System;
using UnityEngine;
using TMPro;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class KeynoteTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
    public float[] samples = new float[4096];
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
        var face=TMP_FontAsset.CreateFontAsset(sourceFont,40,5,UnityEngine.TextCore.LowLevel.GlyphRenderMode.SDFAA,512,512);
        Check(face!=null,"missing font");
        label=item.AddComponent<TextMeshProUGUI>();
        label.font=face; label.fontSize=32;
        label.rectTransform.sizeDelta=new Vector2(280,92);
        label.text="Points 100";
        item.SetActive(true);
        Note(label.fontSize);Note(label.text=="Points 100"); Note(label.enabled);Note(label.canvasRenderer!=null);
        End();

        var field=shell.AddComponent<TMP_InputField>();
        field.textComponent=label;field.textViewport=(RectTransform)viewport.transform;
        field.contentType=TMP_InputField.ContentType.Standard;
        field.characterLimit=12;
        // Exercise the default editor choice first. TMP leaves text entry
        // to the platform when its soft keyboard owns editing. ProcessEvent
        // is the separate, in-place path used by a physical or XR keyboard.
        shell.SetActive(true);
        field.SetTextWithoutNotify("Luna");
        field.ForceLabelUpdate();
        field.MoveTextEnd(false);
        bool software = TouchScreenKeyboard.isSupported && !TouchScreenKeyboard.isInPlaceEditingAllowed &&
            !field.shouldHideSoftKeyboard && !field.shouldHideMobileInput;
        Key(field,'x');Key(field,'o');
        Check(field.text == (software ? "Luna" : "Lunaxo"), "default keyboard ownership");
        field.shouldHideSoftKeyboard = true;
        Check(field.shouldHideSoftKeyboard, "in-place keyboard");

        field.onValueChanged.AddListener(value=>{Note(value.Length);++changes;});
        field.text="Sofia"; Note(field.text=="Sofia");Note(changes);
        field.SetTextWithoutNotify("Luna");Note(field.text=="Luna");Note(changes);
        Check(changes==1,"notify");
        End();
        field.ForceLabelUpdate();
        field.MoveTextEnd(false);
        Key(field,'x');Key(field,'o');
        Note(field.text=="Lunaxo");
        Check(field.text=="Lunaxo","append");
        End();
        field.contentType=TMP_InputField.ContentType.IntegerNumber;
        field.text=""; field.characterLimit=3;
        foreach(var c in "1a78.0") Key(field,c);
        Note(field.text=="178"); Note(changes);
        Check(field.text=="178","validate");
        End();
        field.text=""; field.ForceLabelUpdate();Note(changes);Note(field.text.Length);
        End(); complete=true;Destroy(root);
    }
    int changes;
    void Key(TMP_InputField field,char ch){
        var e=new Event{type=EventType.KeyDown,character=ch};
        field.ProcessEvent(e);
    }
}
