using System;
using UnityEngine;

// Compare the same live RectTransforms in the Unity player and a signed Lens.
// Coordinates include a noncentral parent pivot and a rotated world canvas.
public sealed class DockyardTrial : MonoBehaviour
{
    public RectTransform frame, card, label;
    public int count, checks, stage;
    public int[] sections=new int[16];
    public float[] samples=new float[2400];
    public bool complete;
    public string failure;
    int own, child, driven;

    void OnRectTransformDimensionsChange()=>own++;
    void OnChildRectTransformDimensionsChange()=>child++;
    void Reapplied(RectTransform r){if(r==card)driven++;}
    void Check(bool ok,string reason){
        checks++;
        if(!ok&&string.IsNullOrEmpty(failure))failure=reason;
    }
    void Note(float v)=>samples[count++]=v;
    void Vec(Vector3 v){Note(v.x);Note(v.y);Note(v.z);}
    void Bounds(Rect r){Note(r.x);Note(r.y);Note(r.width);Note(r.height);}
    void End()=>sections[stage++]=count;

    void Geometry(RectTransform item)
    {
        var box=item.rect;
        Bounds(box);
        Vec(item.localPosition);Vec(item.position);Vec(item.localScale);
        Vec(item.anchoredPosition3D);
        Vec(item.sizeDelta);Vec(item.pivot);
        Vec(item.offsetMin);Vec(item.offsetMax);
        Vec(item.anchorMin);Vec(item.anchorMax);
        Note(item.GetLocalLeft());Note(item.GetLocalRight());
        Note(item.GetLocalTop());Note(item.GetLocalBottom());
        Bounds(item.GetWorldRect());
        Check(Mathf.Abs(item.GetLocalRight()-item.GetLocalLeft()-box.width)<.001f,"horizontal edges");
        Check(Mathf.Abs(item.GetLocalTop()-item.GetLocalBottom()-box.height)<.001f,"vertical edges");
    }
    void ReadCorners()
    {
        var storage=new Vector3[6];
        storage[0]=Vector3.one;storage[5]=-Vector3.one;
        var slice=new Span<Vector3>(storage,1,4);
        Span<Vector3> local=stackalloc Vector3[4];
        card.GetWorldCorners(slice);
        card.GetLocalCorners(local);
        var world=new Vector3[4];
        card.GetWorldCorners(world);
        for(int i=0;i<4;i++){
            Vec(slice[i]);Vec(local[i]);
            Check((slice[i]-world[i]).sqrMagnitude<1e-6f,"array corners");
            Check((slice[i]-card.TransformPoint(local[i])).sqrMagnitude<1e-6f,"transformed corner");
        }
        Check(storage[0]==Vector3.one&&storage[5]==-Vector3.one,"slice boundary");
        Note(frame.Contains(card)?1:0);Note(card.Contains(frame)?1:0);
    }
    void ResetCard()
    {
        frame.sizeDelta=new Vector2(220,140);
        card.localRotation=Quaternion.identity;
        card.localScale=Vector3.one;
        card.SetPivotAndAnchors(new Vector2(.5f,.5f));
        card.sizeDelta=new Vector2(80,30);
        card.anchoredPosition3D=Vector3.zero;
    }
    void Fit(bool strict,bool shrink)
    {
        Note(card.IsCoplanarWith(frame)?1:0);
        var outcome=strict?card.TryFitInsideCoplanarRectTransform(frame,shrink)
            :card.FitInsideCoplanarRectTransform(frame,shrink);
        Note((int)outcome);
        Geometry(card);
    }
    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        try{
            switch(stage){
            case 0:
                ResetCard();
                Geometry(card);ReadCorners();
                card.anchorMin=new Vector2(.1f,.15f);
                card.anchorMax=new Vector2(.8f,.9f);
                card.pivot=new Vector2(.35f,.8f);
                card.offsetMin=new Vector2(9,13);
                card.offsetMax=new Vector2(-4,-11);
                Geometry(card);ReadCorners();
                break;
            case 1:
                for(int i=0;i<2;i++){
                    card.SetLocalLeft(i==0?14:18,i==0);Geometry(card);
                    card.SetLocalRight(i==0?190:195,i==0);Geometry(card);
                    card.SetLocalBottom(i==0?11:16,i==0);Geometry(card);
                    card.SetLocalTop(i==0?120:128,i==0);Geometry(card);
                }
                break;
            case 2:
                card.SetAnchors(new Vector2(.4f,.6f));
                card.sizeDelta=new Vector2(96,52);
                card.localRotation=Quaternion.Euler(0,0,21);
                card.localScale=new Vector3(1.25f,.75f,1);
                Geometry(card);Geometry(label);
                card.SetPivotWithCounterAdjust(new Vector2(.2f,.7f),true);
                Geometry(card);Geometry(label);
                card.SetPivotWithCounterAdjust(new Vector2(.95f,.05f),false);
                Geometry(card);Geometry(label);ReadCorners();
                break;
            case 3:
                ResetCard();
                Fit(true,false);
                card.anchoredPosition=new Vector2(-143,91);
                Fit(false,false);
                card.SetPivotWithCounterAdjust(new Vector2(.1f,.85f),true);
                card.anchoredPosition=new Vector2(118,-107);
                Fit(true,true);
                card.sizeDelta=new Vector2(300,210);
                Fit(true,false);Fit(true,true);Fit(true,true);
                break;
            case 4:
                ResetCard();
                card.localRotation=Quaternion.Euler(0,0,27);Fit(true,false);
                card.localRotation=Quaternion.Euler(22,0,0);Fit(true,false);
                card.localRotation=Quaternion.identity;
                card.anchoredPosition3D=new Vector3(0,0,20);Fit(true,false);
                ResetCard();
                frame.sizeDelta=new Vector2(0,143);
                Fit(true,false);
                ResetCard();
                bool threw=false;
                try{card.TryFitInsideCoplanarRectTransform(null,false);}
                catch(ArgumentNullException){threw=true;}
                Check(threw,"null target");
                break;
            case 5:
                own=child=driven=0;
                RectTransform.reapplyDrivenProperties+=Reapplied;
                try{
                    frame.sendChildDimensionsChange=false;
                    frame.sizeDelta=new Vector2(254,125);
                    Note(own);Note(child);
                    card.sizeDelta=new Vector2(85,33);
                    Note(own);Note(child);
                    frame.sendChildDimensionsChange=true;
                    card.sizeDelta=new Vector2(89,37);
                    Note(own);Note(child);
                    Note(frame.sendChildDimensionsChange?1:0);
                    var tracker=new DrivenRectTransformTracker();
                    tracker.Add(this,card,DrivenTransformProperties.SizeDeltaX);
                    tracker.Add(this,label,DrivenTransformProperties.Anchors);
                    Note(card.drivenByObject==this?1:0);
                    Note(label.drivenByObject==this?1:0);
                    card.ForceUpdateRectTransforms();
                    Note(driven);
                    tracker.Clear();
                    Note(card.drivenByObject==null?1:0);
                    Note(label.drivenByObject==null?1:0);
                    Note(driven);
                }finally{RectTransform.reapplyDrivenProperties-=Reapplied;}
                break;
            default:throw new InvalidOperationException("Unexpected step");
            }
            End();
            complete=stage==6&&string.IsNullOrEmpty(failure);
        }catch(Exception error){failure=error.GetType().Name+" "+error.Message;}
    }
}
