using System;
using UnityEngine;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class SoundingTrial : MonoBehaviour
{
    public Rigidbody scout;
    public Collider beacon, wall, gate, post;
    readonly RaycastHit[] hits = new RaycastHit[8];
    readonly Collider[] near = new Collider[8];
    PhysicsScene scene;
    bool previous;

    const int route = 1 << 8 | 1 << 10 | 1 << 11;
    const QueryTriggerInteraction solid = QueryTriggerInteraction.Ignore;
    const QueryTriggerInteraction sensors = QueryTriggerInteraction.Collide;
    const float limit = 8.5f, r = .22f;
    readonly Vector3 p = new Vector3(0,.1f,.12f);
    readonly Vector3 d = Vector3.right * 3;
    readonly Vector3 half = new Vector3(.18f,.24f,.2f);
    readonly Vector3 reach = new Vector3(3.9f,.5f,.8f);
    readonly Vector3 centre = new Vector3(5,0,.1f);
    readonly Vector3 span = new Vector3(0,.25f,0);
    readonly Quaternion turn = Quaternion.Euler(0,12,0);
    Ray ray;

    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[8192];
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
        previous = Physics.queriesHitTriggers;
        Physics.queriesHitTriggers = true;
        Physics.SyncTransforms();
        scene = Physics.defaultPhysicsScene;
        ray = new Ray(p,d);
        Check(scene.IsValid() && !scene.IsEmpty(),"Flight space");
    }

    void Record(RaycastHit hit)
    {
        var c = hit.collider;
        Check(c && hit.distance >= 0 && Mathf.Abs(hit.normal.sqrMagnitude-1) < .001f,"Contact surface");
        Note(c.gameObject.layer);
        Note(hit.distance);
        Note(hit.normal);
        Note(hit.point);
        Note(hit.transform == c.transform);
        Note(hit.rigidbody == c.attachedRigidbody);
    }

    void First(bool found, RaycastHit hit)
    {
        Check(found == (hit.collider != null),"Result and collider disagree");
        Note(found);
        if (found) Record(hit);
    }

    // Unity does not prescribe an order for a multi-hit cast. The course
    // has one object per layer, so compare every result in layer order.
    void Scan(RaycastHit[] data, int length)
    {
        Note(length);
        int visited = 0;
        for (int layer=0;layer<=12;layer++) {
            for (int i=0;i<length;i++) {
                if (data[i].collider.gameObject.layer != layer) continue;
                Record(data[i]);
                visited++;
            }
        }
        Check(visited == length,"Missing contact");
    }

    void Scan(RaycastHit[] data) => Scan(data,data.Length);
    void Scan(int length) => Scan(hits,length);

    void Area(Collider[] data, int length)
    {
        int mask = 0;
        for (int i=0;i<length;i++) {
            int bit = 1 << data[i].gameObject.layer;
            Check((mask & bit) == 0,"Repeated obstacle");
            mask |= bit;
        }
        Note(length);
        Note(mask);
    }

    void Area(Collider[] data) => Area(data,data.Length);
    void Area(int length) => Area(near,length);

    void Beam()
    {
        RaycastHit h;
        Note(Physics.Raycast(p,d));
        Note(Physics.Raycast(p,d,limit));
        Note(Physics.Raycast(p,d,limit,route));
        Note(Physics.Raycast(p,d,limit,route,solid));

        First(Physics.Raycast(p,d,out h),h);
        First(Physics.Raycast(p,d,out h,limit),h);
        First(Physics.Raycast(p,d,out h,limit,route),h);
        First(Physics.Raycast(p,d,out h,limit,route,solid),h);

        Scan(Physics.RaycastAll(p,d));
        Scan(Physics.RaycastAll(p,d,limit));
        Scan(Physics.RaycastAll(p,d,limit,route));
        Scan(Physics.RaycastAll(p,d,limit,route,solid));

        Scan(Physics.RaycastNonAlloc(p,d,hits));
        Scan(Physics.RaycastNonAlloc(p,d,hits,limit));
        Scan(Physics.RaycastNonAlloc(p,d,hits,limit,route));
        Scan(Physics.RaycastNonAlloc(p,d,hits,limit,route,solid));
    }

    void Wrapped()
    {
        RaycastHit h;
        Note(Physics.Raycast(ray));
        Note(Physics.Raycast(ray,limit));
        Note(Physics.Raycast(ray,limit,route));
        Note(Physics.Raycast(ray,limit,route,solid));

        First(Physics.Raycast(ray,out h),h);
        First(Physics.Raycast(ray,out h,limit),h);
        First(Physics.Raycast(ray,out h,limit,route),h);
        First(Physics.Raycast(ray,out h,limit,route,solid),h);

        Scan(Physics.RaycastAll(ray));
        Scan(Physics.RaycastAll(ray,limit));
        Scan(Physics.RaycastAll(ray,limit,route));
        Scan(Physics.RaycastAll(ray,limit,route,solid));

        Scan(Physics.RaycastNonAlloc(ray,hits));
        Scan(Physics.RaycastNonAlloc(ray,hits,limit));
        Scan(Physics.RaycastNonAlloc(ray,hits,limit,route));
        Scan(Physics.RaycastNonAlloc(ray,hits,limit,route,solid));
    }

    void Orb()
    {
        RaycastHit h;
        First(Physics.SphereCast(p,r,d,out h),h);
        First(Physics.SphereCast(p,r,d,out h,limit),h);
        First(Physics.SphereCast(p,r,d,out h,limit,route),h);
        First(Physics.SphereCast(p,r,d,out h,limit,route,solid),h);

        Scan(Physics.SphereCastAll(p,r,d));
        Scan(Physics.SphereCastAll(p,r,d,limit));
        Scan(Physics.SphereCastAll(p,r,d,limit,route));
        Scan(Physics.SphereCastAll(p,r,d,limit,route,solid));

        Scan(Physics.SphereCastNonAlloc(p,r,d,hits));
        Scan(Physics.SphereCastNonAlloc(p,r,d,hits,limit));
        Scan(Physics.SphereCastNonAlloc(p,r,d,hits,limit,route));
        Scan(Physics.SphereCastNonAlloc(p,r,d,hits,limit,route,solid));
    }

    void Sphere()
    {
        RaycastHit h;
        Note(Physics.SphereCast(ray,r));
        Note(Physics.SphereCast(ray,r,limit));
        Note(Physics.SphereCast(ray,r,limit,route));
        Note(Physics.SphereCast(ray,r,limit,route,solid));

        First(Physics.SphereCast(ray,r,out h),h);
        First(Physics.SphereCast(ray,r,out h,limit),h);
        First(Physics.SphereCast(ray,r,out h,limit,route),h);
        First(Physics.SphereCast(ray,r,out h,limit,route,solid),h);

        Scan(Physics.SphereCastAll(ray,r));
        Scan(Physics.SphereCastAll(ray,r,limit));
        Scan(Physics.SphereCastAll(ray,r,limit,route));
        Scan(Physics.SphereCastAll(ray,r,limit,route,solid));

        Scan(Physics.SphereCastNonAlloc(ray,r,hits));
        Scan(Physics.SphereCastNonAlloc(ray,r,hits,limit));
        Scan(Physics.SphereCastNonAlloc(ray,r,hits,limit,route));
        Scan(Physics.SphereCastNonAlloc(ray,r,hits,limit,route,solid));
    }

    void Person()
    {
        RaycastHit h;
        Note(Physics.CapsuleCast(p-span,p+span,r,d));
        Note(Physics.CapsuleCast(p-span,p+span,r,d,limit));
        Note(Physics.CapsuleCast(p-span,p+span,r,d,limit,route));
        Note(Physics.CapsuleCast(p-span,p+span,r,d,limit,route,solid));

        First(Physics.CapsuleCast(p-span,p+span,r,d,out h),h);
        First(Physics.CapsuleCast(p-span,p+span,r,d,out h,limit),h);
        First(Physics.CapsuleCast(p-span,p+span,r,d,out h,limit,route),h);
        First(Physics.CapsuleCast(p-span,p+span,r,d,out h,limit,route,solid),h);

        Scan(Physics.CapsuleCastAll(p-span,p+span,r,d));
        Scan(Physics.CapsuleCastAll(p-span,p+span,r,d,limit));
        Scan(Physics.CapsuleCastAll(p-span,p+span,r,d,limit,route));
        Scan(Physics.CapsuleCastAll(p-span,p+span,r,d,limit,route,solid));

        Scan(Physics.CapsuleCastNonAlloc(p-span,p+span,r,d,hits));
        Scan(Physics.CapsuleCastNonAlloc(p-span,p+span,r,d,hits,limit));
        Scan(Physics.CapsuleCastNonAlloc(p-span,p+span,r,d,hits,limit,route));
        Scan(Physics.CapsuleCastNonAlloc(p-span,p+span,r,d,hits,limit,route,solid));
    }

    void Cart()
    {
        RaycastHit h;
        Note(Physics.BoxCast(p,half,d));
        Note(Physics.BoxCast(p,half,d,turn));
        Note(Physics.BoxCast(p,half,d,turn,limit));
        Note(Physics.BoxCast(p,half,d,turn,limit,route));
        Note(Physics.BoxCast(p,half,d,turn,limit,route,solid));

        First(Physics.BoxCast(p,half,d,out h),h);
        First(Physics.BoxCast(p,half,d,out h,turn),h);
        First(Physics.BoxCast(p,half,d,out h,turn,limit),h);
        First(Physics.BoxCast(p,half,d,out h,turn,limit,route),h);
        First(Physics.BoxCast(p,half,d,out h,turn,limit,route,solid),h);

        Scan(Physics.BoxCastAll(p,half,d));
        Scan(Physics.BoxCastAll(p,half,d,turn));
        Scan(Physics.BoxCastAll(p,half,d,turn,limit));
        Scan(Physics.BoxCastAll(p,half,d,turn,limit,route));
        Scan(Physics.BoxCastAll(p,half,d,turn,limit,route,solid));

        Scan(Physics.BoxCastNonAlloc(p,half,d,hits));
        Scan(Physics.BoxCastNonAlloc(p,half,d,hits,turn));
        Scan(Physics.BoxCastNonAlloc(p,half,d,hits,turn,limit));
        Scan(Physics.BoxCastNonAlloc(p,half,d,hits,turn,limit,route));
        Scan(Physics.BoxCastNonAlloc(p,half,d,hits,turn,limit,route,solid));
    }

    void Volume()
    {
        Note(Physics.CheckBox(centre,reach));
        Note(Physics.CheckBox(centre,reach,turn));
        Note(Physics.CheckBox(centre,reach,turn,route));
        Note(Physics.CheckBox(centre,reach,turn,route,solid));
        Area(Physics.OverlapBox(centre,reach));
        Area(Physics.OverlapBox(centre,reach,turn));
        Area(Physics.OverlapBox(centre,reach,turn,route));
        Area(Physics.OverlapBox(centre,reach,turn,route,solid));
        Area(Physics.OverlapBoxNonAlloc(centre,reach,near));
        Area(Physics.OverlapBoxNonAlloc(centre,reach,near,turn));
        Area(Physics.OverlapBoxNonAlloc(centre,reach,near,turn,route));
        Area(Physics.OverlapBoxNonAlloc(centre,reach,near,turn,route,solid));

        Note(Physics.CheckCapsule(centre-span,centre+span,3.8f));
        Note(Physics.CheckCapsule(centre-span,centre+span,3.8f,route));
        Note(Physics.CheckCapsule(centre-span,centre+span,3.8f,route,solid));
        Area(Physics.OverlapCapsule(centre-span,centre+span,3.8f));
        Area(Physics.OverlapCapsule(centre-span,centre+span,3.8f,route));
        Area(Physics.OverlapCapsule(centre-span,centre+span,3.8f,route,solid));
        Area(Physics.OverlapCapsuleNonAlloc(centre-span,centre+span,3.8f,near));
        Area(Physics.OverlapCapsuleNonAlloc(centre-span,centre+span,3.8f,near,route));
        Area(Physics.OverlapCapsuleNonAlloc(centre-span,centre+span,3.8f,near,route,solid));

        Note(Physics.CheckSphere(centre,3.8f));
        Note(Physics.CheckSphere(centre,3.8f,route));
        Note(Physics.CheckSphere(centre,3.8f,route,solid));
        Area(Physics.OverlapSphere(centre,3.8f));
        Area(Physics.OverlapSphere(centre,3.8f,route));
        Area(Physics.OverlapSphere(centre,3.8f,route,solid));
        Area(Physics.OverlapSphereNonAlloc(centre,3.8f,near));
        Area(Physics.OverlapSphereNonAlloc(centre,3.8f,near,route));
        Area(Physics.OverlapSphereNonAlloc(centre,3.8f,near,route,solid));
    }

    void Segment()
    {
        RaycastHit h;
        var to = p + Vector3.right * limit;
        Note(Physics.Linecast(p,to));
        Note(Physics.Linecast(p,to,route));
        Note(Physics.Linecast(p,to,route,solid));
        First(Physics.Linecast(p,to,out h),h);
        First(Physics.Linecast(p,to,out h,route),h);
        First(Physics.Linecast(p,to,out h,route,solid),h);
        First(beacon.Raycast(ray,out h,limit),h);
        First(wall.Raycast(ray,out h,limit),h);
        First(gate.Raycast(ray,out h,limit),h);
        First(post.Raycast(ray,out h,limit),h);
        First(post.Raycast(ray,out h,12),h);
        First(post.Raycast(new Ray(post.transform.position,d),out h,12),h);
        First(wall.Raycast(new Ray(p,-d),out h,12),h);
    }

    void Local()
    {
        RaycastHit h;
        Note(scene.Raycast(p,d,limit,route,solid));
        First(scene.Raycast(p,d,out h,limit,route,solid),h);
        Scan(scene.Raycast(p,d,hits,limit,route,solid));
        First(scene.SphereCast(p,r,d,out h,limit,route,sensors),h);
        Scan(scene.SphereCast(p,r,d,hits,limit,route,sensors));
        First(scene.CapsuleCast(p-span,p+span,r,d,out h,limit,route,solid),h);
        Scan(scene.CapsuleCast(p-span,p+span,r,d,hits,limit,route,solid));
        First(scene.BoxCast(p,half,d,out h),h);
        Scan(scene.BoxCast(p,half,d,hits));
        First(scene.BoxCast(p,half,d,out h,turn,limit,route,solid),h);
        Scan(scene.BoxCast(p,half,d,hits,turn,limit,route,solid));
        Area(scene.OverlapBox(centre,reach,near));
        Area(scene.OverlapBox(centre,reach,near,turn,route,sensors));
        Area(scene.OverlapCapsule(centre-span,centre+span,3.8f,near,route,sensors));
        Area(scene.OverlapSphere(centre,3.8f,near,route,solid));
    }

    void Chassis()
    {
        RaycastHit h;
        First(scout.SweepTest(d,out h),h);
        First(scout.SweepTest(d,out h,limit),h);
        First(scout.SweepTest(d,out h,limit,solid),h);
        Scan(scout.SweepTestAll(d));
        Scan(scout.SweepTestAll(d,limit));
        Scan(scout.SweepTestAll(d,limit,solid));
        Note(scout.ClosestPointOnBounds(p));
        Note(scout.GetPointVelocity(p));
        Note(scout.GetRelativePointVelocity(p));
        Note(gate.ClosestPoint(p));
        Note(wall.ClosestPointOnBounds(p));
        Note(Physics.ClosestPoint(p,gate,gate.transform.position,gate.transform.rotation));
        Note(Physics.ComputePenetration(wall,Vector3.zero,turn,post,Vector3.right*.8f,Quaternion.identity,out var normal,out var depth));
        Note(normal); Note(depth);
    }

    void Policy()
    {
        RaycastHit h;
        for (int i=0;i<2;i++) {
            Physics.queriesHitTriggers = i > 0;
            var policy = i > 0 ? solid : sensors;
            Note(Physics.queriesHitTriggers);
            Scan(Physics.RaycastAll(ray));
            Scan(Physics.RaycastAll(ray,limit,route,policy));
            Scan(Physics.BoxCastNonAlloc(p,half,d,hits,turn,limit,route,policy));
            Area(Physics.OverlapBox(centre,reach,turn,route,policy));
            First(Physics.SphereCast(ray,r,out h,limit,route,policy),h);
            First(scene.Raycast(p,d,out h,limit,route),h);
            Scan(scout.SweepTestAll(d,limit,policy));
        }
        First(Physics.Raycast(p,d,out h,limit,0,sensors),h);
        First(Physics.Raycast(p,d,out h,1,~0,sensors),h);
        First(Physics.Raycast(p,d,out h,limit,~0,sensors),h);
    }

    void Boundary()
    {
        RaycastHit h;
        var origin = wall.transform.position;
        int mask = 1 << wall.gameObject.layer;
        First(Physics.Raycast(origin,d,out h,limit,mask),h);
        First(Physics.SphereCast(origin,r,d,out h,limit,mask),h);
        Scan(Physics.SphereCastAll(origin,r,d,limit,mask));
        Scan(Physics.CapsuleCastAll(origin-span,origin+span,r,d,limit,mask));
        Scan(Physics.BoxCastAll(origin,half,d,turn,limit,mask));
        Scan(Physics.RaycastAll(p,Vector3.zero));
        First(Physics.Raycast(p,Vector3.zero,out h),h);
        First(Physics.BoxCast(p,half,Vector3.zero,out h),h);
        var small = new RaycastHit[1];
        var single = new Collider[1];
        Note(Physics.RaycastNonAlloc(ray,small));
        Note(Physics.OverlapSphereNonAlloc(centre,4,single));
        Note(Physics.RaycastNonAlloc(ray,Array.Empty<RaycastHit>()));
        Note(Physics.OverlapSphereNonAlloc(centre,4,Array.Empty<Collider>()));
        Scan(Physics.RaycastNonAlloc(ray,hits));
        var sentinel = hits[0];
        Check(Physics.RaycastNonAlloc(ray,hits,1)==0 && sentinel.collider==hits[0].collider,"Ray buffer suffix");
        Area(Physics.OverlapSphereNonAlloc(centre,4,near));
        var other = near[0];
        Check(Physics.OverlapSphereNonAlloc(centre,4,near,0)==0 && other==near[0],"Area buffer suffix");
    }

    void Update()
    {
        if (complete) return;
        switch (stage) {
            case 0: Beam(); break;
            case 1: Wrapped(); break;
            case 2: Orb(); break;
            case 3: Sphere(); break;
            case 4: Person(); break;
            case 5: Cart(); break;
            case 6: Volume(); break;
            case 7: Segment(); break;
            case 8: Local(); break;
            case 9: Chassis(); break;
            case 10: Policy(); break;
            case 11: Boundary(); break;
        }
        End();
        if (stage == sections.Length) {
            Physics.queriesHitTriggers = previous;
            complete = true;
        }
    }
}
