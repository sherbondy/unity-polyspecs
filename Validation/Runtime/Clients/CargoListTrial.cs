using System;
using UnityEngine;
using Unity.Properties;
using UnityEngine.UIElements;

public sealed class CargoListTrial : HallTrial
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


    public sealed class Order {
        [CreateProperty] public int Crates {get;set;}
        [CreateProperty] public string Label {get;set;}
        [CreateProperty] public string Dock=>Label+" Bay";
    }
    public sealed class Manifest {
        [CreateProperty] public Order Current {get;set;}
    }
    const string Group="dev.polyspecs.dispatch";
    Manifest book,standby;
    VisualElement card;
    Label summary;
    TextField quantity;
    DataBinding readout,field;
    ConverterGroup units;
    int ticks;
    static string Pack(ref int n)=>n.ToString()+" crates";
    static string Format(ref int n)=>n.ToString();
    static int Parse(ref string text)=>int.TryParse(text,out var n)?n:0;
    void Build(){
        var root=screen.rootVisualElement;
        book=new Manifest{Current=new Order{Crates=5,Label="Wind"}};
        standby=new Manifest{Current=new Order{Crates=9,Label="Surf"}};
        root.dataSource=book;
        card=new VisualElement{name="Dock",dataSourcePath=new PropertyPath("Current")};
        Pin(card,18,18,350,180);
        root.Add(card);
        summary=new Label{name="Cargo"};quantity=new TextField("Amount");
        Pin(summary,18,19,190,48);Pin(quantity,18,76,210,38);
        card.Add(summary);card.Add(quantity);
        units=new ConverterGroup(Group,"Labels","Cargo counters");
        int sample=8;
        Check(!units.TryConvert(ref sample,out string before));
        units.AddConverter<int,string>(Pack);
        ConverterGroups.RegisterConverterGroup(units);
        Check(ConverterGroups.TryGetConverterGroup(Group,out var lookup));
        Check(lookup.TryConvert(ref sample,out string formatted)&&formatted=="8 crates");
        readout=new DataBinding{dataSourcePath=new PropertyPath("Crates"),bindingMode=BindingMode.ToTarget};
        readout.ApplyConverterGroupToUI(lookup);
        summary.SetBinding("text",readout);
        field=new DataBinding{dataSourcePath=new PropertyPath("Crates"),bindingMode=BindingMode.TwoWay};
        field.sourceToUiConverters.AddConverter<int,string>(Format);
        field.uiToSourceConverters.AddConverter<string,int>(Parse);
        quantity.SetBinding("value",field);
    }
    void Inspect(){
        var status=summary.GetHierarchicalDataSourceContext();
        Add(status.dataSource==book);Add(status.dataSourcePath.ToString()=="Current");
        Add(quantity.parent==card);Add(field.dataSource==null);
        Add(summary.text=="5 crates");Add(summary.text=="8 crates");
        Add(summary.text=="9 crates");Add(summary.text=="14 crates");
        Add(quantity.value=="5");Add(quantity.value=="8");Add(quantity.value=="9");Add(quantity.value=="14");
        Add(book.Current.Crates);Add(standby.Current.Crates);
        Add(book.Current.Label=="8 crates");
        Add(summary.TryGetLastBindingToUIResult("text",out var result));Add((int)result.status);
        Add(quantity.HasBinding("value"));Add(readout.dataSource==book.Current);
        Check(card.Contains(summary)&&card.Contains(quantity));
    }
    void CheckPaths(){
        var route=new PropertyPath("Current.Label");
        var property=PropertyContainer.GetProperty(ref book,route);
        Check(property.Name=="Label"&&!property.IsReadOnly);
        Check(units.TrySetValue(ref book,route,8,out var code)&&book.Current.Label=="8 crates");
        Add((int)code);
        route=new PropertyPath("Current.Dock");
        Check(PropertyContainer.TryGetProperty(ref book,route,out var dock,out code)&&dock.IsReadOnly);
        Check(!units.TrySetValue(ref book,route,7,out code));
        Add((int)code);
        route=new PropertyPath("Current.Crates");
        Check(ConverterGroups.TrySetValueGlobal(ref book,route,14,out code));
        Add((int)code);
        route=new PropertyPath("Current.Missing");
        Check(!PropertyContainer.TryGetProperty(ref book,route,out var missing,out code));
        Check(missing==null);
        Add((int)code);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(!unitsReady){Build();unitsReady=true;return;}
            if(++ticks<5)return;
            ticks=0;Inspect();
            switch(phase){
                case 0:
                    Check(summary.text=="5 crates"&&quantity.value=="5");
                    quantity.value="8";break;
                case 1:
                    Check(book.Current.Crates==8&&summary.text=="8 crates");
                    CheckPaths();break;
                case 2:
                    Check(summary.text=="14 crates"&&quantity.value=="14");
                    screen.rootVisualElement.dataSource=standby;
                    break;
                case 3:
                    Check(summary.text=="9 crates"&&quantity.value=="9");
                    readout.dataSource=book.Current;
                    readout.MarkDirty();break;
                case 4:
                    Check(summary.text=="14 crates"&&quantity.value=="9");
                    summary.ClearBindings();quantity.ClearBindings();
                    book.Current.Crates=0;standby.Current.Crates=1;break;
                default:
                    Check(summary.text=="14 crates"&&quantity.value=="9");
                    Check(!summary.HasBinding("text")&&!quantity.HasBinding("value"));
                    Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
    bool unitsReady;
}
