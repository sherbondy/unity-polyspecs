using DG.Tweening;
using UnityEngine;
using UnityEngine.UIElements;

// Run the installed UI Toolkit tween module. Every frame reads the public
// Unity properties, including percent resolution, not the tween's end value.
public sealed class FlightTrial : PackageTrial
{
    VisualElement marker, label, compass, burst, left, right;
    Sequence travel;
    int frame, ends;
    const float Tick=1f/32;

    VisualElement Tile(VisualElement root,string name,int y,Color color)
    {
        var tile=new VisualElement {name=name};
        root.Add(tile);
        var style=tile.style;
        style.position=UnityEngine.UIElements.Position.Absolute;
        style.width=96;
        style.height=32;
        style.left=150;
        style.top=y;
        style.backgroundColor=color;
        return tile;
    }
    void Start()
    {
        try{
            var root=GetComponent<UIDocument>().rootVisualElement;
            marker=Tile(root,"Courier",40,Color.cyan);
            label=Tile(root,"Card",104,Color.green);
            compass=Tile(root,"Needle",174,Color.white);
            burst=Tile(root,"Signal",242,Color.yellow);
            left=Tile(root,"Beacon A",310,Color.blue);
            right=Tile(root,"Beacon B",378,Color.magenta);
            marker.style.translate=new Translate(Length.Percent(25),Length.Percent(50),2);
            label.style.translate=new Vector2(4,-2);
            compass.style.scale=new Vector2(.8f,1.25f);
            compass.style.rotate=new Rotate(Angle.Degrees(-15));
            DOTween.Init(false,true,LogBehaviour.ErrorsOnly);
        }catch(System.Exception e){Fail(e);}
    }
    void Begin()
    {
        Check(marker.style.translate.value.x.unit==LengthUnit.Percent,"inline unit");
        Check(marker.resolvedStyle.translate==new Vector3(24,16,2),"layout");
        Check(compass.resolvedStyle.scale.value==new Vector3(.8f,1.25f,1),"initial scale");
        Check(label.style.rotate.keyword==StyleKeyword.Null,"unassigned rotation");
        Check(label.resolvedStyle.rotate==Rotate.None(),"default rotation");
        travel=DOTween.Sequence().SetUpdate(UpdateType.Manual).SetAutoKill(false);
        travel.Append(marker.DOMove(new Vector3(76,-8,8),.5f).SetEase(Ease.InOutSine));
        travel.Join(label.DOMove(new Vector2(117,7),.5f,true).SetEase(Ease.Linear));
        travel.Join(compass.DOScale(new Vector2(1.8f,.75f),.5f).SetEase(Ease.OutQuad));
        travel.Join(compass.DORotate(105,.5f).SetEase(Ease.Linear));
        travel.Join(burst.DOPunch(new Vector3(30,7,0),.5f,5,.5f));
        travel.Append(marker.DOMoveX(112,.25f).SetEase(Ease.Linear));
        travel.Join(compass.DOScale(1.2f,.5f).SetEase(Ease.InOutSine));
        travel.Append(marker.DOMoveY(20,.25f,true).SetEase(Ease.OutQuad));
        travel.Append(marker.DOMoveZ(-4,.25f).SetEase(Ease.Linear));
        travel.OnComplete(()=>ends++);
        var state=Random.state;
        try{
            Random.InitState(4617);
            left.DOShake(.5f,12,7,40).SetUpdate(UpdateType.Manual).SetEase(Ease.Linear).OnComplete(()=>ends++);
            right.DOShake(.5f,new Vector2(16,5),6,24,true).SetUpdate(UpdateType.Manual).SetEase(Ease.Linear).OnComplete(()=>ends++);
        }finally{Random.state=state;}
    }
    void Measure()
    {
        Position(marker.resolvedStyle.translate);
        Position(label.resolvedStyle.translate);
        Position(compass.resolvedStyle.scale.value);
        Record(compass.resolvedStyle.rotate.angle.ToDegrees());
        Position(burst.resolvedStyle.translate);
        Position(left.resolvedStyle.translate);
        Position(right.resolvedStyle.translate);
        var rect=compass.worldBound;
        Record(rect.x);Record(rect.y);Record(rect.width);Record(rect.height);
        Record(ends);
        Check(rect.width>0&&rect.height>0,"transform bounds");
        Check(label.resolvedStyle.translate.x==Mathf.Round(label.resolvedStyle.translate.x),"snapping");
    }
    void Update()
    {
        if(complete)return;
        try{
            if(++frame<3)return;
            if(frame==3)Begin();
            Measure();
            if(frame==51){
                Check(ends==3,"completion");
                Check(marker.resolvedStyle.translate==new Vector3(112,20,-4),"move");
                Check(label.resolvedStyle.translate==new Vector3(117,7,0),"label");
                Check(burst.resolvedStyle.translate==Vector3.zero,"punch");
                Check(left.resolvedStyle.translate==Vector3.zero&&right.resolvedStyle.translate==Vector3.zero,"shake");
                travel.Rewind();
            }
            if(frame==52){
                Check(marker.resolvedStyle.translate==new Vector3(24,16,2),"rewind");
                Check(compass.resolvedStyle.rotate.angle.ToDegrees()==-15,"rotation rewind");
                travel.Kill();
                Finish();
                return;
            }
            DOTween.ManualUpdate(Tick,Tick);
        }catch(System.Exception e){Fail(e);}
    }
    void Fail(System.Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
}
