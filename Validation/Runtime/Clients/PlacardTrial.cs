using System;
using UnityEngine;
using UnityEngine.UI;

// A legacy scoreboard resizes its header, advances the timer and switches
// between an expanded score and a compact banner in the same round.
public sealed class PlacardTrial : HallTrial
{
    public HorizontalLayoutGroup row;
    public AspectRatioFitter icon;
    public Text title,clock;
    public Font face;
    int wait;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera lens){
        var board=new GameObject("Canvas",typeof(RectTransform),typeof(Canvas)).GetComponent<Canvas>();
        board.renderMode=RenderMode.WorldSpace;
        board.worldCamera=lens;
        board.transform.localScale=Vector3.one/80;
        ((RectTransform)board.transform).sizeDelta=new Vector2(720,320);
        var group=new GameObject("Score",typeof(RectTransform),typeof(HorizontalLayoutGroup));
        group.transform.SetParent(board.transform,false);
        row=group.GetComponent<HorizontalLayoutGroup>();
        ((RectTransform)group.transform).sizeDelta=new Vector2(500,56);
        row.childAlignment=TextAnchor.MiddleCenter;
        row.childControlHeight=false;
        row.childControlWidth=false;
        row.childForceExpandHeight=false;
        row.childForceExpandWidth=false;
        var badge=new GameObject("League",typeof(RectTransform),typeof(Image),typeof(AspectRatioFitter));
        badge.transform.SetParent(row.transform,false);
        ((RectTransform)badge.transform).sizeDelta=new Vector2(48,48);
        icon=badge.GetComponent<AspectRatioFitter>();
        icon.aspectMode=AspectRatioFitter.AspectMode.WidthControlsHeight;
        face=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        title=Label("Board",184);
        clock=Label("Timer",112);
        title.text="Final";
        clock.text="01:24";
    }
    Text Label(string name,int width){
        var field=new GameObject(name,typeof(RectTransform),typeof(Text)).GetComponent<Text>();
        field.transform.SetParent(row.transform,false);
        field.rectTransform.sizeDelta=new Vector2(width,40);
        field.font=face;
        field.alignment=TextAnchor.MiddleCenter;
        field.fontSize=18;
        return field;
    }
#endif
    void Observe(Text label){
        var r=label.rectTransform;
        r.ForceUpdateRectTransforms();
        Add(r.anchoredPosition);Add(r.rect.size);
        Add(label.font==face);Add(label.fontSize);Add(label.resizeTextForBestFit);
        Add((int)label.horizontalOverflow);Add((int)label.verticalOverflow);
        Add(label.preferredWidth);Add(label.preferredHeight);
        Check(label.preferredWidth>1&&label.preferredHeight>1);
        Check(label.font==face&&label.IsActive());
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(++wait<5)return;
            wait=0;
            Canvas.ForceUpdateCanvases();
            Observe(title);Observe(clock);
            var badge=(RectTransform)icon.transform;
            Add(icon.aspectRatio);Add(badge.rect.size);
            Add(row.spacing);Add(row.padding.left);Add(row.padding.right);
            Check(Mathf.Abs(badge.rect.width-icon.aspectRatio*badge.rect.height)<.01f);
            switch(phase){
                case 0:
                    face.RequestCharactersInTexture("Round 9",20,FontStyle.Normal);
                    var ok=face.GetCharacterInfo('9',out CharacterInfo digit,20);
                    Check(ok&&digit.advance>0&&face.material);
                    Add(digit.advance);Add(face.dynamic);
                    row.padding=new RectOffset(5,7,2,2);row.spacing=9;
                    icon.aspectRatio=2;
                    title.text="Round 9";title.fontSize=20;
                    title.horizontalOverflow=HorizontalWrapMode.Overflow;
                    clock.text="01:23";clock.fontSize=24;
                    break;
                case 1:
                    title.rectTransform.sizeDelta=new Vector2(90,40);
                    title.horizontalOverflow=HorizontalWrapMode.Wrap;
                    title.verticalOverflow=VerticalWrapMode.Overflow;
                    title.text="Round 9\nFinal";
                    clock.text="00:01";
                    break;
                case 2:
                    row.spacing=2;
                    icon.aspectRatio=1.5f;
                    title.resizeTextMinSize=12;
                    title.resizeTextMaxSize=20;
                    title.resizeTextForBestFit=true;
                    title.verticalOverflow=VerticalWrapMode.Truncate;
                    title.text="Final";
                    clock.text="00:00";
                    break;
                case 3:
                    title.fontSize=16;
                    title.resizeTextForBestFit=false;
                    title.text="Win";
                    clock.text="+ 125";
                    icon.aspectRatio=1;
                    break;
                default:
                    // Only the public shape of the runtime object is portable.
                    // No installed fonts or OS-specific glyph widths are assumed.
                    var game=Font.CreateDynamicFontFromOSFont(new[]{"Arial","Helvetica"},20);
                    Check(game&&game.dynamic&&game.fontSize==20);
                    Add(game.dynamic);Add(game.fontSize);Add(game!=face);
                    Destroy(game);
                    Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
