using System;
using UnityEngine;
using UnityEngine.UIElements;

// Change a ready screen through the same three C# entry points a view,
// presenter and pooled view factory use. Collect the notification order
// independently of the visual bounds and focus history.
public sealed class DashboardTrial : HallTrial
{
    public UIDocument screen;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var panel=ScriptableObject.CreateInstance<PanelSettings>();
        panel.scaleMode=PanelScaleMode.ConstantPixelSize;
        panel.referenceResolution=new Vector2Int(960,540);
        UnityEditor.AssetDatabase.CreateAsset(panel,assets+"/Panel.asset");
        gameObject.SetActive(false);
        screen=gameObject.AddComponent<UIDocument>();
        screen.panelSettings=panel;
        gameObject.SetActive(true);
    }
#endif
    static void Pin(VisualElement e,int x,int y,int w,int h){
        e.style.position=Position.Absolute;
        e.style.left=x;e.style.top=y;e.style.width=w;e.style.height=h;
    }

    VisualElement card;
    Label heading;
    Button ready,back;
    TextElement countLabel;
    Slider energy;
    Toggle music;
    TextField callsign;
    int ticks,notifications,letters,energyChanges,toggles,edits,clicks;
    int sequence;
    void Changed(ChangeEvent<string> e){
        notifications++;
        sequence=sequence*7+(e.target==heading?1:e.target==ready?2:e.target==countLabel?3:4);
        letters+=e.previousValue.Length+10*e.newValue.Length;
    }
    void Meter(ChangeEvent<float> e){energyChanges++;}
    void Sound(ChangeEvent<bool> e){toggles++;}
    void Edit(ChangeEvent<string> e){edits++;}
    void Fire(){clicks++;}
    void Build(){
        var root=screen.rootVisualElement;
        card=new VisualElement{name="Lobby"};
        card.style.backgroundColor=new Color(.04f,.07f,.14f);
        Pin(card,12,18,340,340);
        root.Add(card);
        heading=new Label("Solo");
        heading.style.fontSize=24;
        heading.style.unityFontStyleAndWeight=FontStyle.Bold;
        heading.style.whiteSpace=WhiteSpace.NoWrap;
        Pin(heading,12,10,186,42);
        countLabel=new TextElement{text="0/2"};
        Pin(countLabel,224,10,88,42);
        callsign=new TextField("Player");
        callsign.SetValueWithoutNotify("Sky");
        Pin(callsign,12,60,302,36);
        callsign.textEdition.placeholder="Pilot name";
        callsign.textEdition.hidePlaceholderOnFocus=true;
        energy=new Slider("Energy",0,10);
        energy.SetValueWithoutNotify(5);
        Pin(energy,12,115,302,40);
        music=new Toggle("Sound"){text="On"};
        music.SetValueWithoutNotify(true);
        Pin(music,12,165,302,42);
        ready=new Button{text="Ready",tooltip="Join the game"};
        back=new Button{text="Back"};
        Pin(ready,12,238,160,54);
        Pin(back,190,238,126,54);
        card.Add(heading);card.Add(countLabel);card.Add(callsign);card.Add(energy);
        card.Add(music);card.Add(ready);card.Add(back);
        ready.clicked+=Fire;
        heading.RegisterValueChangedCallback(Changed);
        ready.RegisterValueChangedCallback(Changed);
        countLabel.RegisterValueChangedCallback(Changed);
        energy.RegisterValueChangedCallback(Meter);
        music.RegisterValueChangedCallback(Sound);
        callsign.RegisterValueChangedCallback(Edit);
        back.Focus();
    }
    void Read(TextElement v){
        var field=(INotifyValueChanged<string>)v;
        Add(field.value.Length);
        if(v!=ready)Check(field.value==v.text);
        Add(v.text.Length);
        Add(v.enabledInHierarchy);
        Add(v.layout.x);Add(v.layout.width);
        var style=v.resolvedStyle;
        Add(style.marginLeft);Add(style.marginTop);Add(style.marginRight);Add(style.marginBottom);
        Add(style.paddingLeft);Add(style.paddingTop);Add(style.paddingRight);Add(style.paddingBottom);
        Add(style.borderLeftWidth);Add(style.borderTopWidth);
        Add(style.fontSize);Add(style.color);Add(style.backgroundColor);
        Add(v.contentRect.position);Add(v.contentRect.size);
    }
    void Capture(){
        Add(notifications);Add(sequence);Add(letters);Add(energyChanges);Add(toggles);Add(edits);Add(clicks);
        Read(heading);Read(ready);Read(countLabel);
        Add(card.focusController.focusedElement==ready);
        Add(card.focusController.focusedElement==back);
        Add(energy.value);Add(music.value);Add(callsign.value.Length);
        Add(ready.enabledSelf);Add(ready.text.Length);
        Add(heading.resolvedStyle.fontSize);
        Add(card.contentRect.width);
        Add(card.ClassListContains("joined"));
        Add(card.resolvedStyle.opacity);
        Add(callsign.isReadOnly);
        int n=0;
        foreach(var child in card.Children())if(child.hierarchy.parent==card)n++;
        Check(n==7);Add(n);
    }
    void EditThroughInterface(){
        INotifyValueChanged<string> name=heading,action=ready,occupied=countLabel;
        name.SetValueWithoutNotify("Co-op");
        action.SetValueWithoutNotify("Play");
        occupied.SetValueWithoutNotify("1/2");
        Check(notifications==0);
        name.value="Squad";
        action.value="Join";
        occupied.value="2/2";
        Check(heading.text=="Squad"&&ready.text=="Ready"&&countLabel.text=="2/2");
        Check(action.value=="Join");
        Add(ready.text.Length);Add(action.value.Length);
        ready.text="Join";
        heading.text="Squad";
        Check(notifications==3);
        ready.Focus();
        card.EnableInClassList("joined",true);
        energy.highValue=12;
        energy.value=9;
        music.value=false;
        music.text="Off";
        callsign.value="River";
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(ticks++==0){Build();return;}
            if(ticks%3!=0)return;
            Capture();
            switch(phase){
                case 0:
                    EditThroughInterface();
                    break;
                case 1:
                    for(int k=0;k<8;k++){ready.SetEnabled(true);ready.enabledSelf=true;}
                    ready.text="Leave";
                    heading.text="Party";
                    countLabel.text="0/2";
                    Check(notifications==6);
                    energy.SetValueWithoutNotify(7);
                    music.SetValueWithoutNotify(true);
                    callsign.isReadOnly=true;
                    break;
                case 2:
                    card.SetEnabled(false);
                    ready.enabledSelf=false;
                    card.style.opacity=.5f;
                    Check(!ready.enabledInHierarchy);
                    Check(energyChanges==1&&edits==1&&toggles==1);
                    break;
                case 3:
                    card.SetEnabled(true);
                    Check(!ready.enabledInHierarchy);
                    heading.UnregisterValueChangedCallback(Changed);
                    heading.text="Waiting";
                    ready.clicked-=Fire;
                    card.EnableInClassList("joined",false);
                    break;
                case 4:
                    ready.enabledSelf=true;
                    back.Focus();
                    card.style.opacity=1;
                    ((INotifyValueChanged<string>)ready).SetValueWithoutNotify("Next");
                    ready.text="Retry";
                    break;
                case 5:
                    Check(notifications==7&&ready.text=="Retry"&&heading.text=="Waiting");
                    Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
