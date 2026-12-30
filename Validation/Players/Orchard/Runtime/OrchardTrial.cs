using System;
using UnityEngine;
using TMPro;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class OrchardTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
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

    GameObject root;
    TMP_Dropdown menu;
    int tick,events,last=-1;
    EventSystem input;
    void State(){
        Note(menu.IsExpanded); Note(menu.value); Note(last); Note(events);
        Note(menu.captionText.text=="Oak"); Note(menu.captionText.text=="Fir");
        Note(menu.captionText.text=="Maple"); Note(menu.options.Count);
        Note(menu.template.gameObject.activeSelf);
        Note(root.GetComponentsInChildren<Toggle>().Length);
        Note(root.GetComponentsInChildren<ScrollRect>().Length);
    }
    void Start() {
        root=new GameObject("Palette",typeof(RectTransform));
        var canvas=root.AddComponent<Canvas>(); canvas.renderMode=RenderMode.WorldSpace;
        ((RectTransform)root.transform).sizeDelta=new Vector2(700f,500f);
        root.AddComponent<GraphicRaycaster>();
        input=EventSystem.current??new GameObject("Input").AddComponent<EventSystem>();
        var selector=TMP_DefaultControls.CreateDropdown(new TMP_DefaultControls.Resources());
        selector.transform.SetParent(root.transform,false);
        menu=selector.GetComponent<TMP_Dropdown>();
        menu.alphaFadeSpeed=0;
        menu.ClearOptions();
        menu.AddOptions(new List<string>{"Oak","Fir","Maple"});
        menu.onValueChanged.AddListener(v=>{++events;last=v;});
        menu.SetValueWithoutNotify(1);
        Check(menu.captionText.text=="Fir"&&menu.value==1&&events==0,"initial label");
        State(); End();
    }
    void Choose(int index, int expected){
        menu.OnSubmit(new BaseEventData(input));
        Canvas.ForceUpdateCanvases();
        var rows=root.GetComponentsInChildren<Toggle>();
        State();
        Check(rows.Length==5,"multiple rows");
        if(rows.Length!=5)return;
        foreach(var row in rows){Note(row.isOn); Note(row.graphic!=null);}
        var pointer=new PointerEventData(input){button=PointerEventData.InputButton.Left};
        bool handled=ExecuteEvents.Execute(rows[index].gameObject,pointer,ExecuteEvents.pointerClickHandler);
        Note(handled);
        Check(handled && menu.value==expected,"multiple value");
        State(); End();
    }
    void LateUpdate(){
        if(complete||!string.IsNullOrEmpty(failure))return;
        switch(++tick){
            case 2:
                menu.OnSubmit(new BaseEventData(input));
                Canvas.ForceUpdateCanvases();
                State();
                var entries=root.GetComponentsInChildren<Toggle>();
                Check(menu.IsExpanded&&entries.Length==3,"generated items");
                foreach(var e in entries){
                    Note(e.isOn);
                    var title=e.GetComponentInChildren<TMP_Text>();
                    Note(title!=null&&title.text=="Maple");
                }
                End();
                if(entries.Length!=3)return;
                entries[2].isOn=true;
                State(); Check(last==2&&events==1&&menu.captionText.text=="Maple","selection");End();
                break;
            case 7:
                State(); Check(!menu.IsExpanded,"close");End();
                menu.Show();Canvas.ForceUpdateCanvases();
                State();Check(menu.IsExpanded,"reopen");End();
                menu.OnCancel(new BaseEventData(input));
                break;
            case 13:
                State();Check(!menu.IsExpanded&&menu.value==2&&events==1,"cancel");End();
                menu.SetValueWithoutNotify(0); State();
                Check(menu.captionText.text=="Oak"&&events==1,"reset label");End();
                menu.MultiSelect=true;
                menu.SetValueWithoutNotify(1);
                State(); Note(menu.MultiSelect);
                End();break;
            case 16: Choose(4,5); break;
            case 21: Choose(1,7); break;
            case 26: Choose(0,0); break;
            case 32:
                State();
                Check(events==4 && menu.value==0 && !menu.IsExpanded,"all actions");
                End();
                complete=true;Destroy(root);break;
        }
    }
}
