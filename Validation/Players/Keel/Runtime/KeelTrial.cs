using System.Collections.Generic;
using Unity.Collections;
using UnityEngine;

// Pair a platform controller with an instrumented cargo body. All positions
// and contact data come from public APIs. The reference lives in the player.
public sealed class KeelTrial : MonoBehaviour
{
    public Rigidbody2D cargo, slider, passenger;
    public Collider2D circle, sensor, floor, gate, ramp;
    public int checks, count, stage;
    public int[] sections=new int[128];
    public float[] samples=new float[8192];
    public string failure;
    public bool complete;

    void Check(bool ok, string message)
    {
        checks++;
        if(!ok && string.IsNullOrEmpty(failure))failure=message;
    }
    void Note(float f)
    {
        if(!float.IsFinite(f)&&string.IsNullOrEmpty(failure))failure="non-finite value";
        samples[count++]=f;
    }
    void Note(bool ok) => Note(ok?1f:0f);
    void Note(Vector2 p){ Note(p.x); Note(p.y); }
    void End() => sections[stage++]=count;
    void Body(Rigidbody2D b)
    {
        Note(b.position); Note(b.rotation);
        Note(b.linearVelocity); Note(b.angularVelocity);
        Note(b.mass); Note(b.inertia); Note(b.centerOfMass); Note(b.worldCenterOfMass);
        Note(b.totalForce); Note(b.totalTorque);
        Note(b.IsSleeping()); Note(b.IsAwake());
        End();
    }
    void ReadSettings(Rigidbody2D b)
    {
        Note((int)b.bodyType); Note(b.simulated); Note(b.useFullKinematicContacts);
        Note(b.useAutoMass); Note(b.attachedColliderCount);
        Note(b.linearDamping); Note(b.angularDamping); Note(b.gravityScale);
        Note((int)b.sleepMode); Note((int)b.interpolation); Note((int)b.collisionDetectionMode);
        Note((int)b.constraints); Note(b.freezeRotation);
        Note(b.includeLayers.value); Note(b.excludeLayers.value);
        Note(b.sharedMaterial!=null);
        End();
    }
    void Cargo()
    {
        var b=cargo;
        ReadSettings(b); Body(b);
        b.useAutoMass=true;
        Body(b);
        b.useAutoMass=false;
        b.mass=4;
        b.gravityScale=0;
        b.linearDamping=.4f; b.angularDamping=.7f;
        b.sleepMode=RigidbodySleepMode2D.NeverSleep;
        b.interpolation=RigidbodyInterpolation2D.Interpolate;
        b.collisionDetectionMode=CollisionDetectionMode2D.Continuous;
        b.constraints=RigidbodyConstraints2D.FreezePositionX;
        b.freezeRotation=true;
        b.includeLayers=1<<10; b.excludeLayers=1<<11;
        var material=new PhysicsMaterial2D("Brake"){friction=.8f,bounciness=.2f};
        b.sharedMaterial=material;
        Check(b.sharedMaterial==material, "surface");
        ReadSettings(b);
        b.simulated=false;
        ReadSettings(b);
        b.simulated=true;
        b.bodyType=RigidbodyType2D.Kinematic;
        b.useFullKinematicContacts=true;
        ReadSettings(b);
        b.useFullKinematicContacts=false;
        b.bodyType=RigidbodyType2D.Dynamic;
        b.freezeRotation=false;
        b.constraints=RigidbodyConstraints2D.None;
        b.interpolation=RigidbodyInterpolation2D.None;
        b.collisionDetectionMode=CollisionDetectionMode2D.Discrete;
        b.sleepMode=RigidbodySleepMode2D.StartAwake;
        b.includeLayers=0; b.excludeLayers=0;
        b.sharedMaterial=null;
        b.useAutoMass=false;
        b.mass=4;
        b.centerOfMass=new Vector2(.25f,-.1f);
        b.inertia=1.2f;
        ReadSettings(b);
        b.Sleep(); Note(b.IsSleeping()); Note(b.IsAwake());
        b.WakeUp(); Note(b.IsSleeping()); Note(b.IsAwake()); End();
        b.position=new Vector2(-10,9);
        b.rotation=12;
        Note(b.position); Note(b.rotation);
        b.SetRotation(40f); Note(b.rotation);
        b.SetRotation(Quaternion.Euler(0,0,30)); Note(b.rotation);
        b.linearVelocity=new Vector2(1,-1);
        b.linearVelocityX=2; b.linearVelocityY=3;
        b.angularVelocity=90;
        Note(b.linearVelocityX); Note(b.linearVelocityY); End();
        Body(b);
        var offset=new Vector2(1.5f,.5f);
        var world=b.GetPoint(offset);
        Note(world); Note(b.GetRelativePoint(world));
        var vector=b.GetVector(offset);
        Note(vector); Note(b.GetRelativeVector(vector));
        Note(b.GetPointVelocity(world)); Note(b.GetRelativePointVelocity(offset));
        var matrix=b.localToWorldMatrix;
        for(int i=0;i<16;i++)Note(matrix[i]);
        End();
        var mode=ForceMode2D.Impulse;
        b.totalForce=new Vector2(-.2f,.8f); b.totalTorque=.125f;
        b.AddForce(new Vector2(.5f,-.2f));
        b.AddForceX(.4f); b.AddForceY(.6f);
        b.AddRelativeForce(offset);
        b.AddRelativeForceX(.1f); b.AddRelativeForceY(.25f);
        b.AddForceAtPosition(Vector2.right,world);
        b.AddTorque(.6f);
        Body(b);
        b.AddForce(offset,mode);
        b.AddForceX(-.6f,mode); b.AddForceY(.2f,mode);
        b.AddRelativeForce(offset,mode);
        b.AddRelativeForceX(.15f,mode); b.AddRelativeForceY(-.25f,mode);
        b.AddForceAtPosition(new Vector2(.12f,.43f),world,mode);
        b.AddTorque(.5f,mode);
        Body(b);
        Step();
        Body(b);
        var landing=new Vector2(-9.8f,9.05f);
        b.MovePosition(landing);
        b.MoveRotation(36f);
        Body(b); Step(); Body(b);
        b.MovePositionAndRotation(landing+Vector2.up*.2f,28f);
        Step(); Body(b);
        b.MoveRotation(Quaternion.Euler(0,0,24));
        Step(); Body(b);
        b.MovePositionAndRotation(landing,Quaternion.Euler(0,0,32));
        Step(); Body(b);
    }
    void Query()
    {
        var b=slider;
        var barriers=new Collider2D[8];
        var list=new List<Collider2D>();
        Note(b.attachedColliderCount);
        Note(b.GetAttachedColliders(barriers)); Note(barriers[0]==circle);
        Note(b.GetAttachedColliders(barriers,false)); Note(barriers[0]==circle);
        Note(b.GetAttachedColliders(list)); Note(list.Count);
        Note(b.GetAttachedColliders(list,true)); Note(list.Count);
        using(var attached=b.GetAttachedColliders(true,Allocator.Temp))
        {
            Note(attached.Length); Note(attached[0]==circle);
        }
        var shapes=new PhysicsShapeGroup2D();
        Note(b.GetShapes(shapes)); Note(shapes.shapeCount); Note(shapes.vertexCount);
        End();
        var p=b.position;
        var next=p+new Vector2(.2f,.5f);
        var contact=ContactFilter2D.noFilter;
        contact.SetLayerMask((1<<8)|(1<<9));
        contact.useTriggers=false;
        var hits=new RaycastHit2D[8];
        var results=new List<RaycastHit2D>();
        var down=Vector2.down;
        Note(b.Cast(down,hits)); Hit(hits[0]);
        Note(b.Cast(down,hits,7)); Hit(hits[0]);
        Note(b.Cast(down,contact,hits)); Hit(hits[0]);
        Note(b.Cast(down,contact,hits,7)); Hit(hits[0]);
        Note(b.Cast(down,results,7)); Hit(results[0]);
        Note(b.Cast(down,contact,results,7)); Hit(results[0]);
        Note(b.Cast(next,30f,down,results,7)); Hit(results[0]);
        Note(b.Cast(next,30f,down,contact,results,7)); Hit(results[0]);
        using(var selected=b.Cast(down,contact,7,Allocator.Temp))
        {
            Note(selected.Length); Hit(selected[0]);
        }
        using(var moved=b.Cast(next,30f,down,contact,7,Allocator.Temp))
        {
            Note(moved.Length); Hit(moved[0]);
        }
        End();
        Note(b.ClosestPoint(p+Vector2.left*2));
        Note(b.OverlapPoint(p));
        Note(b.OverlapPoint(p+Vector2.left*2));
        Note(b.Overlap(list)); Note(list.Count);
        Note(b.Overlap(contact,list)); Note(list.Count);
        Note(b.Overlap(contact,barriers));
        Note(b.Overlap(Vector2.zero,15,list)); Note(list.Count);
        Note(b.Overlap(Vector2.zero,15,contact,list)); Note(list.Count);
        End();
        Distance(b.Distance(ramp));
        Distance(b.Distance(next,15,ramp,Vector2.down,25));
        End();
    }
    void Hit(RaycastHit2D hit)
    {
        Note(hit.collider==ramp); Note(hit.collider==gate);
        Note(hit.distance); Note(hit.point); Note(hit.normal); Note(hit.centroid);
    }
    void Distance(ColliderDistance2D d)
    {
        Note(d.isValid); Note(d.isOverlapped); Note(d.distance); Note(d.normal);
        Note(d.pointA); Note(d.pointB);
    }
    void Land()
    {
        var b=passenger;
        for(int i=0;i<8;i++)Step();
        Body(b);
        var contact=ContactFilter2D.noFilter;
        contact.SetLayerMask(1<<10);
        var objects=new Collider2D[4];
        var points=new ContactPoint2D[4];
        var targets=new List<Collider2D>();
        var events=new List<ContactPoint2D>();
        Note(b.IsTouching(floor)); Note(b.IsTouching(floor,contact)); Note(b.IsTouching(contact));
        Note(b.IsTouchingLayers()); Note(b.IsTouchingLayers(1<<10)); Note(b.IsTouchingLayers(1<<8));
        Note(b.GetContacts(objects)); Note(objects[0]==floor);
        Note(b.GetContacts(contact,objects)); Note(objects[0]==floor);
        Note(b.GetContacts(targets)); Note(targets.Count);
        Note(b.GetContacts(contact,targets)); Note(targets.Count);
        using(var contacts=b.GetContactColliders(contact,Allocator.Temp))
        {
            Note(contacts.Length); Note(contacts[0]==floor);
        }
        Note(b.GetContacts(points)); Note(points[0].collider==floor);
        Note(b.GetContacts(contact,points)); Note(points[0].otherRigidbody==b);
        Note(b.GetContacts(events)); Note(events.Count);
        Note(b.GetContacts(contact,events)); Note(events.Count);
        using(var contacts=b.GetContacts(contact,Allocator.Temp))
        {
            Check(contacts.Length>0,"landing contact");
            var item=contacts[0];
            Note(contacts.Length); Note(item.collider==floor); Note(item.enabled);
            Note(item.otherRigidbody==b); Note(item.rigidbody==null);
            Note(item.point); Note(item.normal); Note(item.separation);
            Note(item.friction); Note(item.bounciness); Note(item.relativeVelocity);
            Note(item.normalImpulse); Note(item.tangentImpulse);
        }
        End();
    }
    void ReadMovement(Rigidbody2D.SlideMovement m)
    {
        Note(m.maxIterations); Note(m.surfaceSlideAngle); Note(m.gravitySlipAngle);
        Note(m.gravity); Note(m.surfaceUp); Note(m.surfaceAnchor);
        Note(m.layerMask.value); Note(m.startPosition);
        Note(m.useStartPosition); Note(m.useLayerMask); Note(m.useSimulationMove);
        Note(m.useNoMove); Note(m.useAttachedTriggers); Note(m.selectedCollider==circle);
        End();
    }
    void Slide(Vector2 velocity, float dt, Rigidbody2D.SlideMovement m)
    {
        var result=slider.Slide(velocity,dt,m);
        Note(result.position); Note(result.remainingVelocity); Note(result.iterationsUsed);
        Hit(result.slideHit); Hit(result.surfaceHit);
        Note(slider.position); Note((Vector2)slider.transform.position);
        End();
    }
    void Course()
    {
        var m=new Rigidbody2D.SlideMovement();
        ReadMovement(m);
        m.gravity=Vector2.zero;
        m.surfaceAnchor=Vector2.zero;
        m.surfaceUp=Vector2.up;
        m.startPosition=new Vector2(0,1.5f);
        m.useStartPosition=true;
        m.layerMask=1<<8;
        m.useLayerMask=true;
        m.useNoMove=true;
        m.useAttachedTriggers=false;
        m.gravitySlipAngle=18;
        m.surfaceSlideAngle=55;
        m.maxIterations=4;
        m.selectedCollider=circle;
        ReadMovement(m);
        Slide(new Vector2(2,-3),.4f,m);
        m.maxIterations=1;
        Slide(new Vector2(2,-3),.4f,m);
        m.maxIterations=3;
        m.surfaceSlideAngle=11;
        Slide(new Vector2(2,-3),.4f,m);
        m.SetStartPosition(new Vector2(0,1.5f));
        m.SetLayerMask(1<<9);
        ReadMovement(m);
        Slide(Vector2.right,5,m);
        m.selectedCollider=null;
        m.useAttachedTriggers=true;
        Slide(Vector2.right,5,m);
        m.useAttachedTriggers=false;
        m.SetLayerMask(1<<8);
        m.surfaceAnchor=Vector2.down;
        m.gravity=Vector2.down*4;
        m.surfaceSlideAngle=50;
        Slide(Vector2.right,.1f,m);
        Slide(Vector2.zero,.3f,m);
        m.surfaceAnchor=Vector2.zero;
        Slide(Vector2.zero,.3f,m);
        m.SetStartPosition(new Vector2(0,1));
        m.gravitySlipAngle=75;
        Slide(Vector2.zero,.3f,m);
        m.useStartPosition=false;
        m.useLayerMask=false;
        m.useNoMove=false;
        m.gravity=Vector2.zero;
        Slide(Vector2.right,.2f,m);
        m.useSimulationMove=true;
        Slide(Vector2.left,.3f,m);
        Step();
        Body(slider);
    }
    // Read back the public order on the body and on child colliders.
    // Use collider offsets as stable IDs across two different runtimes.
    public Rigidbody2D[] racks;
    void Racks()
    {
        var all=new List<Collider2D>();
        foreach(var b in racks)
        {
            Check(b.GetAttachedColliders(all,true)==4,"compound");
            for(int i=0;i<4;i++)Note(all[i].offset.x);
            Check(b.GetAttachedColliders(all,false)==3,"solid fixtures");
            for(int i=0;i<3;i++)Note(all[i].offset.x);
            var first=all[0];
            b.useAutoMass=true;
            Note(b.mass); Note(b.inertia); Note(b.centerOfMass);
            first.density=2;
            Note(first.density); Note(b.mass); Note(b.inertia); Note(b.centerOfMass);
            b.useAutoMass=false;
            b.mass=3;
            Note(b.mass); Note(b.inertia); Note(b.centerOfMass);
            first.density=1;
            Note(first.density); Note(b.mass); Note(b.inertia); Note(b.centerOfMass);
            End();
        }
    }
    public BoxCollider2D panel;
    void Weigh()
    {
        var b=panel.attachedRigidbody;
        Note(b.useAutoMass); Note(b.mass); Note(b.inertia); Note(b.centerOfMass);
        Note(b.attachedColliderCount); Note(panel.density); Note(panel.offset);
        Note(panel.size); Note(panel.enabled); Note(panel.isTrigger);
        End();
    }
    void EditCargo()
    {
        var b=panel.attachedRigidbody;
        b.useAutoMass=true; Weigh();
        b.mass=9; Weigh();
        panel.size=new Vector2(.8f,1.2f); Weigh();
        panel.offset=new Vector2(-.5f,.75f); Weigh();
        panel.isTrigger=true; Weigh();
        panel.density=3; Weigh();
        panel.isTrigger=false; Weigh();
        panel.enabled=false; Weigh();
        panel.enabled=true; Weigh();
        b.useAutoMass=false; Weigh();
        b.mass=6; Weigh();
        panel.offset=new Vector2(1f,0); Weigh();
        panel.size=new Vector2(1.5f,.5f); Weigh();
        panel.density=1.5f; Weigh();
        panel.isTrigger=true; Weigh();
        b.useAutoMass=true; Weigh();
        panel.isTrigger=false; Weigh();
        Step(); Weigh();
    }
    void Step()
    {
        Check(Physics2D.Simulate(.02f),"physics step");
    }
    void Start()
    {
        var previous=Physics2D.simulationMode;
        Physics2D.simulationMode=SimulationMode2D.Script;
        try
        {
            Physics2D.SyncTransforms();
            Cargo();
            Query();
            Land();
            Course();
            Racks();
            EditCargo();
            complete=string.IsNullOrEmpty(failure);
        }
        finally
        {
            Physics2D.simulationMode=previous;
        }
    }
}
