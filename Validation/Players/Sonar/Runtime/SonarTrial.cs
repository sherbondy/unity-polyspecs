using System;
using UnityEngine;
using System.Collections.Generic;
using Unity.Collections;
// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class SonarTrial : MonoBehaviour
{
    public Collider2D beacon, wall, gate, post;
    readonly RaycastHit2D[] hits = new RaycastHit2D[8];
    readonly Collider2D[] near = new Collider2D[8];
    readonly List<RaycastHit2D> pulses = new List<RaycastHit2D>();
    readonly List<Collider2D> obstacles = new List<Collider2D>();
    PhysicsScene2D water;
    ContactFilter2D filter;
    bool previous, originHits;

    const int route = 1 << 8 | 1 << 9 | 1 << 10 | 1 << 11;
    const CapsuleDirection2D upright = CapsuleDirection2D.Vertical;
    const CapsuleDirection2D across = CapsuleDirection2D.Horizontal;
    const float limit = 8.5f, r = .22f;
    readonly Vector2 p = new Vector2(0,.12f);
    readonly Vector2 d = Vector2.right * 3;
    readonly Vector2 to = new Vector2(limit,.12f);
    readonly Vector2 hull = new Vector2(.36f,.5f);
    readonly Vector2 reach = new Vector2(7.7f,1.4f);
    readonly Vector2 centre = new Vector2(5,.1f);
    readonly Vector2 start = new Vector2(1.15f,-.5f);
    readonly Vector2 end = new Vector2(8.7f,.7f);
    public int count, stage, checks;
    public int[] sections = new int[14];
    public float[] samples = new float[11000];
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

    void Start()
    {
        previous = Physics2D.queriesHitTriggers;
        originHits = Physics2D.queriesStartInColliders;
        Physics2D.queriesHitTriggers = true;
        Physics2D.queriesStartInColliders = true;
        Physics2D.SyncTransforms();
        water = Physics2D.defaultPhysicsScene;
        Check(water.IsValid() && !water.IsEmpty(),"Playfield");
        filter = ContactFilter2D.noFilter;
        filter.SetLayerMask(route);
        filter.SetDepth(-1,2);
        filter.useTriggers = false;
    }

    void Note(Vector2 v) { Note(v.x); Note(v.y); }

    void Record(RaycastHit2D hit)
    {
        var c = hit.collider;
        Note(c ? c.gameObject.layer : -1);
        Note(hit.distance);
        Note(hit.fraction);
        Note(hit.normal);
        Note(hit.point);
        Note(hit.centroid);
        Check(c ? hit.distance >= 0 && hit.transform == c.transform : !hit,"Invalid hit");
    }

    void Scan(RaycastHit2D[] data, int length)
    {
        Note(length);
        for (int i=0;i<length;i++) {
            var hit = data[i];
            Check(hit && (i==0 || hit.distance>=data[i-1].distance),"Invalid hit order");
            Record(hit);
        }
    }

    void Scan(RaycastHit2D[] data) => Scan(data,data.Length);
    void Scan(int length) => Scan(hits,length);

    void Echoes(int length)
    {
        Check(pulses.Count==length,"List size");
        Scan(pulses.ToArray());
    }

    void Scan(NativeArray<RaycastHit2D> data)
    {
        using (data) {
            Note(data.Length);
            for (int i=0;i<data.Length;i++) Record(data[i]);
        }
    }

    void Nearest(Collider2D c) => Note(c ? c.gameObject.layer : -1);

    void Area(Collider2D[] data, int length)
    {
        Note(length);
        for (int i=0;i<length;i++) {
            Check(data[i]!=null,"Missing obstacle");
            Nearest(data[i]);
        }
    }

    void Area(Collider2D[] data) => Area(data,data.Length);
    void Area(int length) => Area(near,length);

    void Sightings(int length)
    {
        Check(obstacles.Count == length,"Collider list");
        Area(obstacles.ToArray());
    }

    void Area(ColliderArray2D data)
    {
        using (data) {
            Note(data.Length);
            for (int i=0;i<data.Length;i++) Nearest(data[i]);
        }
    }

    void Beam()
    {
        Record(Physics2D.Raycast(p,d));
        Record(Physics2D.Raycast(p,d,limit));
        Record(Physics2D.Raycast(p,d,limit,route));
        Record(Physics2D.Raycast(p,d,limit,route,-1));
        Record(Physics2D.Raycast(p,d,limit,route,-1,.6f));

        Scan(Physics2D.RaycastAll(p,d));
        Scan(Physics2D.RaycastAll(p,d,limit));
        Scan(Physics2D.RaycastAll(p,d,limit,route));
        Scan(Physics2D.RaycastAll(p,d,limit,route,-1));
        Scan(Physics2D.RaycastAll(p,d,limit,route,-1,.6f));

        Scan(Physics2D.RaycastNonAlloc(p,d,hits));
        Scan(Physics2D.RaycastNonAlloc(p,d,hits,limit));
        Scan(Physics2D.RaycastNonAlloc(p,d,hits,limit,route));
        Scan(Physics2D.RaycastNonAlloc(p,d,hits,limit,route,-1));
        Scan(Physics2D.RaycastNonAlloc(p,d,hits,limit,route,-1,.6f));

        Scan(Physics2D.Raycast(p,d,filter,hits));
        Scan(Physics2D.Raycast(p,d,filter,hits,limit));
        Echoes(Physics2D.Raycast(p,d,filter,pulses,limit));
        Scan(Physics2D.Raycast(p,d,filter,limit,Allocator.Temp));

        Record(water.Raycast(p,d,limit,route));
        Record(water.Raycast(p,d,limit,filter));
        Scan(water.Raycast(p,d,limit,hits,route));
        Scan(water.Raycast(p,d,limit,filter,hits));
        Echoes(water.Raycast(p,d,limit,filter,pulses));
        Scan(water.Raycast(p,d,limit,filter,Allocator.Temp));
    }

    void Chord()
    {
        Record(Physics2D.Linecast(p,to));
        Record(Physics2D.Linecast(p,to,route));
        Record(Physics2D.Linecast(p,to,route,-1));
        Record(Physics2D.Linecast(p,to,route,-1,.6f));

        Scan(Physics2D.LinecastAll(p,to));
        Scan(Physics2D.LinecastAll(p,to,route));
        Scan(Physics2D.LinecastAll(p,to,route,-1));
        Scan(Physics2D.LinecastAll(p,to,route,-1,.6f));

        Scan(Physics2D.LinecastNonAlloc(p,to,hits));
        Scan(Physics2D.LinecastNonAlloc(p,to,hits,route));
        Scan(Physics2D.LinecastNonAlloc(p,to,hits,route,-1));
        Scan(Physics2D.LinecastNonAlloc(p,to,hits,route,-1,.6f));

        Scan(Physics2D.Linecast(p,to,filter,hits));
        Echoes(Physics2D.Linecast(p,to,filter,pulses));
        Scan(Physics2D.Linecast(p,to,filter,Allocator.Temp));

        Record(water.Linecast(p,to,route));
        Record(water.Linecast(p,to,filter));
        Scan(water.Linecast(p,to,hits,route));
        Scan(water.Linecast(p,to,filter,hits));
        Echoes(water.Linecast(p,to,filter,pulses));
        Scan(water.Linecast(p,to,filter,Allocator.Temp));
    }

    void Ping()
    {
        Record(Physics2D.CircleCast(p,r,d));
        Record(Physics2D.CircleCast(p,r,d,limit));
        Record(Physics2D.CircleCast(p,r,d,limit,route));
        Record(Physics2D.CircleCast(p,r,d,limit,route,-1));
        Record(Physics2D.CircleCast(p,r,d,limit,route,-1,.6f));

        Scan(Physics2D.CircleCastAll(p,r,d));
        Scan(Physics2D.CircleCastAll(p,r,d,limit));
        Scan(Physics2D.CircleCastAll(p,r,d,limit,route));
        Scan(Physics2D.CircleCastAll(p,r,d,limit,route,-1));
        Scan(Physics2D.CircleCastAll(p,r,d,limit,route,-1,.6f));

        Scan(Physics2D.CircleCastNonAlloc(p,r,d,hits));
        Scan(Physics2D.CircleCastNonAlloc(p,r,d,hits,limit));
        Scan(Physics2D.CircleCastNonAlloc(p,r,d,hits,limit,route));
        Scan(Physics2D.CircleCastNonAlloc(p,r,d,hits,limit,route,-1));
        Scan(Physics2D.CircleCastNonAlloc(p,r,d,hits,limit,route,-1,.6f));

        Scan(Physics2D.CircleCast(p,r,d,filter,hits));
        Scan(Physics2D.CircleCast(p,r,d,filter,hits,limit));
        Echoes(Physics2D.CircleCast(p,r,d,filter,pulses,limit));
        Scan(Physics2D.CircleCast(p,r,d,filter,limit,Allocator.Temp));

        Record(water.CircleCast(p,r,d,limit,route));
        Record(water.CircleCast(p,r,d,limit,filter));
        Scan(water.CircleCast(p,r,d,limit,hits,route));
        Scan(water.CircleCast(p,r,d,limit,filter,hits));
        Echoes(water.CircleCast(p,r,d,limit,filter,pulses));
        Scan(water.CircleCast(p,r,d,limit,filter,Allocator.Temp));
    }

    void Crate()
    {
        Record(Physics2D.BoxCast(p,hull,18,d));
        Record(Physics2D.BoxCast(p,hull,18,d,limit));
        Record(Physics2D.BoxCast(p,hull,18,d,limit,route));
        Record(Physics2D.BoxCast(p,hull,18,d,limit,route,-1));
        Record(Physics2D.BoxCast(p,hull,18,d,limit,route,-1,.6f));

        Scan(Physics2D.BoxCastAll(p,hull,18,d));
        Scan(Physics2D.BoxCastAll(p,hull,18,d,limit));
        Scan(Physics2D.BoxCastAll(p,hull,18,d,limit,route));
        Scan(Physics2D.BoxCastAll(p,hull,18,d,limit,route,-1));
        Scan(Physics2D.BoxCastAll(p,hull,18,d,limit,route,-1,.6f));

        Scan(Physics2D.BoxCastNonAlloc(p,hull,18,d,hits));
        Scan(Physics2D.BoxCastNonAlloc(p,hull,18,d,hits,limit));
        Scan(Physics2D.BoxCastNonAlloc(p,hull,18,d,hits,limit,route));
        Scan(Physics2D.BoxCastNonAlloc(p,hull,18,d,hits,limit,route,-1));
        Scan(Physics2D.BoxCastNonAlloc(p,hull,18,d,hits,limit,route,-1,.6f));

        Scan(Physics2D.BoxCast(p,hull,18,d,filter,hits));
        Scan(Physics2D.BoxCast(p,hull,18,d,filter,hits,limit));
        Echoes(Physics2D.BoxCast(p,hull,18,d,filter,pulses,limit));
        Scan(Physics2D.BoxCast(p,hull,18,d,filter,limit,Allocator.Temp));

        Record(water.BoxCast(p,hull,18,d,limit,route));
        Record(water.BoxCast(p,hull,18,d,limit,filter));
        Scan(water.BoxCast(p,hull,18,d,limit,hits,route));
        Scan(water.BoxCast(p,hull,18,d,limit,filter,hits));
        Echoes(water.BoxCast(p,hull,18,d,limit,filter,pulses));
        Scan(water.BoxCast(p,hull,18,d,limit,filter,Allocator.Temp));
    }

    void Diver()
    {
        Record(Physics2D.CapsuleCast(p,hull,upright,18,d));
        Record(Physics2D.CapsuleCast(p,hull,upright,18,d,limit));
        Record(Physics2D.CapsuleCast(p,hull,upright,18,d,limit,route));
        Record(Physics2D.CapsuleCast(p,hull,upright,18,d,limit,route,-1));
        Record(Physics2D.CapsuleCast(p,hull,upright,18,d,limit,route,-1,.6f));

        Scan(Physics2D.CapsuleCastAll(p,hull,upright,18,d));
        Scan(Physics2D.CapsuleCastAll(p,hull,upright,18,d,limit));
        Scan(Physics2D.CapsuleCastAll(p,hull,upright,18,d,limit,route));
        Scan(Physics2D.CapsuleCastAll(p,hull,upright,18,d,limit,route,-1));
        Scan(Physics2D.CapsuleCastAll(p,hull,upright,18,d,limit,route,-1,.6f));

        Scan(Physics2D.CapsuleCastNonAlloc(p,hull,upright,18,d,hits));
        Scan(Physics2D.CapsuleCastNonAlloc(p,hull,upright,18,d,hits,limit));
        Scan(Physics2D.CapsuleCastNonAlloc(p,hull,upright,18,d,hits,limit,route));
        Scan(Physics2D.CapsuleCastNonAlloc(p,hull,upright,18,d,hits,limit,route,-1));
        Scan(Physics2D.CapsuleCastNonAlloc(p,hull,upright,18,d,hits,limit,route,-1,.6f));

        Scan(Physics2D.CapsuleCast(p,hull,upright,18,d,filter,hits));
        Scan(Physics2D.CapsuleCast(p,hull,upright,18,d,filter,hits,limit));
        Echoes(Physics2D.CapsuleCast(p,hull,upright,18,d,filter,pulses,limit));
        Scan(Physics2D.CapsuleCast(p,hull,upright,18,d,filter,limit,Allocator.Temp));

        Record(water.CapsuleCast(p,hull,upright,18,d,limit,route));
        Record(water.CapsuleCast(p,hull,upright,18,d,limit,filter));
        Scan(water.CapsuleCast(p,hull,upright,18,d,limit,hits,route));
        Scan(water.CapsuleCast(p,hull,upright,18,d,limit,filter,hits));
        Echoes(water.CapsuleCast(p,hull,upright,18,d,limit,filter,pulses));
        Scan(water.CapsuleCast(p,hull,upright,18,d,limit,filter,Allocator.Temp));
    }

    void Spot()
    {
        Nearest(Physics2D.OverlapPoint(centre));
        Nearest(Physics2D.OverlapPoint(centre,route));
        Nearest(Physics2D.OverlapPoint(centre,route,-1));
        Nearest(Physics2D.OverlapPoint(centre,route,-1,.6f));

        Area(Physics2D.OverlapPointAll(centre));
        Area(Physics2D.OverlapPointAll(centre,route));
        Area(Physics2D.OverlapPointAll(centre,route,-1));
        Area(Physics2D.OverlapPointAll(centre,route,-1,.6f));

        Area(Physics2D.OverlapPointNonAlloc(centre,near));
        Area(Physics2D.OverlapPointNonAlloc(centre,near,route));
        Area(Physics2D.OverlapPointNonAlloc(centre,near,route,-1));
        Area(Physics2D.OverlapPointNonAlloc(centre,near,route,-1,.6f));

        Area(Physics2D.OverlapPoint(centre,filter,near));
        Sightings(Physics2D.OverlapPoint(centre,filter,obstacles));
        Area(Physics2D.OverlapPoint(centre,filter,Allocator.Temp));

        Nearest(water.OverlapPoint(centre,route));
        Nearest(water.OverlapPoint(centre,filter));
        Area(water.OverlapPoint(centre,near,route));
        Area(water.OverlapPoint(centre,filter,near));
        Sightings(water.OverlapPoint(centre,filter,obstacles));
        Area(water.OverlapPoint(centre,filter,Allocator.Temp));
    }

    void Disk()
    {
        Nearest(Physics2D.OverlapCircle(centre,3.8f));
        Nearest(Physics2D.OverlapCircle(centre,3.8f,route));
        Nearest(Physics2D.OverlapCircle(centre,3.8f,route,-1));
        Nearest(Physics2D.OverlapCircle(centre,3.8f,route,-1,.6f));

        Area(Physics2D.OverlapCircleAll(centre,3.8f));
        Area(Physics2D.OverlapCircleAll(centre,3.8f,route));
        Area(Physics2D.OverlapCircleAll(centre,3.8f,route,-1));
        Area(Physics2D.OverlapCircleAll(centre,3.8f,route,-1,.6f));

        Area(Physics2D.OverlapCircleNonAlloc(centre,3.8f,near));
        Area(Physics2D.OverlapCircleNonAlloc(centre,3.8f,near,route));
        Area(Physics2D.OverlapCircleNonAlloc(centre,3.8f,near,route,-1));
        Area(Physics2D.OverlapCircleNonAlloc(centre,3.8f,near,route,-1,.6f));

        Area(Physics2D.OverlapCircle(centre,3.8f,filter,near));
        Sightings(Physics2D.OverlapCircle(centre,3.8f,filter,obstacles));
        Area(Physics2D.OverlapCircle(centre,3.8f,filter,Allocator.Temp));

        Nearest(water.OverlapCircle(centre,3.8f,route));
        Nearest(water.OverlapCircle(centre,3.8f,filter));
        Area(water.OverlapCircle(centre,3.8f,near,route));
        Area(water.OverlapCircle(centre,3.8f,filter,near));
        Sightings(water.OverlapCircle(centre,3.8f,filter,obstacles));
        Area(water.OverlapCircle(centre,3.8f,filter,Allocator.Temp));
    }

    void AreaScan()
    {
        Nearest(Physics2D.OverlapArea(start,end));
        Nearest(Physics2D.OverlapArea(start,end,route));
        Nearest(Physics2D.OverlapArea(start,end,route,-1));
        Nearest(Physics2D.OverlapArea(start,end,route,-1,.6f));

        Area(Physics2D.OverlapAreaAll(start,end));
        Area(Physics2D.OverlapAreaAll(start,end,route));
        Area(Physics2D.OverlapAreaAll(start,end,route,-1));
        Area(Physics2D.OverlapAreaAll(start,end,route,-1,.6f));

        Area(Physics2D.OverlapAreaNonAlloc(start,end,near));
        Area(Physics2D.OverlapAreaNonAlloc(start,end,near,route));
        Area(Physics2D.OverlapAreaNonAlloc(start,end,near,route,-1));
        Area(Physics2D.OverlapAreaNonAlloc(start,end,near,route,-1,.6f));

        Area(Physics2D.OverlapArea(start,end,filter,near));
        Sightings(Physics2D.OverlapArea(start,end,filter,obstacles));
        Area(Physics2D.OverlapArea(start,end,filter,Allocator.Temp));

        Nearest(water.OverlapArea(start,end,route));
        Nearest(water.OverlapArea(start,end,filter));
        Area(water.OverlapArea(start,end,near,route));
        Area(water.OverlapArea(start,end,filter,near));
        Sightings(water.OverlapArea(start,end,filter,obstacles));
        Area(water.OverlapArea(start,end,filter,Allocator.Temp));
    }

    void Zone()
    {
        Nearest(Physics2D.OverlapBox(centre,reach,10));
        Nearest(Physics2D.OverlapBox(centre,reach,10,route));
        Nearest(Physics2D.OverlapBox(centre,reach,10,route,-1));
        Nearest(Physics2D.OverlapBox(centre,reach,10,route,-1,.6f));

        Area(Physics2D.OverlapBoxAll(centre,reach,10));
        Area(Physics2D.OverlapBoxAll(centre,reach,10,route));
        Area(Physics2D.OverlapBoxAll(centre,reach,10,route,-1));
        Area(Physics2D.OverlapBoxAll(centre,reach,10,route,-1,.6f));

        Area(Physics2D.OverlapBoxNonAlloc(centre,reach,10,near));
        Area(Physics2D.OverlapBoxNonAlloc(centre,reach,10,near,route));
        Area(Physics2D.OverlapBoxNonAlloc(centre,reach,10,near,route,-1));
        Area(Physics2D.OverlapBoxNonAlloc(centre,reach,10,near,route,-1,.6f));

        Area(Physics2D.OverlapBox(centre,reach,10,filter,near));
        Sightings(Physics2D.OverlapBox(centre,reach,10,filter,obstacles));
        Area(Physics2D.OverlapBox(centre,reach,10,filter,Allocator.Temp));

        Nearest(water.OverlapBox(centre,reach,10,route));
        Nearest(water.OverlapBox(centre,reach,10,filter));
        Area(water.OverlapBox(centre,reach,10,near,route));
        Area(water.OverlapBox(centre,reach,10,filter,near));
        Sightings(water.OverlapBox(centre,reach,10,filter,obstacles));
        Area(water.OverlapBox(centre,reach,10,filter,Allocator.Temp));
    }

    void Tube()
    {
        Nearest(Physics2D.OverlapCapsule(centre,reach,across,10));
        Nearest(Physics2D.OverlapCapsule(centre,reach,across,10,route));
        Nearest(Physics2D.OverlapCapsule(centre,reach,across,10,route,-1));
        Nearest(Physics2D.OverlapCapsule(centre,reach,across,10,route,-1,.6f));

        Area(Physics2D.OverlapCapsuleAll(centre,reach,across,10));
        Area(Physics2D.OverlapCapsuleAll(centre,reach,across,10,route));
        Area(Physics2D.OverlapCapsuleAll(centre,reach,across,10,route,-1));
        Area(Physics2D.OverlapCapsuleAll(centre,reach,across,10,route,-1,.6f));

        Area(Physics2D.OverlapCapsuleNonAlloc(centre,reach,across,10,near));
        Area(Physics2D.OverlapCapsuleNonAlloc(centre,reach,across,10,near,route));
        Area(Physics2D.OverlapCapsuleNonAlloc(centre,reach,across,10,near,route,-1));
        Area(Physics2D.OverlapCapsuleNonAlloc(centre,reach,across,10,near,route,-1,.6f));

        Area(Physics2D.OverlapCapsule(centre,reach,across,10,filter,near));
        Sightings(Physics2D.OverlapCapsule(centre,reach,across,10,filter,obstacles));
        Area(Physics2D.OverlapCapsule(centre,reach,across,10,filter,Allocator.Temp));

        Nearest(water.OverlapCapsule(centre,reach,across,10,route));
        Nearest(water.OverlapCapsule(centre,reach,across,10,filter));
        Area(water.OverlapCapsule(centre,reach,across,10,near,route));
        Area(water.OverlapCapsule(centre,reach,across,10,filter,near));
        Sightings(water.OverlapCapsule(centre,reach,across,10,filter,obstacles));
        Area(water.OverlapCapsule(centre,reach,across,10,filter,Allocator.Temp));
    }

    void Depth()
    {
        var ray = new Ray(new Vector3(5,.1f,-4),Vector3.forward);
        Record(Physics2D.GetRayIntersection(ray));
        Record(Physics2D.GetRayIntersection(ray,limit));
        Record(Physics2D.GetRayIntersection(ray,limit,route));
        Scan(Physics2D.GetRayIntersectionAll(ray));
        Scan(Physics2D.GetRayIntersectionAll(ray,limit));
        Scan(Physics2D.GetRayIntersectionAll(ray,limit,route));
        Scan(Physics2D.GetRayIntersectionNonAlloc(ray,hits));
        Scan(Physics2D.GetRayIntersectionNonAlloc(ray,hits,limit));
        Scan(Physics2D.GetRayIntersectionNonAlloc(ray,hits,limit,route));
        Echoes(Physics2D.GetRayIntersection(ray,limit,pulses,route));
        Scan(Physics2D.GetRayIntersection(ray,limit,route,Allocator.Temp));
        Record(water.GetRayIntersection(ray,limit,route));
        Scan(water.GetRayIntersection(ray,limit,hits,route));
        Echoes(water.GetRayIntersection(ray,limit,pulses,route));
        Scan(water.GetRayIntersection(ray,limit,route,Allocator.Temp));
    }

    void Filtering()
    {
        var rule = filter;
        Note(rule.isFiltering);
        Note(rule.IsFilteringTrigger(beacon));
        Note(rule.IsFilteringLayerMask(gate.gameObject));
        Note(rule.IsFilteringDepth(beacon.gameObject));
        rule.SetNormalAngle(172,187);
        Note(rule.IsFilteringNormalAngle(100));
        Note(rule.IsFilteringNormalAngle(Vector2.left));
        Scan(Physics2D.Raycast(p,d,rule,hits,12));
        rule.useOutsideNormalAngle = true;
        Scan(water.Raycast(p,d,12,rule,hits));
        rule.ClearNormalAngle();
        rule.useOutsideDepth = true;
        rule.useTriggers = true;
        Scan(water.Raycast(p,d,12,rule,hits));
        rule.ClearDepth();
        rule.ClearLayerMask();
        Note(rule.isFiltering);
        Scan(water.Raycast(p,d,12,rule,hits));
        for (int i=0;i<2;i++) {
            Physics2D.queriesHitTriggers = i==0;
            Physics2D.queriesStartInColliders = i>0;
            Note(Physics2D.queriesHitTriggers);
            Note(Physics2D.queriesStartInColliders);
            Scan(Physics2D.RaycastAll(centre,d,limit));
            Scan(Physics2D.LinecastAll(p,to));
            Scan(Physics2D.CircleCastAll(centre,r,d,limit));
            Area(Physics2D.OverlapAreaAll(start,end));
        }
    }

    void Origins()
    {
        for (int i=0;i<2;i++) {
            Physics2D.queriesHitTriggers = true;
            Physics2D.queriesStartInColliders = i>0;
            for(int j=0;j<3;j++) {
                var startAt = new Vector2(3.0f-.36f*j,.1f);
                Scan(Physics2D.CircleCastAll(startAt,r,d,limit));
                Scan(water.CircleCast(startAt,r,d,limit,hits,route));
                Scan(Physics2D.BoxCastAll(startAt,hull,0,d,limit));
                Scan(Physics2D.CapsuleCastAll(startAt,hull,upright,0,d,limit));
                Area(Physics2D.OverlapCircleAll(startAt,r));
            }
        }
    }

    void Sides()
    {
        Physics2D.queriesHitTriggers=true;
        Physics2D.queriesStartInColliders=true;
        foreach(float y in new[]{-.85f,0f,.1f,.42f,.93f,1.05f}){
            foreach(float x in new[]{0f,2.9f,3f,3.04f}){
                var origin=new Vector2(x,y);
                Record(Physics2D.BoxCast(origin,hull,0,d,limit,1<<8));
                Record(Physics2D.CapsuleCast(origin,hull,upright,0,d,limit,1<<8));
                Record(Physics2D.CircleCast(origin,r,d,limit,1<<8));
                Record(Physics2D.BoxCast(origin,hull,0,d,limit,1<<10));
                Record(Physics2D.CapsuleCast(origin,hull,upright,0,d,limit,1<<10));
            }
        }
    }

    void Update()
    {
        if (complete) return;
        switch (stage) {
            case 0: Beam(); break;
            case 1: Chord(); break;
            case 2: Ping(); break;
            case 3: Crate(); break;
            case 4: Diver(); break;
            case 5: Spot(); break;
            case 6: Disk(); break;
            case 7: AreaScan(); break;
            case 8: Zone(); break;
            case 9: Tube(); break;
            case 10: Depth(); break;
            case 11: Filtering(); break;
            case 12: Origins(); break;
            case 13: Sides(); break;
        }
        End();
        if (stage == sections.Length) {
            Physics2D.queriesHitTriggers = previous;
            Physics2D.queriesStartInColliders = originHits;
            complete = true;
        }
    }
}
