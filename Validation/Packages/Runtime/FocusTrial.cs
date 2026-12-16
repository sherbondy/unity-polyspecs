using System;
using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

// Exercise the package's own popup, generated item listeners, navigation,
// delayed teardown and text editing code in a world-space canvas.
public sealed class FocusTrial : PackageTrial
{
    public RectTransform panel;
    public Sprite sprite;
    TMP_Dropdown menu;
    TMP_InputField field;
    int stage=-1,cycles,changes,edits,submits,focuses,ends;
    string committed;
    void Start(){
        try{
            var art=new TMP_DefaultControls.Resources{
                standard=sprite,background=sprite,inputField=sprite,knob=sprite,
                checkmark=sprite,dropdown=sprite,mask=sprite
            };
            menu=TMP_DefaultControls.CreateDropdown(art).GetComponent<TMP_Dropdown>();
            menu.transform.SetParent(panel,false);
            ((RectTransform)menu.transform).anchoredPosition=new Vector2(0,100);
            menu.alphaFadeSpeed=0;
            menu.ClearOptions();
            menu.AddOptions(new List<string>{"Elm","Oak","Cedar","Ash","Linden"});
            menu.onValueChanged.AddListener(_=>++changes);
            field=TMP_DefaultControls.CreateInputField(art).GetComponent<TMP_InputField>();
            field.transform.SetParent(panel,false);
            field.shouldHideSoftKeyboard=true;
            field.onSelect.AddListener(_=>++focuses);
            field.onEndEdit.AddListener(_=>++ends);
            field.onSubmit.AddListener(s=>{++submits;committed=s;});
            field.onValueChanged.AddListener(_=>++edits);
            field.characterLimit=6;
            field.SetTextWithoutNotify("Seed");
            field.ForceLabelUpdate();
        }catch(Exception e){Fail(e);}
    }
    void Fail(Exception e){
#if UNITY_EDITOR
        Debug.LogException(e);
#endif
        failure=stage+" "+e.GetType().Name+" "+e.Message;complete=true;}
    void Key(char value,KeyCode key=KeyCode.None){
        var e=new Event{type=EventType.KeyDown,keyCode=key,character=value};
        field.ProcessEvent(e);
        field.ForceLabelUpdate();
        Record(field.text.Length);
        Record(field.text.Length>0?field.text[field.text.Length-1]:0);
        Record(edits);
    }
    void Update(){
        if(complete)return;
        try{
            var system=EventSystem.current;
            switch(stage){
            case -1:
                // Let newly enabled canvases finish a layout and input pass.
                if(system)stage=0;
                break;
            case 0:
                Canvas.ForceUpdateCanvases();
                menu.OnSubmit(new BaseEventData(system));
                Check(menu.IsExpanded,"open");
                stage++;break;
            case 1:
                var buttons=menu.GetComponentsInChildren<Toggle>();
                Record(buttons.Length);Record(changes);Record(menu.value);
                Check(buttons.Length==5,"five choices");
                Check(system.currentSelectedGameObject==buttons[menu.value].gameObject,"active choice");
                for(int i=0;i<buttons.Length;i++){
                    var button=buttons[i];
                    var caption=button.GetComponentInChildren<TMP_Text>();
                    Check(caption.text==menu.options[i].text,"item");
                    Record(button.isOn?1:0);
                    Record(caption.text.Length);
                    Record(caption.text[0]);
                    Record(button.navigation.selectOnUp==null?0:1);
                    Record(button.navigation.selectOnDown==null?0:1);
                }
                int pick=cycles==0?3:2;
                buttons[pick].OnSubmit(new BaseEventData(system));
                Check(menu.value==pick&&menu.captionText.text==menu.options[pick].text,"pick");
                Record(menu.value);Record(changes);Record(menu.captionText.text.Length);
                stage++;break;
            case 2:
                if(menu.IsExpanded)return;
                Check(menu.GetComponentsInChildren<Toggle>().Length==0,"closed");
                Check(changes==cycles+1,"single event");
                if(++cycles==1){stage=0;break;}
                system.SetSelectedGameObject(field.gameObject);
                stage++;break;
            case 3:
                if(!field.isFocused)return;
                Check(focuses==1&&system.currentSelectedGameObject==field.gameObject,"focus");
                field.MoveTextEnd(false);
                Key('s');stage++;break;
            case 4:Key('1');stage++;break;
            case 5:Key('x');stage++;break;
            case 6:
                Check(field.text=="Seeds1","limit");
                Key('\0',KeyCode.Backspace);
                stage++;break;
            case 7:
                Key('2');stage++;break;
            case 8:
                Check(field.text=="Seeds2","backspace "+field.text);
                field.OnSubmit(new BaseEventData(system));
                system.SetSelectedGameObject(null);
                stage++;break;
            case 9:
                Record(focuses);Record(submits);Record(ends);Record(edits);
                Record(field.isFocused?1:0);Record(field.textComponent.text.Length);
                Check(!field.isFocused&&submits==1&&committed==field.text,"submit");
                Check(ends==1&&edits==4,"edit callbacks");
                Finish();break;
            }
        }catch(Exception e){Fail(e);}
    }
}
