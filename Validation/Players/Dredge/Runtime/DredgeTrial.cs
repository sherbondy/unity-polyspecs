using System;
using UnityEngine;
using System.Collections.Generic;
using Unity.Collections;
// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class DredgeTrial : MonoBehaviour
{
    public Rigidbody2D motor;
    public Collider2D scoop, wall, beacon, bed;
    readonly RaycastHit2D[] hits = new RaycastHit2D[8];
    readonly Collider2D[] near = new Collider2D[8];
    readonly List<RaycastHit2D> pulses = new List<RaycastHit2D>();
    readonly List<Collider2D> obstacles = new List<Collider2D>();
    readonly List<ContactPoint2D> points = new List<ContactPoint2D>();
    readonly ContactPoint2D[] results = new ContactPoint2D[8];
    readonly Vector2 p = new Vector2(4,0);
    readonly Vector2 d = Vector2.right;
    SimulationMode2D original;
    ContactFilter2D filter;
    const int route = 1 << 8 | 1 << 9 | 1 << 10;
    const float limit = 7;
    public int count, stage, checks;
    public int[] sections = new int[11];
    public float[] samples = new float[4096];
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
        original = Physics2D.simulationMode;
        Physics2D.simulationMode = SimulationMode2D.Script;
        Physics2D.SyncTransforms();
        var water = Physics2D.defaultPhysicsScene;
        filter = ContactFilter2D.noFilter;
        filter.SetLayerMask(route);
        filter.useTriggers = false;
        Check(water.IsValid() && motor == scoop.attachedRigidbody,"Winch");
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
        Scan(scoop.Raycast(d,hits));
        Scan(scoop.Raycast(d,hits,limit));
        Scan(scoop.Raycast(d,hits,limit,route));
        Scan(scoop.Raycast(d,hits,limit,route,0));
        Scan(scoop.Raycast(d,hits,limit,route,-2,0));
        Scan(scoop.Raycast(d,filter,hits));
        Scan(scoop.Raycast(d,filter,hits,limit));
        Echoes(scoop.Raycast(d,filter,pulses,limit));
        Scan(scoop.Raycast(d,filter,limit,Allocator.Temp));
    }

    // Sweep each primitive up to and just short of its first contact.
    // Test the impact point, normal, fraction and identity even on misses.
    void Endpoints()
    {
        float circle = Physics2D.CircleCast(Vector2.zero,.5f,d,limit,1<<9).distance;
        float box = Physics2D.BoxCast(Vector2.zero,Vector2.one,0,d,limit,1<<9).distance;
        var vertical = CapsuleDirection2D.Vertical;
        var size = new Vector2(1,1.2f);
        float capsule = Physics2D.CapsuleCast(Vector2.zero,size,vertical,0,d,limit,1<<9).distance;
        Check(circle>2 && box>2 && capsule>2,"Complete sweeps");
        foreach (float cut in new[]{.003f,.0014f,.00122f,.0007f,.0002f,0f,-.0002f}) {
            Record(Physics2D.CircleCast(Vector2.zero,.5f,d,circle-cut,1<<9));
            Record(Physics2D.BoxCast(Vector2.zero,Vector2.one,0,d,box-cut,1<<9));
            Record(Physics2D.CapsuleCast(Vector2.zero,size,vertical,0,d,capsule-cut,1<<9));
            int n=motor.Cast(d,filter,hits,circle-cut);
            Check(n<=1,"Wall only");
            Record(n==0?default:hits[0]);
        }
    }

    void Clearance()
    {
        Scan(scoop.Cast(d,hits));
        Scan(scoop.Cast(d,hits,limit));
        Scan(scoop.Cast(d,hits,limit,false));
        Scan(scoop.Cast(d,filter,hits,limit));
        Scan(scoop.Cast(d,filter,hits,limit,true));
        Echoes(scoop.Cast(d,pulses,limit,true));
        Echoes(scoop.Cast(d,filter,pulses,limit,false));
        Scan(scoop.Cast(d,filter,limit,true,Allocator.Temp));
        var origin = new Vector2(6,.5f);
        Echoes(scoop.Cast(origin,15,-d,pulses,limit,true));
        Echoes(scoop.Cast(origin,15,-d,filter,pulses,limit,true));
        Scan(scoop.Cast(origin,15,-d,filter,limit,false,Allocator.Temp));
    }

    void Nearby()
    {
        Area(scoop.Overlap(filter,near));
        Sightings(scoop.Overlap(obstacles));
        Sightings(scoop.Overlap(filter,obstacles));
        Area(scoop.Overlap(filter,Allocator.Temp));
        Sightings(scoop.Overlap(p,10,obstacles));
        Sightings(scoop.Overlap(p,10,filter,obstacles));
        Area(scoop.Overlap(p,10,filter,Allocator.Temp));
        Area(Physics2D.OverlapCollider(scoop,filter,near));
        Sightings(Physics2D.OverlapCollider(scoop,obstacles));
        Sightings(Physics2D.OverlapCollider(scoop,filter,obstacles));
        Area(Physics2D.OverlapCollider(scoop,filter,Allocator.Temp));
        Area(Physics2D.OverlapCollider(p,10,scoop,filter,Allocator.Temp));
        Area(PhysicsScene2D.OverlapCollider(scoop,near,route));
        Area(PhysicsScene2D.OverlapCollider(scoop,filter,near));
        Sightings(PhysicsScene2D.OverlapCollider(scoop,obstacles));
        Sightings(PhysicsScene2D.OverlapCollider(scoop,filter,obstacles));
        Area(PhysicsScene2D.OverlapCollider(scoop,filter,Allocator.Temp));
        Sightings(PhysicsScene2D.OverlapCollider(p,10,scoop,obstacles));
        Sightings(PhysicsScene2D.OverlapCollider(p,10,scoop,filter,obstacles));
        Area(PhysicsScene2D.OverlapCollider(p,10,scoop,filter,Allocator.Temp));
    }

    void Gap(ColliderDistance2D gap)
    {
        Check(gap.isValid,"Distance");
        Note(gap.isOverlapped);
        Note(gap.distance); Note(gap.normal);
        Note(gap.pointA); Note(gap.pointB);
    }

    void Range()
    {
        var offset = new Vector2(3.2f,.25f);
        Note(scoop.OverlapPoint(Vector2.zero));
        Note(scoop.OverlapPoint(p));
        Note(wall.ClosestPoint(Vector2.zero));
        Note(Physics2D.ClosestPoint(p,scoop));
        Note(Physics2D.ClosestPoint(p,motor));
        int invalid=0;
        try { scoop.Distance(scoop); } catch (ArgumentException) { invalid|=1; }
        try { Physics2D.Distance(scoop,offset,15,bed,p,0); } catch (InvalidOperationException) { invalid|=2; }
        try { motor.Distance(offset,15,bed,p,0); } catch (InvalidOperationException) { invalid|=4; }
        try { motor.Distance(scoop); } catch (ArgumentException) { invalid|=8; }
        Check(invalid==15,"Distance preconditions");
        Note(invalid);
        Gap(scoop.Distance(wall));
        Gap(Physics2D.Distance(wall,scoop));
        Gap(scoop.Distance(offset,15,wall,p,0));
        Gap(Physics2D.Distance(scoop,offset,15,wall,p,0));
        Gap(motor.Distance(offset,15,wall,p,0));
        Note(scoop.CanContact(wall));
        Note(scoop.CanContact(beacon));
        Note(Physics2D.GetIgnoreCollision(scoop,beacon));
        Physics2D.IgnoreCollision(scoop,beacon);
        Note(Physics2D.GetIgnoreCollision(scoop,beacon));
        Note(scoop.CanContact(beacon));
        Physics2D.IgnoreCollision(scoop,beacon,false);
    }

    void ReachBed()
    {
        motor.position = new Vector2(0,-.98f);
        motor.linearVelocity = Vector2.down * 1.5f;
        Physics2D.SyncTransforms();
        for (int i=0;i<5;i++) {
            Check(Physics2D.Simulate(.02f),"Simulation");
            Note(motor.position);
            Note(motor.linearVelocity);
            Note(scoop.IsTouching(bed));
            Note(scoop.IsTouching(filter));
            Note(scoop.IsTouching(bed,filter));
            Note(scoop.IsTouchingLayers());
            Note(scoop.IsTouchingLayers(1<<8));
            Note(Physics2D.IsTouching(scoop,bed));
            Note(Physics2D.IsTouching(scoop,bed,filter));
            Note(Physics2D.IsTouching(scoop,filter));
            Note(Physics2D.IsTouchingLayers(scoop));
            Note(Physics2D.IsTouchingLayers(scoop,1<<10));
        }
        Check(scoop.IsTouching(bed),"No landing contact");
        Nearby();
    }

    void Contact(ContactPoint2D hit)
    {
        Note(hit.point);
        Note(hit.normal);
        Note(hit.separation);
        Note(hit.normalImpulse);
        Note(hit.tangentImpulse);
        Note(hit.collider == bed);
        Note(hit.otherCollider == scoop);
        Note(hit.rigidbody == motor);
        Note(hit.otherRigidbody == motor);
        Note(hit.relativeVelocity);
        Note(hit.enabled);
    }
    void Checkpoints(int length)
    {
        Check(length == 1,"Missing contact point");
        Note(length);
        for (int i=0;i<length;i++) Contact(results[i]);
    }
    void Gather(int length)
    {
        Check(length == 1 && points.Count == length,"Missing point list");
        Note(length);
        for (int i=0;i<length;i++) Contact(points[i]);
    }
    void Inspect(NativeArray<ContactPoint2D> data)
    {
        using (data) {
            Check(data.Length == 1,"Missing point array");
            Note(data.Length);
            for (int i=0;i<data.Length;i++) Contact(data[i]);
        }
    }

    void Floor()
    {
        Area(scoop.GetContacts(near));
        Area(scoop.GetContacts(filter,near));
        Sightings(scoop.GetContacts(obstacles));
        Sightings(scoop.GetContacts(filter,obstacles));
        Area(scoop.GetContactColliders(filter,Allocator.Temp));
        Checkpoints(scoop.GetContacts(results));
        Checkpoints(scoop.GetContacts(filter,results));
        Gather(scoop.GetContacts(points));
        Gather(scoop.GetContacts(filter,points));
        Inspect(scoop.GetContacts(filter,Allocator.Temp));
    }

    void Contacts()
    {
        Area(Physics2D.GetContacts(scoop,near));
        Area(Physics2D.GetContacts(scoop,filter,near));
        Sightings(Physics2D.GetContacts(scoop,obstacles));
        Sightings(Physics2D.GetContacts(scoop,filter,obstacles));
        Area(Physics2D.GetContactColliders(scoop,filter,Allocator.Temp));
        Checkpoints(Physics2D.GetContacts(scoop,results));
        Checkpoints(Physics2D.GetContacts(scoop,filter,results));
        Gather(Physics2D.GetContacts(scoop,points));
        Gather(Physics2D.GetContacts(scoop,filter,points));
        Inspect(Physics2D.GetContacts(scoop,filter,Allocator.Temp));
        var all = ContactFilter2D.noFilter;
        Checkpoints(Physics2D.GetContacts(scoop,bed,all,results));
        Gather(Physics2D.GetContacts(scoop,bed,all,points));
        Inspect(Physics2D.GetContacts(scoop,bed,all,Allocator.Temp));
        Checkpoints(Physics2D.GetContacts(bed,scoop,all,results));
        // Compare both orders with a mask which includes only the bed.
        Note(Physics2D.GetContacts(scoop,bed,filter,results));
        Note(Physics2D.GetContacts(bed,scoop,filter,results));
        Note(Physics2D.IsTouching(scoop,bed,filter));
        Note(Physics2D.IsTouching(bed,scoop,filter));
        for (int i=0;i<4;i++) {
            var rule=ContactFilter2D.noFilter;
            rule.SetLayerMask(i<<10);
            Note(Physics2D.GetContacts(scoop,bed,rule,results));
            Note(Physics2D.GetContacts(bed,scoop,rule,results));
            Note(Physics2D.GetContacts(scoop,bed,rule,points));
            Note(Physics2D.IsTouching(scoop,bed,rule));
            Note(Physics2D.IsTouching(bed,scoop,rule));
            Note(scoop.GetContacts(rule,results));
            Note(bed.GetContacts(rule,results));
            using (var view=Physics2D.GetContacts(bed,scoop,rule,Allocator.Temp))
                Note(view.Length);
        }
    }

    void Delivery()
    {
        Area(Physics2D.GetContacts(motor,near));
        Area(Physics2D.GetContacts(motor,filter,near));
        Sightings(Physics2D.GetContacts(motor,obstacles));
        Sightings(Physics2D.GetContacts(motor,filter,obstacles));
        Area(Physics2D.GetContactColliders(motor,filter,Allocator.Temp));
        Checkpoints(Physics2D.GetContacts(motor,results));
        Checkpoints(Physics2D.GetContacts(motor,filter,results));
        Gather(Physics2D.GetContacts(motor,points));
        Gather(Physics2D.GetContacts(motor,filter,points));
        Inspect(Physics2D.GetContacts(motor,filter,Allocator.Temp));
    }

    void Snapshot(PhysicsJobOptions2D options)
    {
        Note(options.useMultithreading);
        Note(options.useConsistencySorting);
        Note(options.interpolationPosesPerJob);
        Note(options.newContactsPerJob);
        Note(options.collideContactsPerJob);
        Note(options.clearFlagsPerJob);
        Note(options.clearBodyForcesPerJob);
        Note(options.syncDiscreteFixturesPerJob);
        Note(options.syncContinuousFixturesPerJob);
        Note(options.findNearestContactsPerJob);
        Note(options.updateTriggerContactsPerJob);
        Note(options.islandSolverCostThreshold);
        Note(options.islandSolverBodyCostScale);
        Note(options.islandSolverContactCostScale);
        Note(options.islandSolverJointCostScale);
        Note(options.islandSolverBodiesPerJob);
        Note(options.islandSolverContactsPerJob);
    }

    // Exercise applications which save and restore job hints. A Lens
    // executes serially. This checks the values, not the worker count.
    void Settings()
    {
        var before = Physics2D.jobOptions;
        Snapshot(before);
        var request = new PhysicsJobOptions2D {
            useMultithreading = false,
            useConsistencySorting = true,
            interpolationPosesPerJob = 64,
            newContactsPerJob = 65,
            collideContactsPerJob = 66,
            clearFlagsPerJob = 67,
            clearBodyForcesPerJob = 68,
            syncDiscreteFixturesPerJob = 69,
            syncContinuousFixturesPerJob = 70,
            findNearestContactsPerJob = 71,
            updateTriggerContactsPerJob = 72,
            islandSolverCostThreshold = 2048,
            islandSolverBodyCostScale = 4,
            islandSolverContactCostScale = 5,
            islandSolverJointCostScale = 6,
            islandSolverBodiesPerJob = 75,
            islandSolverContactsPerJob = 76
        };
        try {
            Snapshot(request);
            Physics2D.jobOptions = request;
            request.useConsistencySorting = false;
            request.newContactsPerJob = 77;
            var copy = Physics2D.jobOptions;
            Check(copy.newContactsPerJob == 65,"Job options copy");
            Snapshot(copy);
        }
        finally { Physics2D.jobOptions = before; }
        Snapshot(Physics2D.jobOptions);
    }

    void Route()
    {
        var query = new Rigidbody2D.SlideMovement {
            useNoMove = true,
            gravity = Vector2.zero,
            surfaceAnchor = Vector2.zero,
            selectedCollider = scoop
        };
        query.SetStartPosition(Vector2.zero);
        query.SetLayerMask(1 << 9);
        var slide = motor.Slide(d*6,1,query);
        var fallback = default(Rigidbody2D.SlideResults);
        Note(fallback.position);
        Note(fallback.remainingVelocity);
        Record(fallback.slideHit);
        Record(fallback.surfaceHit);
        fallback.position = slide.position;
        fallback.remainingVelocity = slide.remainingVelocity;
        fallback.slideHit = slide.slideHit;
        fallback.surfaceHit = slide.surfaceHit;
        fallback.iterationsUsed = slide.iterationsUsed;
        var saved = fallback;
        fallback.position = Vector2.zero;
        Check(saved.position != fallback.position,"Result copy");
        Note(saved.position);
        Note(saved.remainingVelocity);
        Note(saved.iterationsUsed);
        Record(saved.slideHit);
        Record(saved.surfaceHit);
        Note(motor.position);
    }

    void Update()
    {
        if (complete) return;
        switch (stage) {
            case 0: Beam(); break;
            case 1: Clearance(); break;
            case 2: Nearby(); break;
            case 3: Range(); break;
            case 4: ReachBed(); break;
            case 5: Floor(); break;
            case 6: Contacts(); break;
            case 7: Delivery(); break;
            case 8: Settings(); break;
            case 9: Route(); break;
            case 10: Endpoints(); break;
        }
        End();
        if (stage == sections.Length) {
            Physics2D.simulationMode = original;
            complete = true;
        }
    }
}
