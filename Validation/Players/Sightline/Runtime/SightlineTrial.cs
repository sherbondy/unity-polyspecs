using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.EventSystems;
using UnityEngine.UI;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class SightlineTrial : GraphicRaycaster
{
    public EventSystem events;
    public Image target;
    public Camera world;
    SightlineEcho echo;
    SightlineDepth depth;
    readonly List<RaycastResult> hits = new List<RaycastResult>();
    int queried, waited;
    int lift = 1;

    public override int sortOrderPriority => base.sortOrderPriority + lift;
    public override int renderOrderPriority => base.renderOrderPriority + 2;
    public override Camera eventCamera => base.eventCamera;
    public override void Raycast(PointerEventData data, List<RaycastResult> results)
    {
        ++queried;
        base.Raycast(data, results);
    }
    public int count, stage, checks;
    public int[] sections = new int[21];
    public float[] samples = new float[1024];
    public string failure;
    public bool complete;

    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;

    static SightlineEcho NewEcho()
    {
        var item = new GameObject("Extra").AddComponent<SightlineEcho>();
        item.order=1;
        return item;
    }

    void Update()
    {
        if (complete) return;
        if (waited++ == 0)
        {
            echo=NewEcho();
            depth=world.gameObject.AddComponent<SightlineDepth>();
            return;
        }
        var point=new PointerEventData(events) { position=new Vector2(Screen.width/2f,Screen.height/2f), pointerId=17 };
        queried=0;
        if (echo) echo.calls=0;
        if (depth) depth.calls=0;
        events.RaycastAll(point,hits);
        int images=0, extras=0, boxes=0, first=0, second=0, last=0;
        bool mapped=true, parents=true;
        for(int i=0;i<hits.Count;i++)
        {
            var hit=hits[i];
            int code;
            if (hit.module==this) { ++images;code=1;mapped&=hit.gameObject==target.gameObject; }
            else if (hit.module==echo) { ++extras;code=2;mapped&=hit.gameObject==echo.gameObject; }
            else if (hit.module==depth) { ++boxes;code=3;mapped&=hit.gameObject.name=="Box"; }
            else { code=4;mapped=false; }
            parents&=hit.module.rootRaycaster==(hit.module==echo&&echo.transform.parent==transform?this:hit.module);
            if (i==0) first=code;
            if (i==1) second=code;
            last=code;
        }
        BaseRaycaster throughBase=this;
        bool ui=target.raycastTarget;
        bool custom=echo&&echo.isActiveAndEnabled&&!echo.filter;
        bool physical=depth&&depth.isActiveAndEnabled&&depth.eventMask.value!=0;
        Check(queried==1 && images==(ui?1:0),"graphic dispatch");
        Check(extras==(custom?1:0),"custom dispatch");
        Check(boxes==(physical?1:0),"physics dispatch");
        Check(mapped && parents,"hit owner or parent");
        Check(throughBase.eventCamera==null&&!ignoreReversedGraphics&&blockingMask.value==128,"authored settings");
        Check(!depth || stage<18 || depth.maxRayIntersections==2,"cloned caster");
        Check(GetComponents<GraphicRaycaster>().Length==1 && GetComponent<BaseRaycaster>()==this,"one caster");
        Note(queried);Note(images);Note(extras);Note(boxes);Note(first);Note(second);Note(last);
        Note(hits.Count);Note(echo?echo.calls:0);Note(depth?depth.calls:0);
        Note(throughBase.sortOrderPriority);Note(throughBase.renderOrderPriority);
        Note(mapped);Note(parents);Note(custom);Note(physical);Note(ui);
        switch (stage)
        {
            case 0:echo.order=sortOrderPriority;echo.priority=20;break;
            case 1:echo.priority=-1;break;
            case 2:lift=-7;break;
            case 3:depth.eventMask=0;break;
            case 4:target.raycastTarget=false;break;
            case 5:echo.enabled=false;break;
            case 6:target.raycastTarget=true;GetComponent<Canvas>().sortingOrder=9;break;
            case 7:depth.eventMask=-1;echo.enabled=true;break;
            case 8:echo.filter=true;break;
            case 9:echo.filter=false;echo.transform.SetParent(transform,false);break;
            case 10:echo.transform.SetParent(null);lift=20;break;
            case 11:Destroy(echo);break;
            case 12:Destroy(depth);break;
            case 13:depth=world.gameObject.AddComponent<SightlineDepth>();break;
            case 14:depth.enabled=false;break;
            case 15:depth.enabled=true;echo=NewEcho();break;
            case 16:echo.order=55;break;
            case 17:depth.eventMask=1;depth.maxRayIntersections=2;var next=Instantiate(depth);Destroy(depth);depth=next;break;
            case 18:break;
            case 19:depth.eventMask=0;break;
            case 20:complete=true;break;
        }
        End();
    }
}

public sealed class SightlineEcho : BaseRaycaster
{
    public int calls, order, priority;
    public bool filter;
    public override Camera eventCamera => null;
    public override int sortOrderPriority => order;
    public override int renderOrderPriority => priority;
    public override void Raycast(PointerEventData data,List<RaycastResult> results)
    {
        ++calls;
        if (filter && data.pointerId==17) return;
        results.Add(new RaycastResult { module=this, gameObject=gameObject, index=results.Count, distance=2 });
    }
}

public sealed class SightlineDepth : PhysicsRaycaster
{
    public int calls;
    public override Camera eventCamera => base.eventCamera;
    public override int sortOrderPriority => 0;
    public override void Raycast(PointerEventData data,List<RaycastResult> results)
    {
        ++calls;
        base.Raycast(data,results);
    }
}
