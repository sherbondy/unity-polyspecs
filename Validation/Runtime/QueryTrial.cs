using System;
using Unity.Collections;
using UnityEngine;

// The two path reads below use a list reference in Unity 6000.7.1f1.
// All other interactions run the same C# in both players.
public sealed class QueryTrial : MonoBehaviour
{
    public Collider2D origin,trigger,wall,nearby,contact,other;
    public CustomCollider2D custom;
    public Rigidbody2D body,roller;
    public PolygonCollider2D polygon;
    public CompositeCollider2D composite;
    public Collider2D member;
    public int count,phase,checks;
    public float[] samples=new float[8192];
    public int[] phaseChecks=new int[24],phaseValues=new int[24];
    public bool complete;
    [NonSerialized] public string failure;

    void Read(float x){samples[count++]=x;}
    void Read(Vector2 p){Read(p.x);Read(p.y);}
    void Expect(bool ok){
        if(!ok)throw new Exception("Query check "+checks+" at "+phase);
        checks++;
    }
    int Code(Collider2D c){
        if(c==origin)return 1;
        if(c==trigger)return 2;
        if(c==wall)return 3;
        if(c==nearby)return 4;
        if(c==contact)return 5;
        if(c==other)return 6;
        if(c==polygon)return 7;
        if(c==composite)return 8;
        throw new Exception("Unexpected collider "+checks);
    }
    void Hits(NativeArray<RaycastHit2D> array){
        Expect(array.IsCreated==(array.Length>0));
        Read(array.Length);
        if(array.IsCreated)foreach(var item in array){
            Read(Code(item.collider));
            Read(item.point);Read(item.normal);
            Read(item.distance);Read(item.fraction);
        }
        if(array.IsCreated)array.Dispose();
        Expect(!array.IsCreated);
    }
    void Shapes(ColliderArray2D array){
        int n=0;
        Read(array.Length);
        foreach(Collider2D c in array){
            Expect(c==array[n++]);
            Read(Code(c));
        }
        Expect(n==array.Length);
        array.Dispose();
    }
    void Contacts(NativeArray<ContactPoint2D> array){
        Expect(array.IsCreated==(array.Length>0));
        Read(array.Length);
        foreach(var item in array){
            Read(Code(item.collider));Read(Code(item.otherCollider));Read(item.normal);
        }
        array.Dispose();
    }
    void Path(NativeArray<Vector2> points){
        Expect(points.IsCreated&&points.Length>=3);
        Read(points.Length);
        foreach(var p in points)Read(p);
        points.Dispose();
    }
    void Awake(){Physics2D.simulationMode=SimulationMode2D.Script;}
    void ShapeBuffers(){
        var g=new PhysicsShapeGroup2D();
        g.AddCircle(Vector2.zero,.5f);
        g.AddCapsule(Vector2.left,Vector2.right,.2f);
        g.AddBox(new Vector2(0,3),new Vector2(2,1),30);
        var chain=new System.Collections.Generic.List<Vector2>{Vector2.zero,Vector2.up,Vector2.one};
        g.AddEdges(chain,true,true,Vector2.left,Vector2.right,.1f);
        var shapes=new NativeArray<PhysicsShape2D>(g.shapeCount,Allocator.Temp);
        var vertices=new NativeArray<Vector2>(g.vertexCount,Allocator.Temp);
        g.GetShapeData(shapes,vertices);
        Expect(g.shapeCount==4&&g.vertexCount==10);
        for(int i=0;i<shapes.Length;i++)Record(shapes[i]);
        foreach(var p in vertices)Read(p);
        custom.SetCustomShapes(shapes,vertices);
        Expect(custom.customShapeCount==4&&custom.customVertexCount==10);
        vertices[0]=new Vector2(.75f,-2);
        var disc=shapes[0];disc.radius=.35f;shapes[0]=disc;
        custom.SetCustomShape(shapes,vertices,0,0);
        vertices[0]=Vector2.zero;
        Expect(custom.GetCustomShapes(shapes,vertices)==4);
        Expect(vertices[0]==new Vector2(.75f,-2));
        foreach(var part in shapes)Record(part);
        foreach(var p in vertices)Read(p);
        shapes.Dispose();vertices.Dispose();
        custom.ClearCustomShapes();
        Expect(custom.customShapeCount==0&&custom.customVertexCount==0);
        var path=new[]{Vector2.left,Vector2.zero,Vector2.right,Vector2.up};
        polygon.SetPath(0,new ReadOnlySpan<Vector2>(path,1,3));
        path[1]=Vector2.one;
        Expect(polygon.GetPath(0)[0]==Vector2.zero);
        foreach(var point in polygon.GetPath(0))Read(point);
    }
    void Record(PhysicsShape2D shape){
        Read((int)shape.shapeType);Read(shape.radius);
        Read(shape.vertexStartIndex);Read(shape.vertexCount);
        Read(shape.useAdjacentStart?1:0);Read(shape.useAdjacentEnd?1:0);
        if(shape.useAdjacentStart)Read(shape.adjacentStart);
        if(shape.useAdjacentEnd)Read(shape.adjacentEnd);
    }
    ContactWitness listener;
    void ContactsInMotion(){
        if(phase==9){
            Physics2D.callbacksOnDisable=true;
            Physics2D.reuseCollisionCallbacks=true;
            Physics2D.contactThreshold=2;
            Expect(Physics2D.contactThreshold==1);
            Physics2D.contactThreshold=-1;
            Expect(Physics2D.contactThreshold==0);
            Physics2D.contactThreshold=.03f;
            contact.enabled=false;
            roller.collisionDetectionMode=CollisionDetectionMode2D.Continuous;
            roller.position=new Vector2(6,1.006f);
            roller.linearVelocity=new Vector2(0,-.75f);
            listener=roller.gameObject.AddComponent<ContactWitness>();
            listener.source=contact;
            contact.enabled=true;
            Physics2D.SyncTransforms();
        }
        if(phase<12){
            Expect(Physics2D.Simulate(.02f));
            bool active=phase==11;
            Expect(listener.entries==1&&listener.stays==phase-9);
            Expect(listener.reused==(phase!=9));
            Expect(listener.active==active&&listener.enabledPoint==active);
            Expect(contact.IsTouching(other)==active);
            var single=contact.GetContacts(ContactFilter2D.noFilter,Allocator.Temp);
            var pair=Physics2D.GetContacts(contact,other,ContactFilter2D.noFilter,Allocator.Temp);
            Expect(single.Length==1&&single[0].enabled);
            Expect(pair.Length==(active?1:0));
            Read(roller.position);Read(roller.linearVelocity);
            Read(listener.separation);Read(listener.impulse);Read(single[0].separation);
            if(single.IsCreated)single.Dispose();
            if(pair.IsCreated)pair.Dispose();
        }else if(phase==12){
            contact.enabled=false;
            Expect(listener.exits==1&&!listener.readDuringExit&&!contact.IsTouching(other));
            Physics2D.reuseCollisionCallbacks=false;
            Physics2D.contactThreshold=0;
            listener.disableOnEnter=true;
            roller.position=new Vector2(6,.99f);
            roller.linearVelocity=Vector2.zero;
            contact.enabled=true;
            Physics2D.SyncTransforms();
            Expect(Physics2D.Simulate(.02f));
            Expect(listener.entries==2&&!listener.reused&&!contact.enabled);
            Expect(listener.exits==2&&!listener.readDuringExit);
            listener.disableOnEnter=false;
            contact.enabled=true;
            Expect(Physics2D.Simulate(.02f));
            Expect(listener.entries==3&&!listener.reused);
            Physics2D.callbacksOnDisable=false;
            contact.enabled=false;
            Expect(listener.exits==2);
            Physics2D.callbacksOnDisable=true;
            Read(listener.entries);Read(listener.stays);Read(listener.exits);
        }else{
            var edge=roller.gameObject.AddComponent<EdgeCollider2D>();
            edge.enabled=false;
            edge.points=new[]{Vector2.up,Vector2.right,Vector2.down};
            edge.edgeRadius=.05f;edge.offset=Vector2.one;
            edge.useAdjacentStartPoint=true;edge.adjacentStartPoint=Vector2.left;
            edge.density=2;edge.isTrigger=true;edge.callbackLayers=0;
            edge.Reset();
            Expect(!edge.enabled&&!edge.isTrigger&&!edge.useAdjacentStartPoint);
            Expect(edge.pointCount==2&&edge.offset==Vector2.zero);
            Expect(edge.density==1&&edge.callbackLayers.value==-1);
            Read(edge.points[0]);Read(edge.points[1]);Read(edge.edgeRadius);
            Read(edge.offset);Read(edge.adjacentStartPoint);
        }
    }
    void Platform(){
        if(phase==14){
            roller.collisionDetectionMode=CollisionDetectionMode2D.Discrete;
            roller.bodyType=RigidbodyType2D.Kinematic;
            roller.useFullKinematicContacts=true;
            roller.position=new Vector2(6,1.006f);
            roller.linearVelocity=Vector2.down;
            contact.enabled=true;
            Physics2D.SyncTransforms();
        }
        if(phase<=15){
            Expect(Physics2D.Simulate(.02f));
            Expect(listener.entries==4&&listener.stays==phase-12);
            Expect(listener.active&&contact.IsTouching(other));
            var points=roller.GetContacts(ContactFilter2D.noFilter,Allocator.Temp);
            Expect(points.IsCreated&&points.Length==1&&points[0].collider==other);
            var p=points[0];
            Expect(p.enabled&&p.normalImpulse==0&&p.tangentImpulse==0);
            Expect(listener.position==p.point&&listener.velocity==p.relativeVelocity);
            Expect(listener.normal==p.normal&&listener.separation==p.separation);
            Read(roller.position);Read(roller.linearVelocity);
            Read(p.point);Read(p.normal);Read(p.separation);Read(p.relativeVelocity);Read(p.friction);
            points.Dispose();
        }else if(phase==16){
            roller.useFullKinematicContacts=false;
            Expect(Physics2D.Simulate(.02f));
            Expect(!contact.IsTouching(other)&&listener.exits==3);
            Read(listener.entries);Read(listener.stays);Read(listener.exits);
        }else if(phase==17){
            contact.isTrigger=true;
            roller.linearVelocity=Vector2.zero;
            roller.MovePosition(new Vector2(6,1.2f));
            Expect(Physics2D.Simulate(.02f));
            Expect(!contact.IsTouching(other)&&listener.begins==1&&listener.ends==1);
            Read(roller.position);Read(listener.begins);Read(listener.ends);
        }else{
            roller.MovePosition(new Vector2(6,.99f));
            Expect(Physics2D.Simulate(.02f));
            Expect(contact.IsTouching(other)&&listener.begins==2);
            Expect(Physics2D.Simulate(.02f)&&listener.continues==1);
            roller.gameObject.SetActive(false);
            Expect(!contact.IsTouching(other)&&listener.ends==2);
            roller.gameObject.SetActive(true);
            Expect(Physics2D.Simulate(.02f)&&listener.begins==3);
            Read(roller.position);Read(listener.begins);Read(listener.continues);Read(listener.ends);
        }
    }
    void Run(){
        if(phase>=14){Platform();return;}
        if(phase>=9){ContactsInMotion();return;}
        const Allocator a=Allocator.Temp;
        var f=ContactFilter2D.noFilter;
        f.useTriggers=false;
        var p=new Vector2(-4,0);var right=Vector2.right;
        var q=new Vector2(1,0);var one=Vector2.one;
        var ray=new Ray(new Vector3(q.x,0,-4),Vector3.forward);
        var scene=Physics2D.defaultPhysicsScene;
        const float reach=7;
        var cap=CapsuleDirection2D.Vertical;
        switch(phase){
            case 0:
                Physics2D.SyncTransforms();
                Hits(Physics2D.Linecast(p,q,f,a));
                Hits(Physics2D.Raycast(p,right,f,reach,a));
                Hits(Physics2D.CircleCast(p,.25f,right,f,reach,a));
                Hits(Physics2D.BoxCast(p,one,0,right,f,reach,a));
                Hits(Physics2D.CapsuleCast(p,one,cap,0,right,f,reach,a));
                Hits(Physics2D.GetRayIntersection(ray,reach,-1,a));
                break;
            case 1:
                Hits(scene.Linecast(p,q,f,a));
                Hits(scene.Raycast(p,right,reach,f,a));
                Hits(scene.CircleCast(p,.25f,right,reach,f,a));
                Hits(scene.BoxCast(p,one,0,right,reach,f,a));
                Hits(scene.CapsuleCast(p,one,cap,0,right,reach,f,a));
                Hits(scene.GetRayIntersection(ray,reach,-1,a));
                break;
            case 2:
                Shapes(Physics2D.OverlapPoint(q,f,a));
                Shapes(Physics2D.OverlapCircle(q,.25f,f,a));
                Shapes(Physics2D.OverlapBox(q,one,22,f,a));
                Shapes(Physics2D.OverlapArea(q-one,q+one,f,a));
                Shapes(Physics2D.OverlapCapsule(q,one,cap,0,f,a));
                Shapes(Physics2D.OverlapCollider(origin,f,a));
                Shapes(Physics2D.OverlapCollider(q,0,origin,f,a));
                break;
            case 3:
                Shapes(scene.OverlapPoint(q,f,a));
                Shapes(scene.OverlapCircle(q,.25f,f,a));
                Shapes(scene.OverlapBox(q,one,22,f,a));
                Shapes(scene.OverlapArea(q-one,q+one,f,a));
                Shapes(scene.OverlapCapsule(q,one,cap,0,f,a));
                Shapes(PhysicsScene2D.OverlapCollider(origin,f,a));
                Shapes(PhysicsScene2D.OverlapCollider(q,0,origin,f,a));
                break;
            case 4:
                Shapes(body.GetAttachedColliders(false,a));
                Shapes(body.GetAttachedColliders(true,a));
                var all=new System.Collections.Generic.List<Collider2D>();
                Read(body.GetAttachedColliders(all));
                foreach(var c in all)Read(Code(c));
                // The order of registration can change when reloading a scene.
                // All outputs within one world must agree and filtering must
                // happen before a fixed result buffer is truncated.
                Expect(all.Count==2&&all[0]!=all[1]&&all.Contains(origin)&&all.Contains(trigger));
                var buf=new Collider2D[2];
                Expect(body.GetAttachedColliders(buf,true)==2&&buf[0]==all[0]&&buf[1]==all[1]);
                Expect(body.GetAttachedColliders(buf,false)==1&&buf[0]==origin);
                Expect(body.GetAttachedColliders(all,false)==1&&all.Count==1&&all[0]==origin);
                Expect(body.GetAttachedColliders(all,true)==2&&all.Count==2);
                var oneSlot=new Collider2D[1];
                Expect(body.GetAttachedColliders(oneSlot,false)==1&&oneSlot[0]==origin);
                Expect(body.GetAttachedColliders(oneSlot)==1&&oneSlot[0]==all[0]);
                Hits(body.Cast(right,f,5,a));
                Hits(body.Cast(p,0,right,f,7,a));
                Shapes(origin.Overlap(f,a));
                Shapes(origin.Overlap(q,0,f,a));
                Hits(origin.Cast(right,f,5,true,a));
                Hits(origin.Cast(p,0,right,f,7,true,a));
                Hits(origin.Raycast(right,f,5,a));
                break;
            case 5:
#if POLYSPECS_CELL_PLAYER
                // Unity 6000.7.1f1 rejects valid path zero in both allocator
                // overloads. Read the same paths through independent list calls.
                var raw=new System.Collections.Generic.List<Vector2>();
                polygon.GetPath(0,raw);
                Path(new NativeArray<Vector2>(raw.ToArray(),Allocator.Persistent));
                raw.Clear();
                composite.GetPath(0,raw);
                Path(new NativeArray<Vector2>(raw.ToArray(),Allocator.TempJob));
#else
                Path(polygon.GetPath(0,Allocator.Persistent));
                Path(composite.GetPath(0,Allocator.TempJob));
#endif
                var members=composite.GetCompositedColliders(a);
                Expect(members.Length==1&&members[0]==member);
                members.Dispose();
                break;
            case 6:
                Expect(Physics2D.Simulate(.02f));
                Contacts(Physics2D.GetContacts(contact,f,a));
                Contacts(Physics2D.GetContacts(contact,other,f,a));
                Contacts(Physics2D.GetContacts(other,contact,f,a));
                Contacts(Physics2D.GetContacts(roller,f,a));
                Shapes(Physics2D.GetContactColliders(contact,f,a));
                Shapes(Physics2D.GetContactColliders(roller,f,a));
                Contacts(contact.GetContacts(f,a));
                Contacts(roller.GetContacts(f,a));
                Shapes(contact.GetContactColliders(f,a));
                Shapes(roller.GetContactColliders(f,a));
                break;
            case 8:ShapeBuffers();break;
            case 7:
                var list=Physics2D.OverlapPoint(q,f,Allocator.Persistent);
                Expect(list.Length==1&&list[0]==wall);
                for(int i=0;i<3;i++){
                    f.SetLayerMask(0);
                    var empty=scene.OverlapPoint(q,f,a);
                    Expect(empty.Length==0);
                    empty.Dispose();
                    Expect(list.Length==1&&list[0]==wall);
                    Hits(Physics2D.Raycast(p,right,f,reach,a));
                }
                list.Dispose();
                break;
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            Run();
            phaseChecks[phase]=checks;phaseValues[phase]=count;complete=++phase==19;
        }catch(Exception e){failure=e.ToString();Debug.LogError(failure);}
    }
}
