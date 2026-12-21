using System;
using UnityEngine;
using UnityEngine.UIElements;
using Unity.Properties;

// Two heroes share an equipment panel. Changes in the world refresh
// the controls, edits go back to the selected hero, and a closed panel
// must never retain a subscription to its previous owner.
public sealed class StashTrial : HallTrial
{
    public sealed class Loadout : INotifyBindablePropertyChanged,IDataSourceViewHashProvider
    {
        public event EventHandler<BindablePropertyChangedEventArgs> propertyChanged;
        long version;
        public long GetViewHashCode()=>version;
        int power;
        string title;
        bool charged;
        void Invalidate(string key){
            version++;
            propertyChanged?.Invoke(this,new BindablePropertyChangedEventArgs(key));
        }
        [CreateProperty] public int Power {
            get=>power;
            set{if(power!=value){power=value;Invalidate(nameof(Power));}}
        }
        [CreateProperty] public string Title {
            get=>title;
            set{if(title!=value){title=value;Invalidate(nameof(Title));}}
        }
        [CreateProperty] public bool Charged {
            get=>charged;
            set{if(charged!=value){charged=value;Invalidate(nameof(Charged));}}
        }
    }
    public UIDocument screen;
    Loadout one,two;
    VisualElement root,card,strip;
    Label nameplate,stat;
    TextField hero;
    Button use;
    SliderInt dial;
    Toggle charged;
    DataBinding driver;
    int tick,edits,changes,sizes,pressed;
    float newWidth,oldWidth;

#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var panel=ScriptableObject.CreateInstance<PanelSettings>();
        panel.scaleMode=PanelScaleMode.ConstantPixelSize;
        panel.referenceResolution=new Vector2Int(960,540);
        UnityEditor.AssetDatabase.CreateAsset(panel,assets+"/Stash.asset");
        gameObject.SetActive(false);
        screen=gameObject.AddComponent<UIDocument>();screen.panelSettings=panel;
        gameObject.SetActive(true);
    }
#endif
    static void Pin(VisualElement e,int x,int y,int w,int h){
        e.style.position=Position.Absolute;
        e.style.left=x;e.style.top=y;e.style.width=w;e.style.height=h;
    }
    static DataBinding Link(string path,BindingMode mode){
        return new DataBinding{dataSourcePath=new PropertyPath(path),bindingMode=mode};
    }
    void Use(){
        pressed++;
        if(dial.value>0)dial.value--;
    }
    void OnEdit(ChangeEvent<int> evt){edits++;}
    void OnSupply(ChangeEvent<bool> evt){changes++;}
    void Resize(GeometryChangedEvent e){
        sizes++;oldWidth=e.oldRect.width;newWidth=e.newRect.width;
    }
    void Build(){
        one=new Loadout{Title="Scout",Power=4,Charged=true};
        two=new Loadout{Title="Pilot",Power=8};
        root=screen.rootVisualElement;
        root.dataSource=one;
        card=new VisualElement{name="Loadout"};
        Pin(card,20,25,360,300);
        card.style.backgroundColor=new Color(.03f,.07f,.12f);
        root.Add(card);
        strip=new VisualElement{name="Ribbon"};
        Pin(strip,16,12,320,42);
        strip.style.backgroundColor=new Color(.2f,.8f,.7f);
        strip.RegisterCallback<GeometryChangedEvent>(Resize);
        card.Add(strip);
        nameplate=new Label{name="Owner"};Pin(nameplate,12,4,168,32);
        stat=new Label{name="Power"};Pin(stat,224,4,64,32);
        strip.Add(nameplate);strip.Add(stat);
        hero=new TextField{name="Hero"};Pin(hero,16,72,250,36);
        dial=new SliderInt(0,12){name="Energy"};Pin(dial,16,128,220,30);
        charged=new Toggle("Charged"){name="Ready"};Pin(charged,16,174,200,34);
        use=new Button{name="Cast",text="Cast"};Pin(use,154,222,150,42);
        card.Add(hero);card.Add(dial);card.Add(charged);card.Add(use);
        use.clicked+=Use;
        dial.RegisterValueChangedCallback(OnEdit);charged.RegisterValueChangedCallback(OnSupply);
        nameplate.SetBinding("text",Link(nameof(Loadout.Title),BindingMode.ToTarget));
        stat.SetBinding("text",Link(nameof(Loadout.Power),BindingMode.ToTarget));
        hero.SetBinding("value",Link(nameof(Loadout.Title),BindingMode.TwoWay));
        driver=Link(nameof(Loadout.Power),BindingMode.TwoWay);
        dial.SetBinding("value",driver);
        charged.SetBinding("value",Link(nameof(Loadout.Charged),BindingMode.TwoWay));
    }
    void Read(){
        Check(use.text=="Cast"&&dial.lowValue==0&&dial.highValue==12);
        Check(nameplate.parent==strip&&card.Q<SliderInt>("Energy")==dial);
        Add(one.Power);Add(two.Power);Add(one.Charged);Add(two.Charged);
        Add(one.Title=="Flare");Add(two.Title=="Nova");
        Add(dial.value);Add(charged.value);
        Add(hero.value=="Scout");Add(hero.value=="Pilot");Add(hero.value=="Flare");Add(hero.value=="Nova");
        Add(nameplate.text==hero.value);Add(stat.text==dial.value.ToString());
        Add(edits);Add(changes);Add(sizes);Add(oldWidth);Add(newWidth);Add(pressed);
        Add(card.ClassListContains("equipped"));Add(strip.style.display==DisplayStyle.None);
        Add(strip.transform.position);Add(strip.contentRect.width);
        Add(card.panel!=null);Add(card.dataSource==two);Add(dial.HasBinding("value"));
        Add(dial.GetBinding("value")==driver);
        Add(driver.bindingMode==BindingMode.TwoWay);
        Add(dial.TryGetLastBindingToUIResult("value",out var status));
        Add((int)status.status);
        Mark();
    }
    void Next(int action){
        switch(action){
            case 0:Build();break;
            case 1:one.Power=7;one.Charged=false;break;
            case 2:dial.value=6;hero.value="Flare";charged.value=true;break;
            case 3:
                card.EnableInClassList("equipped",true);
                strip.transform.position=new Vector3(8,4,0);
                strip.style.width=260;break;
            case 4:use.Focus();Use();break;
            case 5:card.dataSource=two;break;
            case 6:one.Power=1;one.Title="Rest";break;
            case 7:dial.value=9;hero.value="Nova";charged.value=true;break;
            case 8:strip.style.display=DisplayStyle.None;break;
            case 9:strip.style.display=DisplayStyle.Flex;strip.style.width=306;break;
            case 10:card.RemoveFromHierarchy();break;
            case 11:two.Power=3;two.Charged=false;break;
            case 12:root.Add(card);break;
            case 13:dial.ClearBinding("value");dial.value=12;break;
            case 14:dial.SetBinding("value",driver);driver.MarkDirty();break;
            case 15:card.dataSource=null;card.EnableInClassList("equipped",false);break;
            case 16:dial.SetValueWithoutNotify(10);break;
            case 17:one.Power=5;break;
            case 18:
                strip.UnregisterCallback<GeometryChangedEvent>(Resize);strip.style.width=280;
                use.clicked-=Use;dial.UnregisterValueChangedCallback(OnEdit);charged.UnregisterValueChangedCallback(OnSupply);
                dial.ClearBindings();charged.ClearBindings();hero.ClearBindings();stat.ClearBindings();nameplate.ClearBindings();
                break;
            case 19:one.Power=11;one.Title="Lost";charged.value=true;dial.value=7;break;
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(tick%3==0)Next(tick/3);
            if(tick%3==2)Read();
            if(++tick==60){
                Check(!dial.HasBinding("value")&&pressed==1);
                Check(one.Power==11&&two.Power==3);
                Check(dial.value==7&&nameplate.text!="Lost");
                Finish();
            }
        }catch(Exception ex){Fail(ex);}
    }
}
