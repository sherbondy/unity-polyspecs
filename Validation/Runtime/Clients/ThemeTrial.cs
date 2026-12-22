using System;
using UnityEngine;
using Unity.Properties;
using UnityEngine.UIElements;

public sealed class ThemeTrial : HallTrial
{
    public UIDocument screen;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var panel=ScriptableObject.CreateInstance<PanelSettings>();
        panel.scaleMode=PanelScaleMode.ConstantPixelSize;
        panel.referenceResolution=new Vector2Int(960,540);
        UnityEditor.AssetDatabase.CreateAsset(panel,assets+"/Panel.asset");
        var path=assets+"/Board.uss";
        System.IO.File.WriteAllText(path,@"
            .score { --hot: #00ff00; --cost: 3; padding-top: 4px; padding-bottom: 6px;
              border-top-width: 2px; border-right-width: 3px; border-bottom-width: 4px; border-left-width: 5px;
              border-left-color: #00ffff; border-radius: 9px; }
            .score.emergency { --hot: #ff0000; --cost: 8; padding-top: 8px; border-radius: 14px; }
            .score .reveal { opacity: 0.75; }
            .score.emergency .reveal { opacity: 1; }
        ");
        UnityEditor.AssetDatabase.ImportAsset(path,UnityEditor.ImportAssetOptions.ForceSynchronousImport);
        theme=UnityEditor.AssetDatabase.LoadAssetAtPath<StyleSheet>(path);
        if(!theme)throw new InvalidOperationException("Style sheet missing");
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


    public StyleSheet theme;
    public sealed class Shield { [CreateProperty] public int Power {get;set;} }
    Shield stats;
    VisualElement card,hint,meter;
    Label caption;
    int ticks;
    static StyleEnum<Visibility> Visible(ref int n)=>n>0?Visibility.Visible:Visibility.Hidden;
    static StyleEnum<DisplayStyle> Present(ref int n)=>n<5?DisplayStyle.Flex:DisplayStyle.None;
    static StyleLength Span(ref int n)=>n*20f;
    static StyleColor Hue(ref int n)=>n>=5?Color.green:Color.red;
    static void Link(VisualElement e,string key){
        var source=new DataBinding{bindingMode=BindingMode.ToTarget,dataSourcePath=new PropertyPath("Power")};
        source.sourceToUiConverters.AddConverter<int,StyleEnum<Visibility>>(Visible);
        source.sourceToUiConverters.AddConverter<int,StyleEnum<DisplayStyle>>(Present);
        source.sourceToUiConverters.AddConverter<int,StyleLength>(Span);
        source.sourceToUiConverters.AddConverter<int,StyleColor>(Hue);
        e.SetBinding("style."+key,source);
    }
    void Build(){
        var root=screen.rootVisualElement;
        root.styleSheets.Add(theme);
        stats=new Shield{Power=8};
        root.dataSource=stats;
        card=new VisualElement{name="Shield",tooltip="Reserve"};
        Pin(card,10,18,290,190);
        card.AddToClassList("score");
        root.Add(card);
        caption=new Label("Shield");Pin(caption,12,12,166,34);
        caption.AddToClassList("reveal");card.Add(caption);
        meter=new VisualElement{name="Bar"};
        Pin(meter,12,55,120,16);card.Add(meter);
        hint=new Label("Charge");Pin(hint,12,92,220,34);card.Add(hint);
        Link(meter,"width");Link(meter,"backgroundColor");
        Link(hint,"display");Link(hint,"visibility");
        card.style.alignItems=Align.Center;
        card.style.justifyContent=Justify.Center;
        caption.style.fontSize=18;
        caption.style.unityFontStyleAndWeight=FontStyle.Bold;
        caption.style.unityTextAlign=TextAnchor.MiddleLeft;
        caption.style.whiteSpace=WhiteSpace.NoWrap;
    }
    void Inspect(){
        Check(screen.rootVisualElement.styleSheets.Contains(theme));
        var css=card.customStyle;
        Check(css.TryGetValue(new CustomStyleProperty<Color>("--hot"),out var hot));
        Check(css.TryGetValue(new CustomStyleProperty<int>("--cost"),out var cost));
        var style=card.resolvedStyle;
        Add(hot);Add(cost);
        Add(card.tooltip=="Reserve");Add(card.ClassListContains("emergency"));
        Add(style.paddingTop);Add(style.paddingBottom);Add(style.borderLeftColor);
        Add(style.borderLeftWidth);Add(style.borderTopWidth);Add(style.borderRightWidth);Add(style.borderBottomWidth);
        Add(style.borderTopLeftRadius);Add(style.borderTopRightRadius);
        Add(style.borderBottomLeftRadius);Add(style.borderBottomRightRadius);
        Add(caption.resolvedStyle.opacity);Add(stats.Power);
        Add(meter.resolvedStyle.width);Add(meter.resolvedStyle.height);Add(meter.resolvedStyle.backgroundColor);
        Add((int)hint.resolvedStyle.display);Add((int)hint.resolvedStyle.visibility);
        Check(Mathf.Abs(meter.resolvedStyle.width-20*stats.Power)<.01f);
        Check(hint.style.visibility.value==(stats.Power>0?Visibility.Visible:Visibility.Hidden));
        Check(hint.style.display.value==(stats.Power<5?DisplayStyle.Flex:DisplayStyle.None));
        Check(card.ClassListContains("emergency")?hot.r>.99f&&cost==8:hot.g>.99f&&cost==3);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(card==null){Build();return;}
            if(++ticks<5)return;
            ticks=0;Inspect();
            switch(phase){
                case 0:stats.Power=3;card.EnableInClassList("emergency",true);break;
                case 1:stats.Power=0;break;
                case 2:stats.Power=1;break;
                case 3:stats.Power=6;card.ToggleInClassList("emergency");break;
                case 4:stats.Power=7;card.style.paddingBottom=14;card.style.borderBottomRightRadius=2;break;
                default:Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
