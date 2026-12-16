using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

// Construct a form from the installed package factories. The Unity
// controls own their labels, options, callbacks and generated geometry.
public sealed class PanelsTrial : PackageTrial
{
    public RectTransform panel;
    public Sprite sprite;
    TMP_Dropdown menu;
    TMP_InputField entry;
    TMP_Text heading,caption;
    Scrollbar bar;
    Button accept;
    int changes,actions,edits,scrolls,frame;
    T Mount<T>(GameObject obj,float y) where T:Component{
        var rect=(RectTransform)obj.transform;
        rect.SetParent(panel,false);
        rect.anchoredPosition=new Vector2(0,y);
        return obj.GetComponent<T>();
    }
    void Start(){
        try{
            var art=new TMP_DefaultControls.Resources{
                standard=sprite,background=sprite,inputField=sprite,knob=sprite,
                checkmark=sprite,dropdown=sprite,mask=sprite
            };
            heading=Mount<TextMeshProUGUI>(TMP_DefaultControls.CreateText(art),120);
            menu=Mount<TMP_Dropdown>(TMP_DefaultControls.CreateDropdown(art),60);
            entry=Mount<TMP_InputField>(TMP_DefaultControls.CreateInputField(art),0);
            bar=Mount<Scrollbar>(TMP_DefaultControls.CreateScrollbar(art),-60);
            accept=Mount<Button>(TMP_DefaultControls.CreateButton(art),-120);
            caption=accept.GetComponentInChildren<TMP_Text>();
            Check(menu.options.Count==3&&bar.handleRect&&caption,"children");
            menu.onValueChanged.AddListener(_=>++changes);
            entry.onValueChanged.AddListener(_=>++edits);
            bar.onValueChanged.AddListener(_=>++scrolls);
            accept.onClick.AddListener(()=>++actions);
            menu.ClearOptions();
            menu.AddOptions(new List<string>{"Copper","Jade","Lapis","Pearl"});
            entry.characterLimit=7;
            entry.SetTextWithoutNotify("Lake");
            entry.ForceLabelUpdate();
            caption.text="Apply";
            bar.SetDirection(Scrollbar.Direction.BottomToTop,true);
            bar.size=.18f;
        }catch(System.Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
    }
    void Measure(TMP_Text label){
        label.ForceMeshUpdate();
        Record(label.textInfo.characterCount);Record(label.textInfo.lineCount);
        Record(label.textInfo.meshInfo[0].vertexCount);
        Check(label.textInfo.characterCount>0,"label");
    }
    void LateUpdate(){
        if(complete)return;
        try{
            menu.value=(frame+1)%4;
            entry.text="Ocean"+(frame+10)+"extra";
            float t=(frame+1)/16f;
            bar.value=t;
            if(frame%4==0)accept.onClick.Invoke();
            heading.text=menu.captionText.text+" "+entry.text;
            Canvas.ForceUpdateCanvases();
            Check(menu.captionText.text==menu.options[(frame+1)%4].text,"caption");
            // Programmatic assignment preserves the entire value. The
            // character limit applies to interactive edits.
            Check(entry.text=="Ocean"+(frame+10)+"extra","programmatic text");
            Check(entry.textComponent.text.StartsWith(entry.text),"displayed text");
            Record(entry.characterLimit);Record(entry.text.Length);Record(entry.textComponent.text.Length);
            Check(Mathf.Abs(bar.value-t)<.0001f,"scroll");
            Record(menu.value);Record(bar.value);
            Record(changes);Record(edits);Record(scrolls);Record(actions);
            Record(entry.text[6]);Record(menu.captionText.text[0]);
            Measure(heading);Measure(menu.captionText);Measure(caption);
            if(++frame==16){
                Check(actions==4&&edits==16&&changes==16,"events");
                Finish();
            }
        }catch(System.Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
    }
}
