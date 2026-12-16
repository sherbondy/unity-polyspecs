using System;
using UnityEngine;
using UnityEngine.UI;

// Runtime components have no serialized RectTransforms or measured sizes.
// All interface calls below must dispatch to the supplied C# implementations.
public sealed class RequestedSize : MonoBehaviour, ILayoutElement, ILayoutIgnorer
{
    public int rank,id;
    public float min,desired,grow;
    public bool skip;
    public LayoutTrial owner;
    bool ILayoutIgnorer.ignoreLayout=>skip;
    int ILayoutElement.layoutPriority=>rank;
    float ILayoutElement.minWidth=>min;
    float ILayoutElement.preferredWidth=>desired;
    float ILayoutElement.flexibleWidth=>grow;
    float ILayoutElement.minHeight=>12;
    float ILayoutElement.preferredHeight=>GetComponent<RectTransform>().rect.width/2;
    float ILayoutElement.flexibleHeight=>0;
    void ILayoutElement.CalculateLayoutInputHorizontal()=>owner.Record(100+id);
    void ILayoutElement.CalculateLayoutInputVertical()=>owner.Record(300+id);
}

public sealed class SizingPass : MonoBehaviour, ILayoutSelfController
{
    public LayoutTrial owner;
    void ILayoutController.SetLayoutHorizontal(){
        owner.Record(200);
        GetComponent<RectTransform>().SetSizeWithCurrentAnchors(RectTransform.Axis.Horizontal,260);
    }
    void ILayoutController.SetLayoutVertical()=>owner.Record(400);
}

public sealed class ChildPass : MonoBehaviour, ILayoutGroup
{
    public LayoutTrial owner;
    void ILayoutController.SetLayoutHorizontal(){
        owner.Record(201);
        for(int i=0;i<transform.childCount;i++){
            var r=(RectTransform)transform.GetChild(i);
            r.SetSizeWithCurrentAnchors(RectTransform.Axis.Horizontal,LayoutUtility.GetPreferredWidth(r)+4);
        }
    }
    void ILayoutController.SetLayoutVertical(){
        owner.Record(401);
        for(int i=0;i<transform.childCount;i++){
            var r=(RectTransform)transform.GetChild(i);
            r.SetSizeWithCurrentAnchors(RectTransform.Axis.Vertical,LayoutUtility.GetPreferredHeight(r)+2);
        }
    }
}

public sealed class LayoutTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[1024];
    public int[] widths;
    bool capture;
    public static void Populate(LayoutTrial t)
    {
        t.widths=new int[65539];
        for(int i=0;i<t.widths.Length;i++)t.widths[i]=17+(i*7)%83;
    }
    public void Record(int value){if(capture)Add(value);}
    void Check(bool ok,string reason){
        if(!ok)throw new Exception(reason);
        checks++;
    }
    void Add(float v)=>samples[count++]=v;
    void Read(RectTransform r){
        var p=r.anchoredPosition;
        Add(p.x);Add(p.y);Add(r.rect.width);Add(r.rect.height);
        for(int i=0;i<2;i++){
            Add(LayoutUtility.GetMinSize(r,i));
            Add(LayoutUtility.GetPreferredSize(r,i));
            Add(LayoutUtility.GetFlexibleSize(r,i));
        }
    }
    static RectTransform Child(Transform parent,string name)
    {
        var go=new GameObject(name,typeof(RectTransform));
        var r=go.GetComponent<RectTransform>();
        r.SetParent(parent,false);
        r.anchoredPosition=Vector2.zero;
        r.sizeDelta=new Vector2(320,130);
        return r;
    }
    RequestedSize Size(RectTransform r,int id,int rank,float desired)
    {
        var x=r.gameObject.AddComponent<RequestedSize>();
        x.owner=this;x.id=id;x.rank=rank;x.min=10;x.desired=desired;
        return x;
    }
    void Custom(RectTransform board)
    {
        var parent=Child(board,"Custom");
        parent.gameObject.AddComponent<ChildPass>().owner=this;
        // The self controller is deliberately added second.
        parent.gameObject.AddComponent<SizingPass>().owner=this;
        var a=Child(parent,"A");var b=Child(parent,"B");
        var left=Size(a,1,1,56);
        var right=Size(b,2,2,80);
        Check(a.GetComponent<ILayoutElement>()==left,"explicit query");
        Check(parent.GetComponents<ILayoutController>().Length==2,"controllers");
        capture=true;
        int start=count;
        LayoutRebuilder.ForceRebuildLayoutImmediate(parent);
        capture=false;
        Check(count==start+8,"callbacks");
        Check(samples[start]==101&&samples[start+1]==102&&samples[start+2]==200&&samples[start+3]==201,"sibling and self order");
        Check(samples[start+4]==301&&samples[start+5]==302&&samples[start+6]==400&&samples[start+7]==401,"vertical order");
        Check(a.rect.width==60&&a.rect.height==32&&b.rect.width==84&&b.rect.height==44,"computed sizes");
        Read(parent);Read(a);Read(b);
        var e=a.gameObject.AddComponent<LayoutElement>();
        e.layoutPriority=3;e.preferredWidth=34;e.minHeight=-1;
        var preferred=LayoutUtility.GetLayoutProperty(a,v=>v.preferredWidth,99,out var chosen);
        Check(chosen==e&&preferred==34,"priority");
        Check(LayoutUtility.GetMinHeight(a)==12,"fallback");
        Add(preferred);
        e.layoutPriority=1;
        preferred=LayoutUtility.GetLayoutProperty(a,v=>v.preferredWidth,99,out chosen);
        Check(chosen==left&&preferred==56,"maximum at equal priority");
        e.preferredWidth=56;
        LayoutUtility.GetLayoutProperty(a,v=>v.preferredWidth,99,out chosen);
        Check(chosen==left,"stable equal priority");
        left.enabled=false;Read(a);
        Check(LayoutUtility.GetLayoutProperty(a,v=>v.minHeight,-7,out chosen)==-7&&chosen==null,"disabled");
        Check(LayoutUtility.GetLayoutProperty(null,v=>v.minHeight,-7,out chosen)==0&&chosen==null,"missing");
        left.enabled=true;
        e.preferredWidth=-1;
        left.desired=94;
        b.SetAsFirstSibling();
        start=count;capture=true;
        LayoutRebuilder.ForceRebuildLayoutImmediate(parent);
        capture=false;
        Check(samples[start]==102&&samples[start+1]==101,"reordered");
        Read(a);Read(b);
        Check(a.rect.width==98&&a.rect.height==51,"reflow");
        right.min=110;
        Check(LayoutUtility.GetPreferredWidth(b)==110,"preferred at least minimum");
        Read(b);
    }
    void BuiltIn(RectTransform board)
    {
        var row=Child(board,"Row");
        var group=row.gameObject.AddComponent<HorizontalLayoutGroup>();
        group.padding=new RectOffset(8,12,3,5);group.spacing=5;
        group.childForceExpandWidth=false;group.childForceExpandHeight=false;
        group.childControlWidth=group.childControlHeight=true;
        group.childAlignment=TextAnchor.MiddleCenter;
        var a=Child(row,"First");var b=Child(row,"Second");var c=Child(row,"Third");
        var left=Size(a,1,1,widths[65535]);
        var mid=Size(b,2,1,widths[65536]);
        var end=Size(c,3,1,widths[65537]);
        var hidden=c.gameObject.AddComponent<LayoutElement>();
        hidden.ignoreLayout=true;
        var fit=row.gameObject.AddComponent<ContentSizeFitter>();
        fit.horizontalFit=ContentSizeFitter.FitMode.PreferredSize;
        fit.verticalFit=ContentSizeFitter.FitMode.PreferredSize;
        for(int i=0;i<6;i++){
            if(i==1){group.reverseArrangement=true;left.desired+=24;}
            if(i==2)end.skip=true;
            if(i==3){mid.skip=true;end.skip=false;}
            if(i==4){mid.skip=false;fit.horizontalFit=ContentSizeFitter.FitMode.Unconstrained;row.sizeDelta=new Vector2(311,155);mid.grow=1;}
            if(i==5){group.childScaleWidth=true;a.localScale=new Vector3(2,1,1);group.childAlignment=TextAnchor.LowerRight;}
            LayoutRebuilder.ForceRebuildLayoutImmediate(row);
            Read(row);Read(a);Read(b);Read(c);
            Check(a.rect.width==left.desired,"width");
            Check(a.rect.height==Mathf.Max(12,left.desired/2),"height with minimum");
            if(i==0)Check(c.rect.width==end.desired,"ignorer precedence");
            if(i==2)Check(row.rect.width==left.desired+mid.desired+25,"ignore");
            if(i>=4)Check(row.rect.width==311,"flexible");
        }
        var grid=Child(board,"Grid");
        var table=grid.gameObject.AddComponent<GridLayoutGroup>();
        table.cellSize=new Vector2(35,25);table.spacing=new Vector2(2,3);
        table.constraint=GridLayoutGroup.Constraint.FixedColumnCount;table.constraintCount=2;
        for(int i=0;i<5;i++)Child(grid,"Tile"+i);
        LayoutRebuilder.ForceRebuildLayoutImmediate(grid);
        Read(grid);
        for(int i=0;i<5;i++)Read((RectTransform)grid.GetChild(i));
        Check(LayoutUtility.GetPreferredHeight(grid)==81,"grid");
        var inset=Child(board,"Inset");
        var aspect=inset.gameObject.AddComponent<AspectRatioFitter>();
        aspect.aspectRatio=2;aspect.aspectMode=AspectRatioFitter.AspectMode.WidthControlsHeight;
        LayoutRebuilder.ForceRebuildLayoutImmediate(inset);
        Check(aspect.IsComponentValidOnObject()&&aspect.IsAspectModeValid(),"aspect");
        Read(inset);
        Check(inset.rect.height==inset.rect.width/2,"aspect ratio");
        var column=Child(board,"Column");
        var vertical=column.gameObject.AddComponent<VerticalLayoutGroup>();
        vertical.childControlHeight=vertical.childControlWidth=true;
        vertical.childForceExpandHeight=false;vertical.childForceExpandWidth=false;
        vertical.spacing=4;
        var top=Child(column,"Top");var bottom=Child(column,"Bottom");
        var label=Size(top,4,1,70);Size(bottom,5,1,90);
        LayoutRebuilder.ForceRebuildLayoutImmediate(column);
        Read(column);Read(top);Read(bottom);
        label.desired=86;
        LayoutRebuilder.MarkLayoutForRebuild(top);
        Canvas.ForceUpdateCanvases();
        Read(column);Read(top);Read(bottom);
        Check(top.rect.height==43,"queued reflow");
    }
    void Start()
    {
        try{
            Check(widths.Length==65539,"dense field length");
            for(int i=65530;i<widths.Length;i++){
                Add(widths[i]);
                Check(widths[i]==17+(i*7)%83,"dense field contents");
            }
            var board=Child(transform,"Board");
            board.gameObject.AddComponent<Canvas>().renderMode=RenderMode.WorldSpace;
            Custom(board);
            BuiltIn(board);
            complete=true;
        }catch(Exception ex){failure=ex.Message;}
    }
}
