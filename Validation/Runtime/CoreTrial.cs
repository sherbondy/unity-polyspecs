#if UNITY_6000_7_OR_NEWER
using System;
using System.Runtime.CompilerServices;
using Unity.Collections;
using Unity.U2D.Physics;
using UnityEngine;

// Both the desktop player and the Lens run this component. Only public Unity
// APIs are used here. The observer in each host reads the same measurements.
public sealed class CoreTrial : MonoBehaviour,PhysicsCallbacks.ITransformWriteCallback,
    PhysicsCallbacks.IContactFilterCallback,PhysicsCallbacks.IPreContactCallback,PhysicsCallbacks.IPreContinuousCallback,
    PhysicsCallbacks.IBodyUpdateCallback,PhysicsCallbacks.ITransformChangedCallback
{
    public float[] samples=new float[4096];
    public int count,checks;
    public string failure;
    public bool complete;
    PhysicsWorld tracked;
    int before,after;
    void Pre(PhysicsWorld w,float dt){if(w==tracked)before++;}
    void Post(PhysicsWorld w,float dt){if(w==tracked)after++;}
    void Number(float x)
    {
        if(float.IsNaN(x)||float.IsInfinity(x))throw new InvalidOperationException("non-finite result");
        samples[count++]=x;
    }
    void Vector(Vector2 point){Number(point.x);Number(point.y);}
    void Require(bool condition,string label)
    {
        if(!condition)throw new InvalidOperationException(label+" at "+count);
        ++checks;
    }
    void Drawing()
    {
        var root=new GameObject("Temporary sprite");
        var image=root.AddComponent<SpriteRenderer>();
        var texture=new Texture2D(8,8,TextureFormat.RGBA32,false);
        texture.SetPixel(3,3,Color.white);
        texture.Apply();
        image.color=new Color(1,.25f,.125f,1);
        var picture=Sprite.Create(texture,new Rect(0,0,8,8),new Vector2(.5f,.5f),16);
        image.sprite=picture;
        image.flipX=true;
        image.sortingOrder=3;
        var clone=Instantiate(root).GetComponent<SpriteRenderer>();
        Number(clone.color.g);Number(clone.color.b);Number(clone.sortingOrder);
        Require(clone.sprite==picture&&clone.flipX,"sprite copy");
        image.sprite=null;
        Require(clone.sprite==picture&&image.sprite==null,"sprite references");
        var sp=new SpriteParams(picture,new Color(.5f,1,.25f,1),SpriteMaskInteraction.VisibleInsideMask);
        Number(sp.color.b);Number((int)sp.maskInteraction);
        Require(sp.sprite==picture,"SpriteParams identity");
        var p=new RenderParams(clone.sharedMaterial){sortingOrder=6,rendererShaderUserValue=9};
        Number(p.sortingOrder);Number(p.rendererShaderUserValue);
        var h=RuntimeHelpers.GetHashCode(picture);
        Require(h==RuntimeHelpers.GetHashCode(picture)&&RuntimeHelpers.GetHashCode(null)==0,"reference identity");
        Destroy(clone.gameObject);Destroy(root);Destroy(picture);Destroy(texture);
    }
    void Layout()
    {
        var rot=PhysicsRotate.FromDegrees(27);
        var frame=new PhysicsTransform(new Vector2(3,-2),rot);
        Number(rot.radians);
        var geo=PolygonGeometry.CreateBox(new Vector2(3,2),0,frame,false);
        Number(geo.count);Vector(geo.centroid);
        Require(geo.isValid&&geo.areEdgesValid,"box");
        var mass=geo.CalculateMassConfiguration(2);
        Number(mass.mass);Vector(mass.center);Number(mass.rotationalInertia);
        var circle=CircleGeometry.Create(.4f,new Vector2(.3f,.6f));
        var disc=circle.CalculateMassConfiguration(1.25f);
        Number(disc.mass);Vector(disc.center);Number(disc.rotationalInertia);
        // Measure the area of overlapping boxes, without assuming a
        // particular triangulation or vertex ordering.
        var rectangle=PolygonGeometry.CreateBox(new Vector2(3,2),0,false);
        for(int i=0;i<4;i++){
            var composer=PhysicsComposer.Create(Allocator.Temp);
            try{
                composer.AddLayer(rectangle,PhysicsTransform.identity,PhysicsComposer.Operation.OR,0,.05f,false);
                composer.AddLayer(rectangle,new PhysicsTransform(new Vector2(1,0)),(PhysicsComposer.Operation)i,1,.05f,false);
                Number(composer.layerCount);
                using(var cells=composer.CreatePolygonGeometry(Allocator.Temp)){
                    float total=0;
                    for(int k=0;k<cells.Length;k++)total+=cells[k].CalculateMassConfiguration(1).mass;
                    Number(total);
                    Require(Mathf.Abs(total-(i==0?8:i==1?4:i==2?2:4))<.001f,"polygon composition");
                }
            }finally{composer.Destroy();}
        }
    }
    int delivered;
    public void OnTransformWrite(PhysicsEvents.TransformWriteEvent evt)
    {
        foreach(var tween in evt.tweens){
            var item=tween.transform;
            Require(item!=null&&tween.body.isValid,"callback transform");
            var custom=evt.transformPlaneCustom;
            tween.GetPose(evt.transformPlane,ref custom,true,out var p,out var q);
            Vector(p);Number(p.z);Number(q.z);Number(q.w);
            Number(tween.transformDepth);Number((int)tween.transformWriteMode);
            tween.GetInterpolatedPose(evt.transformPlane,ref custom,true,.25f,out var middle,out var rot);
            Vector(middle);Number(rot.z);
            item.SetPositionAndRotation(p,q);
            delivered++;
        }
    }
    public void OnTransformTweenWrite(PhysicsEvents.TransformTweenWriteEvent evt)
    {
        Number(evt.interpolationTime);Number(evt.extrapolationTime);
    }
    void Writer()
    {
        var world=PhysicsWorld.Create(new PhysicsWorldDefinition(false){
            gravity=Vector2.zero,simulationType=PhysicsWorld.SimulationType.Script,
            transformWriteMode=PhysicsWorld.TransformWriteMode.Fast2D,
            transformTweenMode=PhysicsWorld.TransformTweenMode.Sequential});
        var root=new GameObject("Rig");
        var child=new GameObject("Child");
        child.transform.SetParent(root.transform,false);
        try{
            var a=world.CreateBody(new PhysicsBodyDefinition(false){
                type=PhysicsBody.BodyType.Dynamic,position=new Vector2(1,2),linearVelocity=new Vector2(2,0)});
            var b=world.CreateBody(new PhysicsBodyDefinition(false){
                type=PhysicsBody.BodyType.Dynamic,position=new Vector2(2,1),linearVelocity=new Vector2(0,3)});
            a.CreateShape(CircleGeometry.Create(.1f),new PhysicsShapeDefinition(false));
            b.CreateShape(CircleGeometry.Create(.1f),new PhysicsShapeDefinition(false));
            root.transform.position=new Vector3(0,0,3);
            child.transform.localPosition=new Vector3(0,0,-1);
            b.transformObject=child.transform;a.transformObject=root.transform;
            world.Simulate(1f/30);
            Vector(root.transform.position);Vector(child.transform.position);
            Vector(child.transform.localPosition);Number(child.transform.position.z);
            Require(a.transformObject==root.transform&&b.transformObject==child.transform,"transform binding");
            world.transformWriteMode=PhysicsWorld.TransformWriteMode.Custom;
            world.transformWriteCallbackTarget=this;
            Require(world.transformWriteCallbackTarget==this,"writer target");
            world.Simulate(1f/30);
            Require(delivered==2,"custom writes");
            Vector(root.transform.position);Vector(child.transform.position);
            world.transformWriteCallbackTarget=null;
            world.transformWriteMode=PhysicsWorld.TransformWriteMode.Off;
            world.Simulate(1f/30);
            Vector(root.transform.position);Vector(child.transform.position);
        }finally{world.Destroy();Destroy(root);}
    }
    public float thickness,fillAlpha;
    public int fillFlags;
    public bool clears;
    void Paths()
    {
        var world=PhysicsWorld.Create(new PhysicsWorldDefinition(false){simulationType=PhysicsWorld.SimulationType.Script});
        try{
            world.drawTarget=PhysicsWorld.DrawTarget.GameView;
            world.drawOptions=PhysicsWorld.DrawOptions.AllCustom;
            world.drawFillOptions=PhysicsWorld.DrawFillOptions.All;
            world.drawThickness=1.5f;
            world.drawFillAlpha=.2f;
            world.autoClearCustom=false;
            var frame=new PhysicsTransform(new Vector2(2,-3));
            var path=new[]{Vector2.zero,new Vector2(4,0),new Vector2(4,1),new Vector2(1,1),new Vector2(1,4),new Vector2(0,4)};
            using(var polygons=PolygonGeometry.CreatePolygons(path,frame,new Vector2(2,3),0,true,Allocator.Temp)){
                Require(polygons.Length>1,"concave decomposition");
                float area=0;
                foreach(var poly in polygons){
                    area+=poly.CalculateMassConfiguration(1).mass;
                    world.DrawGeometry(poly,new PhysicsTransform(),Color.blue);
                }
                Number(area);
            }
            world.DrawLine(new Vector2(-1,0),Vector2.right,Color.white);
            world.DrawLineStrip(frame,path,true,Color.green);
            world.DrawPoint(path,.1f,Color.yellow);
            world.DrawCircle(Vector2.zero,1,Color.cyan);
            world.DrawCapsule(frame,Vector2.left,Vector2.right,.5f,Color.magenta);
            world.DrawTransformAxis(frame,.5f);
            // The drawing renderer is only present in the Editor. The hosts
            // record its four properties separately from player measurements.
            thickness=world.drawThickness;fillAlpha=world.drawFillAlpha;
            fillFlags=(int)world.drawFillOptions;clears=world.autoClearCustom;
            world.ClearDraw();
        }finally{world.Destroy();}
    }
    void Character()
    {
        var world=PhysicsWorld.Create(new PhysicsWorldDefinition(false){simulationType=PhysicsWorld.SimulationType.Script});
        try{
            var floor=world.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Static,position=new Vector2(0,-.5f)});
            var slab=floor.CreateShape(PolygonGeometry.CreateBox(new Vector2(10,1),0,false),new PhysicsShapeDefinition(false));
            foreach(float y in new[]{3f,1.01f,1f,.5f,.1f}){
                var input=new PhysicsQuery.WorldMoverInput{
                    geometry=CapsuleGeometry.Create(new Vector2(0,-.5f),new Vector2(0,.5f),.5f),
                    transform=new PhysicsTransform(new Vector2(0,y)),targetPosition=new Vector2(1,-1),
                    velocity=new Vector2(.3f,-1),collisionResults=true};
                using(var hit=world.CastMover(input)){
                    Vector(hit.transform.position);Vector(hit.velocity);Number(hit.collisionResults.Length);
                    for(int k=0;k<hit.collisionResults.Length;k++){
                        var c=hit.collisionResults[k];
                        Require(c.shape==slab,"mover collision");
                        Vector(c.point);Vector(c.normal);
                    }
                }
                input.collisionResults=false;
                using(var hit=world.CastMover(input)){
                    Require(hit.collisionResults.Length==0,"optional collisions");
                    Vector(hit.transform.position);Vector(hit.velocity);
                }
            }
        }finally{world.Destroy();}
    }
    void Fluids()
    {
        var world=PhysicsWorld.Create(new PhysicsWorldDefinition(false){
            simulationType=PhysicsWorld.SimulationType.Script,gravity=new Vector2(0,-10)});
        try{
            var def=new PhysicsShapeDefinition(false){density=2};
            for(int i=0;i<5;i++){
                var body=world.CreateBody(new PhysicsBodyDefinition(false){
                    type=PhysicsBody.BodyType.Dynamic,rotation=PhysicsRotate.FromDegrees(i==3?30f:0f)});
                PhysicsShape s;
                if(i==0||i==1){
                    s=body.CreateShape(CircleGeometry.Create(1,new Vector2(2,0)),def);
                    body.CreateShape(CircleGeometry.Create(1,new Vector2(-2,0)),def);
                }else if(i==4)s=body.CreateShape(CapsuleGeometry.Create(new Vector2(-1,-1),new Vector2(1,1),.5f),def);
                else s=body.CreateShape(PolygonGeometry.CreateBox(new Vector2(4,1),i==2?.2f:0,false),def);
                Require(s.isValid&&body.mass>0,"floating fixture");
                Number(body.mass);Number(body.rotationalInertia);
                for(int k=0;k<10;k++){
                    body.ClearForces();
                    body.linearVelocity=k>=6?new Vector2(3,4):Vector2.zero;
                    body.angularVelocity=k==6||k==7?90:0;
                    var water=new PhysicsBody.BuoyancyInput{
                        density=1,flowDirection=PhysicsRotate.FromDegrees(0),flowSpeed=k==5?2:0,
                        surfacePosition=new Vector2(0,k<5?k*.5f-1:0),surfaceNormal=i==1?new Vector2(1,1):Vector2.up,
                        linearDamping=k==6||k==7?1:0,angularDamping=k==6?1:0};
                    if(k==9)PhysicsBody.ApplyBuoyancy(world,new PhysicsAABB(new Vector2(-5,-5),new Vector2(5,5)),water,1f/60);
                    else if(k==8)PhysicsBody.ApplyBuoyancy(water,new[]{body},1f/60);
                    else s.ApplyBuoyancy(water,1f/60);
                    Vector(body.totalForce);Number(body.totalTorque);
                }
                body.ClearForces();
                body.linearVelocity=Vector2.zero;
                var breeze=new PhysicsBody.WindInput{force=new Vector2(4,2),drag=.5f,lift=.3f};
                body.ApplyWind(breeze);
                Vector(body.totalForce);Number(body.totalTorque);
                body.ClearForces();
                s.ApplyWind(breeze);
                Vector(body.totalForce);Number(body.totalTorque);
                body.ClearForces();
                PhysicsBody.ApplyWind(world,new PhysicsAABB(new Vector2(-5,-5),new Vector2(5,5)),breeze);
                Vector(body.totalForce);Number(body.totalTorque);
                Require(body.Destroy(),"remove floating body");
            }
            world.Simulate(1f/60);
            var c=world.counters;
            Require(c.bodyCount==0&&c.shapeCount==0&&c.stackUsed>=0&&c.usedMemory>=0,"world counters");
            Require(world.profile.simulationStep>=0&&PhysicsWorld.globalProfile.solving>=0,"profile timers");
            Require(world.simulationWorkers>=1&&PhysicsWorld.allocatedWorldCapacity>=PhysicsWorld.worldCount,"world allocation");
        }finally{world.Destroy();}
    }
    void Spaces(PhysicsWorld world,PhysicsShape disc,PhysicsShape slab)
    {
        var detached=PhysicsSpace.Create();
        var bound=PhysicsSpace.Create(world);
        try{
            Require(detached.isValid&&!detached.sourceWorld.isValid&&bound.sourceWorld==world,"space binding");
            using(var spaces=PhysicsSpace.GetSpaces(Allocator.Temp))Number(spaces.Length);
            PhysicsMask upper=1UL<<61;
            PhysicsMask lower=1UL;
            PhysicsMask both=(1UL<<61)|1UL;
            var box=new PhysicsAABB(new Vector2(-2,1),new Vector2(2,4));
            var one=detached.CreateProxy(box,upper,disc.physicsHandle);
            var two=detached.CreateProxy(new PhysicsAABB(new Vector2(-2,-4),new Vector2(2,-1)),lower,slab.physicsHandle);
            Require(one.isValid&&two.isValid&&detached.proxyCount==2&&detached.memoryAllocated>0,"proxy creation");
            Vector(detached.rootAABB.lowerBound);Vector(detached.rootAABB.upperBound);
            Require(detached.GetProxyAABB(one)==box&&detached.GetProxyCategories(one)==upper,"proxy properties");
            using(var points=detached.OverlapPoint(new Vector2(0,2),upper,Allocator.Temp))
                Require(points.Length==1&&points[0].proxyHandle==one&&points[0].userHandle==disc.physicsHandle,"point filter");
            using(var points=detached.OverlapAABB(box,lower,Allocator.Temp))Number(points.Length);
            var ray=new PhysicsQuery.CastRayInput(new Vector2(0,5),new Vector2(0,-10));
            using(var hits=detached.CastRay(ray,both,Allocator.Temp))Require(hits.Length==2,"tree ray");
            var cast=new PhysicsQuery.CastShapeInput(CircleGeometry.Create(.5f),new Vector2(0,2));
            using(var hits=detached.CastShape(cast,both,Allocator.Temp))Require(hits.Length==1,"tree cast");
            detached.SetProxyCategories(two,upper);
            detached.SetProxyAABB(one,new PhysicsAABB(new Vector2(-8,0),new Vector2(-5,1)),true);
            detached.SetProxyUserHandle(two,disc.physicsHandle);
            var proxies=new[]{two,one};
            using(var data=detached.GetBatchProxyAABB(proxies,Allocator.Temp)){
                Require(data.Length==2,"proxy ordering");Vector(data[0].lowerBound);Vector(data[1].upperBound);
            }
            using(var data=detached.GetBatchProxyCategories(proxies,Allocator.Temp))
                Require(data.Length==2&&data[0]==upper&&data[1]==upper,"category batch");
            using(var data=detached.GetBatchProxyUserHandle(proxies,Allocator.Temp))
                Require(data.Length==2&&data[0]==disc.physicsHandle&&data[1]==disc.physicsHandle,"user batch");
            Require(detached.DestroyProxy(two)&&detached.ClearProxies()&&detached.proxyCount==0,"remove proxies");
            var filter=new PhysicsQuery.QueryFilter();
            Number(bound.Clone(filter,true));
            Require(bound.proxyCount==2,"clone world");
            Number(bound.SyncShapes());
            Number(detached.Clone(world,filter,box,true));
            Number(detached.Clone(world,filter,false));
            Number(detached.proxyCount);
            Require(bound.ClearProxies(),"clear bound");
            using(var items=bound.CreateProxyShapes(new[]{disc,slab},Allocator.Temp)){
                Require(items.Length==2&&bound.GetProxyUserHandle(items[0])==disc.physicsHandle,"shape proxy");
                Vector(bound.GetProxyAABB(items[0]).lowerBound);
                Vector(bound.GetProxyAABB(items[1]).upperBound);
                var order=new[]{items[1],items[0]};
                Number(bound.SetBatchProxyAABB(order,new[]{box,box},true));
                Number(bound.SetBatchProxyCategories(order,new[]{upper,lower}));
                Number(bound.SyncShapes(items[0]));
                Number(bound.SyncShapes(order));
                using(var shapes=bound.GetBatchProxyShapes(order,Allocator.Temp))
                    Require(shapes.Length==2&&shapes[0]==slab&&shapes[1]==disc,"shape order");
                Vector(bound.GetProxyAABB(items[0]).lowerBound);
                Vector(bound.GetProxyAABB(items[1]).upperBound);
            }
        }finally{bound.Destroy();detached.Destroy();}
        Require(!bound.isValid&&!detached.isValid,"space disposal");
    }
    void Simulate()
    {
        int initial=PhysicsWorld.worldCount;
        var world=PhysicsWorld.Create(new PhysicsWorldDefinition(false){
            simulationType=PhysicsWorld.SimulationType.Script,
            simulationSubSteps=4,gravity=new Vector2(0,-9.81f)});
        tracked=world;
        PhysicsEvents.PreSimulate+=Pre;
        PhysicsEvents.PostSimulate+=Post;
        try{
            Require(world.isValid&&PhysicsWorld.worldCount==initial+1,"world create");
            Vector(world.gravity);Number((int)world.simulationType);
            var floor=world.CreateBody(new PhysicsBodyDefinition(false){
                type=PhysicsBody.BodyType.Static,position=new Vector2(0,-.5f)});
            var slab=floor.CreateShape(PolygonGeometry.CreateBox(new Vector2(10,1),0,false),new PhysicsShapeDefinition(false));
            var ball=world.CreateBody(new PhysicsBodyDefinition(false){
                type=PhysicsBody.BodyType.Dynamic,position=new Vector2(1,2)});
            var disc=ball.CreateShape(CircleGeometry.Create(.5f),new PhysicsShapeDefinition(false){density=1.5f});
            Require(slab.isValid&&disc.isValid&&ball.shapeCount==1,"shape create");
            Number(ball.mass);Number(disc.circleGeometry.radius);Number(slab.polygonGeometry.count);
            using(var shapes=ball.GetShapes(Allocator.Temp)){
                Require(shapes.Length==1&&shapes[0]==disc,"shape results");
            }
            Spaces(world,disc,slab);
            var moves=new NativeArray<PhysicsBody.BatchTransform>(2,Allocator.TempJob);
            try{
                moves[0]=new PhysicsBody.BatchTransform{physicsBody=floor,position=new Vector2(0,-.5f)};
                moves[1]=new PhysicsBody.BatchTransform{physicsBody=ball,position=new Vector2(-1,2.5f),rotation=PhysicsRotate.FromDegrees(12)};
                Number(PhysicsBody.SetBatchTransform(moves,false));
                Vector(ball.position);Number(ball.rotation.radians);
            }finally{moves.Dispose();}
            var rule=new PhysicsQuery.QueryFilter();
            Require(world.TestOverlapPoint(ball.position,rule),"centre");
            Require(!world.TestOverlapPoint(new Vector2(9,7),rule),"clear");
            var ray=new PhysicsQuery.CastRayInput(new Vector2(-1,5),new Vector2(0,-10));
            using(var hits=world.CastRay(ray,rule,PhysicsQuery.WorldCastMode.AllSorted,Allocator.Temp)){
                Require(hits.Length==2&&hits[0].shape==disc&&hits[1].shape==slab,"sorted hits");
                for(int k=0;k<hits.Length;k++){Vector(hits[k].point);Vector(hits[k].normal);Number(hits[k].fraction);}
            }
            for(int i=0;i<120;i++){
                if(i==78)ball.ApplyLinearImpulseToCenter(new Vector2(.5f,2),true);
                world.Simulate(1f/60);
                Vector(ball.position);Vector(ball.linearVelocity);Number(ball.rotation.radians);
                if(i==76)Require(Mathf.Abs(ball.position.y-.5f)<.025f,"ground contact");
                if(i==80)Require(ball.linearVelocity.y>1,"impulse");
            }
            Number(before);Number(after);
            Require(before==120&&after==120,"callback order");
            Require(ball.Destroy()&&!ball.isValid&&!disc.isValid&&slab.isValid,"handle invalidation");
        }finally{
            PhysicsEvents.PreSimulate-=Pre;
            PhysicsEvents.PostSimulate-=Post;
            world.Destroy();
        }
        Require(!world.isValid&&PhysicsWorld.worldCount==initial,"world destroy");
    }
    void Rewind()
    {
        var d=new PhysicsWorldDefinition(false){gravity=new Vector2(-2,-7),simulationType=PhysicsWorld.SimulationType.Script};
        var w=PhysicsWorld.Create(d);
        PhysicsWorld.Snapshot first=default;
        PhysicsWorld fork=default;
        try{
            var b=w.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Dynamic,
                position=new Vector2(5,-1),linearVelocity=new Vector2(-2,1)});
            var f=b.CreateShape(CircleGeometry.Create(.2f),new PhysicsShapeDefinition(false));
            w.Simulate(1f/60);
            first=w.CreateSnapshot(Allocator.Persistent);
            Require(first.IsCreated&&first.Length>0,"created snapshot");
            w.Simulate(1f/60);
            var predicted=b.position;
            Vector(predicted);
            Require(b.Destroy(),"discard future");
            w.gravity=Vector2.one;
            Require(w.ApplySnapshot(first)&&b.isValid&&f.isValid,"restore same");
            Vector(w.gravity);Vector(b.position);
            w.Simulate(1f/60);
            Vector(b.position);
            Require((b.position-predicted).sqrMagnitude<1e-8f,"deterministic replay");
            int key=b.SetOwner(this);
            Require(key!=0&&b.isOwned&&!w.ApplySnapshot(first),"reject owned");
            using(var second=w.CreateSnapshot(Allocator.Temp)){
                fork=PhysicsWorld.Create(second,d,true);
                Require(fork.isValid&&fork.isEmpty,"strip owned");
                Require(fork.ApplySnapshot(second)&&fork.counters.bodyCount==1,"restore unowned");
                using(var items=fork.GetBodies(Allocator.Temp)){
                    Require(items.Length==1&&!items[0].isOwned&&items[0].world==fork,"fork handles");
                    Vector(items[0].position);
                }
            }
            Require(b.Destroy(key),"owner destroy");
            w.Reset();
            Vector(w.gravity);
            Require(w.isEmpty,"reset");
            Require(w.Destroy(),"destroy source");
            Require(fork.ApplySnapshot(first),"capture outlives world");
            fork.Simulate(1f/60);
            using(var items=fork.GetBodies(Allocator.Temp))Vector(items[0].position);
            first.Dispose();
            Require(!first.IsCreated&&!fork.ApplySnapshot(first),"disposed");
        }finally{
            if(w.isValid)w.Destroy();
            if(fork.isValid)fork.Destroy();
            if(first.IsCreated)first.Dispose();
        }
    }
    int filtered,prepared,ccd,policy;
    float contactY;
    public bool OnContactFilter2D(PhysicsEvents.ContactFilterEvent evt){
        filtered++;
        return policy!=1;
    }
    public void OnPreContact2D(ref PhysicsEvents.PreContactEvent evt){
        prepared++;
        contactY=evt.manifold.normal.y;
        if(policy==2)evt.Cancel();
    }
    public bool OnPreContinuous2D(PhysicsEvents.PreContinuousEvent evt){
        ccd++;
        return policy!=2;
    }
    void ContactPolicies()
    {
        for(policy=0;policy<6;policy++){
            filtered=prepared=ccd=0;
            contactY=0;
            var def=new PhysicsWorldDefinition(false){
                gravity=Vector2.zero,simulationType=PhysicsWorld.SimulationType.Script,
                contactFilterCallbacks=policy!=4,preContactCallbacks=policy!=4};
            var w=PhysicsWorld.Create(def);
            try{
                var floor=w.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Static});
                var ball=w.CreateBody(new PhysicsBodyDefinition(false){
                    type=PhysicsBody.BodyType.Dynamic,position=new Vector2(0,.9f),linearVelocity=new Vector2(0,-1)});
                var filter=new PhysicsShapeDefinition(false){contactFilterCallbacks=policy!=3,preContactCallbacks=policy!=3};
                var a=floor.CreateShape(CircleGeometry.Create(.5f),new PhysicsShapeDefinition(false));
                var b=ball.CreateShape(CircleGeometry.Create(.5f),filter);
                b.callbackTarget=this;
                if(policy==5)a.callbackTarget=this;
                for(int i=0;i<3;i++)w.Simulate(1f/60);
                Number(filtered);Number(prepared);Number(ccd);Number(contactY);
                Vector(ball.position);Vector(ball.linearVelocity);
                Number(b.contactFilterCallbacks?1:0);Number(b.preContactCallbacks?1:0);
                if(policy==0)Require(filtered!=0&&prepared!=0,"callbacks");
                if(policy==1)Require(filtered!=0&&prepared==0,"veto");
                if(policy==2)Require(ball.position.y<.87f,"cancel");
                if(policy==3||policy==4)Require(filtered+prepared==0,"disabled");
                b.contactFilterCallbacks=false;b.preContactCallbacks=false;
                Require(!b.contactFilterCallbacks&&!b.preContactCallbacks,"disable");
            }finally{w.Destroy();}
        }
    }
    public int pivotStart;
    void Pivot()
    {
        pivotStart=count;
        for(int mode=0;mode<6;mode++){
            var w=PhysicsWorld.Create(new PhysicsWorldDefinition(false){gravity=Vector2.zero,simulationType=PhysicsWorld.SimulationType.Script});
            try{
                var a=w.CreateBody(new PhysicsBodyDefinition(false){
                    type=PhysicsBody.BodyType.Dynamic,position=new Vector2(-1,2),rotation=PhysicsRotate.FromDegrees(10),
                    linearVelocity=Vector2.right,angularVelocity=15});
                var b=w.CreateBody(new PhysicsBodyDefinition(false){
                    type=mode<2?PhysicsBody.BodyType.Static:PhysicsBody.BodyType.Dynamic,position=new Vector2(1,2),rotation=PhysicsRotate.FromDegrees(40),
                    linearVelocity=Vector2.down,angularVelocity=30});
                a.CreateShape(CircleGeometry.Create(.3f),new PhysicsShapeDefinition(false));
                b.CreateShape(CircleGeometry.Create(.3f),new PhysicsShapeDefinition(false));
                var h=PhysicsHingeJoint.Create(w,new PhysicsHingeJointDefinition(false){
                    bodyA=a,bodyB=b,localAnchorA=new PhysicsTransform(Vector2.right,PhysicsRotate.FromDegrees(5)),
                    localAnchorB=new PhysicsTransform(Vector2.left,PhysicsRotate.FromDegrees(-10)),
                    enableMotor=mode<4,motorSpeed=60,maxMotorTorque=500,enableUnpinned=mode!=0,
                    enableSpring=mode==4,springFrequency=8,springDamping=.5f,springTargetAngle=25,
                    enableLimit=mode==5,lowerAngleLimit=18,upperAngleLimit=45
                });
                foreach(var i in new[]{0,1,3}){
                    if(i==3&&mode==3)h.enableUnpinned=false;
                    for(int k=0;k<(i==3?2:i);k++)w.Simulate(1f/60);
                    var u=a.position;var v=b.position;
                    Require(h.enableUnpinned==(mode!=0&&(mode!=3||i<3)),"unpin");
                    Vector(u);Vector(v);Number(a.rotation.radians);Number(b.rotation.radians);
                    Number(h.angle*Mathf.Deg2Rad);Number(h.currentSpeed*Mathf.Deg2Rad);Number(h.currentMotorTorque);
                    Number(a.angularVelocity*Mathf.Deg2Rad);Number(b.angularVelocity*Mathf.Deg2Rad);
                }
            }finally{w.Destroy();}
        }
    }
    float Pieces(NativeArray<PolygonGeometry> pieces)
    {
        var count=pieces.Length;
        float total=0;
        Vector2 moment=Vector2.zero;
        for(int i=0;i<count;i++){
            var data=pieces[i].CalculateMassConfiguration(1);
            total+=data.mass;
            moment+=data.center*data.mass;
        }
        Number(count);Number(total);Vector(moment);
        return total;
    }
    void Fragment()
    {
        var frame=new PhysicsTransform(new Vector2(4,-2),PhysicsRotate.FromDegrees(90));
        var rectangle=PolygonGeometry.CreateBox(new Vector2(4,2),0,false);
        var target=new PhysicsDestructor.FragmentGeometry(frame,new[]{rectangle});
        var mask=new PhysicsDestructor.FragmentGeometry(frame,new[]{PolygonGeometry.CreateBox(new Vector2(1,4),0,false)});
        var p=frame.position;
        using(var cut=PhysicsDestructor.Slice(target,p+new Vector2(.3f,.6f),new Vector2(.1f,0),Allocator.Temp)){
            Vector(cut.transform.position);Number(cut.transform.rotation.radians);
            float area=Pieces(cut.leftGeometry)+Pieces(cut.rightGeometry);
            Require(Mathf.Abs(area-8)<.001f,"slice area");
        }
        for(int i=0;i<4;i++){
            var sites=i==0?new[]{p,p+Vector2.up,p+Vector2.down}:
                i==1?new[]{p+new Vector2(0,.25f),p-new Vector2(0,.25f)}:
                i==2?new[]{p+Vector2.left*4,p+Vector2.right*3}:
                new[]{p,p+new Vector2(1,1),p+new Vector2(-1,1),p+new Vector2(1,-1),p+new Vector2(-1,-1)};
            using(var f=PhysicsDestructor.Fragment(target,sites,Allocator.Temp)){
                float area=Pieces(f.brokenGeometry)+Pieces(f.unbrokenGeometry);
                Require(Mathf.Abs(area-8)<.001f,"shatter area");
            }
            using(var f=PhysicsDestructor.Fragment(target,mask,sites,Allocator.Temp)){
                var islands=f.unbrokenGeometryIslands;
                Require(islands.Length==2&&islands[0].start==0&&islands[1].start==1&&islands[1].length==1,"islands");
                float debris=Pieces(f.brokenGeometry);
                float solid=Pieces(f.unbrokenGeometry);
                Require(Mathf.Abs(debris-2)<.001f&&Mathf.Abs(solid-6)<.001f,"carved areas");
            }
        }
        foreach(float x in new[]{0f,.001f,.005f,.006f,3f}){
            var geo=CapsuleGeometry.Create(Vector2.zero,new Vector2(0,x),.5f);
            Number(geo.isValid?1:0);
            var repaired=geo.Validate();
            Vector(repaired.center1);Vector(repaired.center2);Number(repaired.radius);
            Require(repaired.isValid,"capsule repair");
        }
    }
    void FastProjectiles()
    {
        for(policy=0;policy<3;policy++){
            filtered=prepared=ccd=0;
            var w=PhysicsWorld.Create(new PhysicsWorldDefinition(false){
                gravity=Vector2.zero,simulationType=PhysicsWorld.SimulationType.Script,
                contactFilterCallbacks=true,preContactCallbacks=true,continuousAllowed=true});
            try{
                var wall=w.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Static});
                var shot=w.CreateBody(new PhysicsBodyDefinition(false){
                    type=PhysicsBody.BodyType.Dynamic,position=new Vector2(-.9f,0),
                    linearVelocity=new Vector2(110,0),fastCollisionsAllowed=true});
                wall.CreateShape(PolygonGeometry.CreateBox(new Vector2(.03f,2),0,false),new PhysicsShapeDefinition(false));
                var b=shot.CreateShape(CircleGeometry.Create(.025f),new PhysicsShapeDefinition(false){
                    preContactCallbacks=true,contactFilterCallbacks=true});
                b.callbackTarget=this;
                w.Simulate(1f/60);
                Number(filtered);Number(prepared);Number(ccd);
                Vector(shot.position);Vector(shot.linearVelocity);
                if(policy==0)Require(ccd>0&&shot.position.x<0,"sweep hit");
                else Require(shot.position.x>0,"sweep released");
            }finally{w.Destroy();}
        }
    }
    sealed class Seed {public int value=41;public Seed(){}}
    void LazyValues()
    {
        var constructed=new Lazy<Seed>();
        Require(!constructed.IsValueCreated&&constructed.Value.value==41,"default construction");
        Require(ReferenceEquals(constructed.Value,constructed.Value),"default identity");
        var zero=new Lazy<int>(false);
        Require(zero.Value==0&&zero.IsValueCreated,"default int");
        var calls=0;
        var lazy=new Lazy<int>(()=>{++calls;return 73;});
        Require(!lazy.IsValueCreated&&calls==0,"deferred factory");
        Require(lazy.ToString()=="Value is not created."&&!lazy.IsValueCreated,"lazy format");
        Require(lazy.Value==73&&lazy.Value==73&&calls==1&&lazy.ToString()=="73","once");
        var vector=new Lazy<Vector2>(()=>Vector2.up,System.Threading.LazyThreadSafetyMode.None);
        var copy=vector.Value;
        copy.y=43;
        Require(vector.Value==Vector2.up,"value type copy");
        var empty=new Lazy<Seed>(()=>null,true);
        Require(empty.Value==null&&empty.IsValueCreated,"null cached");
        int bad=0,seen=0;
        var cached=new Lazy<int>(()=>{bad++;throw new InvalidOperationException("fault");},false);
        for(int i=0;i<2;i++){
            try{Number(cached.Value);}
            catch(InvalidOperationException){seen++;}
        }
        Require(bad==1&&seen==2&&!cached.IsValueCreated,"factory failure cached");
        int tries=0;
        var retry=new Lazy<int>(()=>{
            if(tries++==0)throw new InvalidOperationException("transient");
            return 89;
        },System.Threading.LazyThreadSafetyMode.PublicationOnly);
        try{Number(retry.Value);}
        catch(InvalidOperationException){seen++;}
        Require(!retry.IsValueCreated&&retry.Value==89&&tries==2&&seen==3,"factory retry");
        Lazy<int> cycle=null;
        cycle=new Lazy<int>(()=>cycle.Value);
        try{Number(cycle.Value);}
        catch(InvalidOperationException){seen++;}
        Require(seen==4&&!cycle.IsValueCreated,"recursive factory");
        Lazy<int> recursive=null;
        int depth=0;
        recursive=new Lazy<int>(()=>++depth==1?recursive.Value+1:54,System.Threading.LazyThreadSafetyMode.PublicationOnly);
        Require(recursive.Value==54&&recursive.Value==54&&depth==2,"recursive publish");
        Number(calls);Number(seen);Number(bad);Number(tries);Number(recursive.Value);
    }
    void DegenerateHull()
    {
        var v=new[]{Vector2.zero,Vector2.right,2*Vector2.right,Vector2.one,Vector2.up};
        foreach(int n in new[]{0,1,2,3,4,5}){
            PolygonGeometry g=default;
            g.radius=.1f;g.count=n;for(int i=0;i<n;i++)g.vertices[i]=v[i];
            var checkedGeometry=g.Validate();
            var shifted=PolygonGeometry.Create(new ReadOnlySpan<Vector2>(v,0,n),.1f,new PhysicsTransform(new Vector2(4,5),PhysicsRotate.identity));
            Require(checkedGeometry.count==(n<4?0:n-1)&&shifted.count==checkedGeometry.count,"polygon hull");
            Number(checkedGeometry.count);Number(checkedGeometry.radius);Vector(checkedGeometry.centroid);
            Number(shifted.count);Number(shifted.radius);Vector(shifted.centroid);
        }
    }
    int changes,updates;
    Transform subject;
    PhysicsBody subjectBody;
    public void OnTransformChanged(PhysicsEvents.TransformChangeEvent evt){
        if(evt.transform==subject)changes++;
    }
    public void OnBodyUpdate2D(PhysicsEvents.BodyUpdateEvent evt){
        if(evt.body==subjectBody)updates++;
    }
    void Views()
    {
        var world=PhysicsWorld.Create(new PhysicsWorldDefinition(false){
            gravity=Vector2.zero,simulationType=PhysicsWorld.SimulationType.Script,autoBodyUpdateCallbacks=false});
        var tracker=new GameObject("Observed");
        subject=tracker.transform;
        try{
            PhysicsWorld.RegisterTransformChange(subject,this);
            try{
                PhysicsWorld.CheckTransformChanges();
                changes=0;
                subject.position=new Vector3(-1,7,0);
                PhysicsWorld.CheckTransformChanges();
                Number(changes);
            }finally{PhysicsWorld.UnregisterTransformChange(subject,this);}
            subject.position=Vector3.zero;PhysicsWorld.CheckTransformChanges();
            Number(changes);
            var platform=world.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Static});
            using(var vertices=new NativeArray<Vector2>(new[]{
                new Vector2(-5,-2),new Vector2(-4,-1),new Vector2(-3,-2),
                new Vector2(-2,-1),new Vector2(-1,-2),new Vector2(0,-1)},Allocator.Temp)){
                var line=new ChainGeometry(vertices);
                Require(line.isValid&&line.vertices.Length==6,"borrowed chain");
                var bounds=line.CalculateAABB(PhysicsTransform.identity);
                Vector(bounds.lowerBound);Vector(bounds.upperBound);
                Vector(line.ClosestPoint(new Vector2(-3.5f,-1.4f)));
                var chain=platform.CreateChain(line,new PhysicsChainDefinition(false){isLoop=false});
                Require(chain.isValid&&chain.body==platform&&chain.world==world,"open chain");
                Number(chain.segmentCount);
                using(var segments=chain.GetSegments(Allocator.Temp)){
                    Require(segments.Length==chain.segmentCount,"chain segment list");
                    for(int i=0;i<segments.Length;i++)Number(chain.GetSegmentIndex(segments[i]));
                }
                chain.friction=.35f;chain.bounciness=.4f;
                Number(chain.friction);Number(chain.bounciness);
                var edit=vertices;
                edit[2]=new Vector2(-3,-3);
                Vector(line.vertices[2]);
                chain.UpdateVertices(line.vertices,false);
                Vector(chain.aabb.lowerBound);Vector(chain.aabb.upperBound);
                Require(chain.Destroy(),"remove chain");
            }
            var composer=PhysicsComposer.Create(Allocator.Temp);
            try{
                var rect=PolygonGeometry.CreateBox(new Vector2(4,2),0,false);
                composer.AddLayer(rect,PhysicsTransform.identity,PhysicsComposer.Operation.OR,0,.05f,false);
                using(var contours=composer.CreateChainGeometry(out var points,Allocator.Temp))
                using(points){
                    Number(contours.Length);Number(points.Length);
                    for(int i=0;i<contours.Length;i++){
                        var contour=contours[i];
                        Number(contour.vertices.Length);
                        var bounds=contour.CalculateAABB(PhysicsTransform.identity);
                        Vector(bounds.lowerBound);Vector(bounds.upperBound);
                    }
                }
            }finally{composer.Destroy();}
            var mover=world.CreateBody(new PhysicsBodyDefinition(false){
                type=PhysicsBody.BodyType.Dynamic,position=new Vector2(2,-1),linearVelocity=new Vector2(6,3)});
            mover.callbackTarget=this;
            subjectBody=mover;
            for(int i=0;i<3;i++){
                world.Simulate(1f/30);
                using(var targets=world.GetBodyUpdateCallbackTargets(Allocator.Temp)){
                    var changed=targets.bodyUpdateCallbackTargets;
                    Number(changed.Length);
                    for(int j=0;j<changed.Length;j++){
                        var item=changed[j];
                        Require(item.bodyTarget==this&&item.bodyUpdateEvent.body==mover,"body update target");
                        Vector(item.bodyUpdateEvent.transform.position);
                        item.bodyTarget.OnBodyUpdate2D(item.bodyUpdateEvent);
                    }
                }
                using(var targets=world.GetJointThresholdCallbackTargets(Allocator.Temp))
                    Number(targets.jointThresholdCallbackTargets.Length);
                world.SendBodyUpdateCallbacks();
                Number(updates);
                if(i==1)mover.callbackTarget=null;
            }
        }finally{world.Destroy();Destroy(tracker);}
    }
    PhysicsWorld gallery;
    int painted,waited;
    void Frame(PhysicsTransform t,float depth,Color ink){
        Vector(t.position);Vector(t.rotation.direction);
        Number(depth);Number(ink.r);Number(ink.g);Number(ink.b);Number(ink.a);
    }
    void Painted(PhysicsWorld w,ref PhysicsWorld.DrawResults data){
        if(w!=gallery||painted!=0||!data.isValid)return;
        try{
            painted++;
            var area=data.polygonGeometrySpan;
            var discs=data.circleGeometrySpan;
            var pills=data.capsuleGeometrySpan;
            var edges=data.lineSpan;
            var spots=data.pointSpan;
            Number(area.Length);Number(discs.Length);Number(pills.Length);Number(edges.Length);Number(spots.Length);
            Require(data.circleGeometryArray.Length==discs.Length&&data.polygonGeometryArray.Length==area.Length,"area buffers");
            Require(data.capsuleGeometryArray.Length==pills.Length&&data.lineArray.Length==edges.Length&&data.pointArray.Length==spots.Length,"detail buffers");
            for(int i=0;i<area.Length;i++){
                var x=area[i];Frame(x.transform,x.elementDepth,x.color);
                Number((int)x.drawFillOptions);Number(x.radius);Number(x.count);
                Vector(x.p0);Vector(x.p1);Vector(x.p2);Vector(x.p3);
            }
            for(int i=0;i<discs.Length;i++){
                var x=discs[i];Frame(x.transform,x.elementDepth,x.color);
                Number((int)x.drawFillOptions);Number(x.radius);Vector(data.circleGeometryArray[i].transform.position);
            }
            for(int i=0;i<pills.Length;i++){
                var x=pills[i];Frame(x.transform,x.elementDepth,x.color);
                Number((int)x.drawFillOptions);Number(x.radius);Number(x.length);
            }
            for(int i=0;i<edges.Length;i++){
                var x=edges[i];Frame(x.transform,x.elementDepth,x.color);Number(x.length);
            }
            for(int i=0;i<spots.Length;i++){
                var x=spots[i];Vector(x.position);Number(x.radius);Number(x.elementDepth);Number(x.color.g);
            }
        }catch(Exception e){failure=e.Message;}
    }
    void Gallery(){
        gallery=PhysicsWorld.Create(new PhysicsWorldDefinition(false){simulationType=PhysicsWorld.SimulationType.Script});
        gallery.drawTarget=PhysicsWorld.DrawTarget.GameView;
        gallery.drawOptions=PhysicsWorld.DrawOptions.AllCustom|PhysicsWorld.DrawOptions.AllShapes|PhysicsWorld.DrawOptions.AllBodies|PhysicsWorld.DrawOptions.AllShapeBounds;
        var fixture=gallery.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Static,position=new Vector2(-2,-3)});
        fixture.drawDepth=2;
        var mark=fixture.CreateShape(CircleGeometry.Create(.5f,new Vector2(.25f,.25f)),new PhysicsShapeDefinition(false));
        mark.customColor=new Color32(88,104,192,255);
        fixture.CreateShape(CapsuleGeometry.Create(new Vector2(1,2),new Vector2(1,-1),.5f),new PhysicsShapeDefinition(false));
        fixture.CreateShape(PolygonGeometry.CreateBox(new Vector2(1,2),.125f,false),new PhysicsShapeDefinition(false));
        var other=gallery.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Dynamic,position=new Vector2(-3,2)});
        other.CreateShape(CircleGeometry.Create(.45f),new PhysicsShapeDefinition(false));
        var third=gallery.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Kinematic,position=new Vector2(3,1)});
        third.CreateShape(CircleGeometry.Create(.1f),new PhysicsShapeDefinition(false));
        other.CreateShape(CircleGeometry.Create(.3f,new Vector2(-1,-1)),new PhysicsShapeDefinition(false));
        gallery.drawFillOptions=PhysicsWorld.DrawFillOptions.All;
        gallery.drawDepth=.75f;
        gallery.drawThickness=1.25f;
        gallery.drawFillAlpha=.35f;
        gallery.drawPointScale=1.5f;
        gallery.autoClearCustom=false;
        PhysicsEvents.WorldDrawResults+=Painted;
        var a=new Vector2(-1,2);
        var b=new Vector2(2,-2);
        var t=new PhysicsTransform(new Vector2(2,-1),PhysicsRotate.FromDegrees(90));
        var c=new Color(.25f,.5f,.75f,1);
        gallery.DrawGeometry(CircleGeometry.Create(.4f,new Vector2(.5f,.6f)),t,c,0,PhysicsWorld.DrawFillOptions.All);
        gallery.DrawCircle(b,.6f,Color.red);
        gallery.DrawGeometry(PolygonGeometry.CreateBox(new Vector2(1,2),.1f,PhysicsTransform.identity,false),t,Color.green);
        gallery.DrawGeometry(CapsuleGeometry.Create(a,b,.5f),t,Color.yellow);
        gallery.DrawLine(a,b,Color.cyan);
        gallery.DrawPoint(b,.25f,c);
        Number(PhysicsWorld.alwaysDrawWorlds?1:0);Number((int)PhysicsWorld.renderingMode);Number(PhysicsWorld.isRenderingAllowed?1:0);
    }
    void Update(){
        if(complete||!string.IsNullOrEmpty(failure))return;
        if(painted==0&&++waited<20)return;
        PhysicsEvents.WorldDrawResults-=Painted;
        Require(painted==1,"world drawing");Number(painted);
        gallery.ClearDraw();
        gallery.Destroy();
        complete=true;
    }
    void Billboards()
    {
        var layer=new GameObject("Particles");
        var p=layer.AddComponent<ParticleSystem>();
        p.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
        var m=p.main;
        m.maxParticles=320;
        m.startLifetime=float.MaxValue;
        m.startSpeed=0f;
        m.playOnAwake=false;
        var emission=p.emission;emission.enabled=false;
        var shape=p.shape;shape.enabled=false;
        var b=new ParticleSystem.Particle[320];
        p.Emit(b.Length);
        Require(p.GetParticles(b)==b.Length,"emit");
        for(int i=0;i<b.Length;i++){
            b[i].position=new Vector3(i*.03125f,0,0);
            b[i].remainingLifetime=float.MaxValue;
        }
        p.SetParticles(b,b.Length);
        p.Pause();
        for(int i=0;i<8;i++){
            var n=p.GetParticles(b);
            Number(n);
            Require(n==b.Length,"paused particle count");
            for(int j=0;j<n;j++){
                b[j].position+=Vector3.right;
                b[j].velocity=Vector3.down;
            }
            p.SetParticles(b,n);
            b[0].position=Vector3.zero;
        }
        Require(p.GetParticles(b)==b.Length,"retained particles");
        bool unbounded=true;
        for(int i=0;i<b.Length;i++){
            unbounded&=float.IsInfinity(b[i].startLifetime)&&b[i].startLifetime>0&&
                    float.IsInfinity(b[i].remainingLifetime)&&b[i].remainingLifetime>0;
            Number(b[i].position.x);
            Number(b[i].velocity.y);
        }
        Require(unbounded,"unbounded particle lifetimes");
        p.Simulate(.125f,false,false,false);
        Number(p.GetParticles(b));Number(b[0].position.y);
        Destroy(layer);
    }
    // Write each joint definition as a whole, then read it back after
    // the native constraint has had a chance to clamp and simulate.
    void WholeJoints()
    {
        var w=PhysicsWorld.Create(new PhysicsWorldDefinition(false){
            gravity=Vector2.zero,simulationType=PhysicsWorld.SimulationType.Script});
        try{
            var a=w.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Static});
            var b=w.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Dynamic,position=Vector2.right*2});
            b.CreateShape(CircleGeometry.Create(.25f),new PhysicsShapeDefinition(false));
            var other=w.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Dynamic});
            var left=new PhysicsTransform(new Vector2(.25f,.5f),PhysicsRotate.FromDegrees(15));
            var right=new PhysicsTransform(new Vector2(-.75f,-.25f),PhysicsRotate.FromDegrees(-30));
            {
                var h=PhysicsDistanceJoint.Create(w,new PhysicsDistanceJointDefinition(false){bodyA=a,bodyB=b});
                var d=h.definition;
                d.bodyA=other;
                d.localAnchorA=left;d.localAnchorB=right;
                d.autoAnchorA=true;
                d.autoAnchorB=false;
                d.autoDistance=true;
                d.enableSpring=true;
                d.enableMotor=true;
                d.enableLimit=true;
                d.worldDrawing=false;
                d.collideConnected=true;
                d.distance=2.25f;
                d.springFrequency=3f;
                d.springDamping=0.5f;
                d.springLowerForce=-5f;
                d.springUpperForce=9f;
                d.motorSpeed=24f;
                d.maxMotorForce=5.5f;
                d.minDistanceLimit=0.75f;
                d.maxDistanceLimit=3.75f;
                d.forceThreshold=520f;
                d.torqueThreshold=640f;
                d.tuningFrequency=8f;
                d.tuningDamping=1.75f;
                d.drawScale=1.75f;
                h.definition=d;
                w.Simulate(1f/60);
                d=h.definition;
                Require(h.isValid&&d.bodyA==a&&d.bodyB==b,"Distance bodies");
                Vector(d.localAnchorA.position);Number(d.localAnchorA.rotation.radians);
                Vector(d.localAnchorB.position);Number(d.localAnchorB.rotation.radians);
                Number(d.autoAnchorA?1:0);
                Number(d.autoAnchorB?1:0);
                Number(d.autoDistance?1:0);
                Number(d.enableSpring?1:0);
                Number(d.enableMotor?1:0);
                Number(d.enableLimit?1:0);
                Number(d.worldDrawing?1:0);
                Number(d.collideConnected?1:0);
                Number(d.distance);
                Number(d.springFrequency);
                Number(d.springDamping);
                Number(d.springLowerForce);
                Number(d.springUpperForce);
                Number(d.motorSpeed);
                Number(d.maxMotorForce);
                Number(d.minDistanceLimit);
                Number(d.maxDistanceLimit);
                Number(d.forceThreshold);
                Number(d.torqueThreshold);
                Number(d.tuningFrequency);
                Number(d.tuningDamping);
                Number(d.drawScale);
                h.Destroy();
            }
            {
                var h=PhysicsFixedJoint.Create(w,new PhysicsFixedJointDefinition(false){bodyA=a,bodyB=b});
                var d=h.definition;
                d.bodyA=other;
                d.localAnchorA=left;d.localAnchorB=right;
                d.autoAnchorA=true;
                d.autoAnchorB=false;
                d.worldDrawing=false;
                d.collideConnected=true;
                d.linearFrequency=2.5f;
                d.linearDamping=0.375f;
                d.angularFrequency=3.5f;
                d.angularDamping=0.625f;
                d.forceThreshold=520f;
                d.torqueThreshold=640f;
                d.tuningFrequency=5.5f;
                d.tuningDamping=1.125f;
                d.drawScale=1.75f;
                h.definition=d;
                w.Simulate(1f/60);
                d=h.definition;
                Require(h.isValid&&d.bodyA==a&&d.bodyB==b,"Fixed bodies");
                Vector(d.localAnchorA.position);Number(d.localAnchorA.rotation.radians);
                Vector(d.localAnchorB.position);Number(d.localAnchorB.rotation.radians);
                Number(d.autoAnchorA?1:0);
                Number(d.autoAnchorB?1:0);
                Number(d.worldDrawing?1:0);
                Number(d.collideConnected?1:0);
                Number(d.linearFrequency);
                Number(d.linearDamping);
                Number(d.angularFrequency);
                Number(d.angularDamping);
                Number(d.forceThreshold);
                Number(d.torqueThreshold);
                Number(d.tuningFrequency);
                Number(d.tuningDamping);
                Number(d.drawScale);
                h.Destroy();
            }
            {
                var h=PhysicsHingeJoint.Create(w,new PhysicsHingeJointDefinition(false){bodyA=a,bodyB=b});
                var d=h.definition;
                d.bodyA=other;
                d.localAnchorA=left;d.localAnchorB=right;
                d.autoAnchorA=true;
                d.autoAnchorB=false;
                d.enableUnpinned=true;
                d.enableSpring=true;
                d.enableMotor=true;
                d.enableLimit=true;
                d.worldDrawing=false;
                d.collideConnected=true;
                d.springTargetAngle=33f;
                d.springFrequency=3f;
                d.springDamping=0.5f;
                d.motorSpeed=24f;
                d.maxMotorTorque=4.5f;
                d.lowerAngleLimit=-13f;
                d.upperAngleLimit=40f;
                d.forceThreshold=520f;
                d.torqueThreshold=640f;
                d.tuningFrequency=7f;
                d.tuningDamping=1.5f;
                d.drawScale=1.75f;
                h.definition=d;
                w.Simulate(1f/60);
                d=h.definition;
                Require(h.isValid&&d.bodyA==a&&d.bodyB==b,"Hinge bodies");
                Vector(d.localAnchorA.position);Number(d.localAnchorA.rotation.radians);
                Vector(d.localAnchorB.position);Number(d.localAnchorB.rotation.radians);
                Number(d.autoAnchorA?1:0);
                Number(d.autoAnchorB?1:0);
                Number(d.enableUnpinned?1:0);
                Number(d.enableSpring?1:0);
                Number(d.enableMotor?1:0);
                Number(d.enableLimit?1:0);
                Number(d.worldDrawing?1:0);
                Number(d.collideConnected?1:0);
                Number(d.springTargetAngle);
                Number(d.springFrequency);
                Number(d.springDamping);
                Number(d.motorSpeed);
                Number(d.maxMotorTorque);
                Number(d.lowerAngleLimit);
                Number(d.upperAngleLimit);
                Number(d.forceThreshold);
                Number(d.torqueThreshold);
                Number(d.tuningFrequency);
                Number(d.tuningDamping);
                Number(d.drawScale);
                h.Destroy();
            }
            {
                var h=PhysicsIgnoreJoint.Create(w,new PhysicsIgnoreJointDefinition(){bodyA=a,bodyB=b});
                var d=h.definition;
                d.bodyA=other;
                d.worldDrawing=false;
                h.definition=d;
                w.Simulate(1f/60);
                d=h.definition;
                Require(h.isValid&&d.bodyA==a&&d.bodyB==b,"Ignore bodies");
                Number(d.worldDrawing?1:0);
                h.Destroy();
            }
            {
                var h=PhysicsRelativeJoint.Create(w,new PhysicsRelativeJointDefinition(false){bodyA=a,bodyB=b});
                var d=h.definition;
                d.bodyA=other;
                d.localAnchorA=left;d.localAnchorB=right;
                d.linearVelocity=new Vector2(2,-3);
                d.autoAnchorA=true;
                d.autoAnchorB=false;
                d.worldDrawing=false;
                d.collideConnected=true;
                d.angularVelocity=-43f;
                d.maxForce=3f;
                d.maxTorque=3.5f;
                d.springLinearFrequency=4f;
                d.springAngularFrequency=4.5f;
                d.springLinearDamping=0.875f;
                d.springAngularDamping=1f;
                d.springMaxForce=6f;
                d.springMaxTorque=6.5f;
                d.forceThreshold=520f;
                d.torqueThreshold=640f;
                d.tuningFrequency=8f;
                d.tuningDamping=1.75f;
                d.drawScale=1.75f;
                h.definition=d;
                w.Simulate(1f/60);
                d=h.definition;
                Require(h.isValid&&d.bodyA==a&&d.bodyB==b,"Relative bodies");
                Vector(d.localAnchorA.position);Number(d.localAnchorA.rotation.radians);
                Vector(d.localAnchorB.position);Number(d.localAnchorB.rotation.radians);
                Vector(d.linearVelocity);
                Number(d.autoAnchorA?1:0);
                Number(d.autoAnchorB?1:0);
                Number(d.worldDrawing?1:0);
                Number(d.collideConnected?1:0);
                Number(d.angularVelocity);
                Number(d.maxForce);
                Number(d.maxTorque);
                Number(d.springLinearFrequency);
                Number(d.springAngularFrequency);
                Number(d.springLinearDamping);
                Number(d.springAngularDamping);
                Number(d.springMaxForce);
                Number(d.springMaxTorque);
                Number(d.forceThreshold);
                Number(d.torqueThreshold);
                Number(d.tuningFrequency);
                Number(d.tuningDamping);
                Number(d.drawScale);
                h.Destroy();
            }
            {
                var h=PhysicsSliderJoint.Create(w,new PhysicsSliderJointDefinition(false){bodyA=a,bodyB=b});
                var d=h.definition;
                d.bodyA=other;
                d.localAnchorA=left;d.localAnchorB=right;
                d.autoAnchorA=true;
                d.autoAnchorB=false;
                d.autoAxis=true;
                d.enableSpring=true;
                d.enableMotor=true;
                d.enableLimit=true;
                d.worldDrawing=false;
                d.collideConnected=true;
                d.springTargetTranslation=2.5f;
                d.springFrequency=3f;
                d.springDamping=0.5f;
                d.motorSpeed=24f;
                d.maxMotorForce=4.5f;
                d.lowerTranslationLimit=-1.5f;
                d.upperTranslationLimit=2.5f;
                d.forceThreshold=520f;
                d.torqueThreshold=640f;
                d.tuningFrequency=7f;
                d.tuningDamping=1.5f;
                d.drawScale=1.75f;
                h.definition=d;
                w.Simulate(1f/60);
                d=h.definition;
                Require(h.isValid&&d.bodyA==a&&d.bodyB==b,"Slider bodies");
                Vector(d.localAnchorA.position);Number(d.localAnchorA.rotation.radians);
                Vector(d.localAnchorB.position);Number(d.localAnchorB.rotation.radians);
                Number(d.autoAnchorA?1:0);
                Number(d.autoAnchorB?1:0);
                Number(d.autoAxis?1:0);
                Number(d.enableSpring?1:0);
                Number(d.enableMotor?1:0);
                Number(d.enableLimit?1:0);
                Number(d.worldDrawing?1:0);
                Number(d.collideConnected?1:0);
                Number(d.springTargetTranslation);
                Number(d.springFrequency);
                Number(d.springDamping);
                Number(d.motorSpeed);
                Number(d.maxMotorForce);
                Number(d.lowerTranslationLimit);
                Number(d.upperTranslationLimit);
                Number(d.forceThreshold);
                Number(d.torqueThreshold);
                Number(d.tuningFrequency);
                Number(d.tuningDamping);
                Number(d.drawScale);
                h.Destroy();
            }
            {
                var h=PhysicsWheelJoint.Create(w,new PhysicsWheelJointDefinition(false){bodyA=a,bodyB=b});
                var d=h.definition;
                d.bodyA=other;
                d.localAnchorA=left;d.localAnchorB=right;
                d.autoAnchorA=true;
                d.autoAnchorB=false;
                d.autoAxis=true;
                d.enableSpring=true;
                d.enableMotor=true;
                d.enableLimit=true;
                d.worldDrawing=false;
                d.collideConnected=true;
                d.springFrequency=2.5f;
                d.springDamping=0.375f;
                d.motorSpeed=24f;
                d.maxMotorTorque=4f;
                d.lowerTranslationLimit=-1.5f;
                d.upperTranslationLimit=2.5f;
                d.forceThreshold=520f;
                d.torqueThreshold=640f;
                d.tuningFrequency=6.5f;
                d.tuningDamping=1.375f;
                d.drawScale=1.75f;
                h.definition=d;
                w.Simulate(1f/60);
                d=h.definition;
                Require(h.isValid&&d.bodyA==a&&d.bodyB==b,"Wheel bodies");
                Vector(d.localAnchorA.position);Number(d.localAnchorA.rotation.radians);
                Vector(d.localAnchorB.position);Number(d.localAnchorB.rotation.radians);
                Number(d.autoAnchorA?1:0);
                Number(d.autoAnchorB?1:0);
                Number(d.autoAxis?1:0);
                Number(d.enableSpring?1:0);
                Number(d.enableMotor?1:0);
                Number(d.enableLimit?1:0);
                Number(d.worldDrawing?1:0);
                Number(d.collideConnected?1:0);
                Number(d.springFrequency);
                Number(d.springDamping);
                Number(d.motorSpeed);
                Number(d.maxMotorTorque);
                Number(d.lowerTranslationLimit);
                Number(d.upperTranslationLimit);
                Number(d.forceThreshold);
                Number(d.torqueThreshold);
                Number(d.tuningFrequency);
                Number(d.tuningDamping);
                Number(d.drawScale);
                h.Destroy();
            }
        }finally{w.Destroy();}
    }
    void JointFrames(PhysicsTransform a,PhysicsTransform b,bool autoA,bool autoB,bool autoAxis)
    {
        Vector(a.position);Vector(a.rotation.direction);
        Vector(b.position);Vector(b.rotation.direction);
        Number(autoA?1:0);Number(autoB?1:0);Number(autoAxis?1:0);
    }
    void SmallGaps()
    {
        var w=PhysicsWorld.Create(new PhysicsWorldDefinition(false){
            gravity=Vector2.zero,simulationType=PhysicsWorld.SimulationType.Script});
        try{
            var a=w.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Static});
            var b=w.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Dynamic});
            var slop=PhysicsWorld.linearSlop;
            foreach(float angle in new[]{0f,90f}){
                a.rotation=PhysicsRotate.FromDegrees(angle);
                foreach(float gap in new[]{0f,.00000003f,.45f*slop,.999f*slop,slop,2f*slop}){
                    b.position=new Vector2(0,gap);
                    var slider=PhysicsSliderJoint.Create(w,new PhysicsSliderJointDefinition(false){bodyA=a,bodyB=b,autoAxis=true});
                    var wheel=PhysicsWheelJoint.Create(w,new PhysicsWheelJointDefinition(false){bodyA=a,bodyB=b,autoAxis=true});
                    var first=slider.definition.localAnchorA.rotation.direction;
                    var second=wheel.definition.localAnchorA.rotation.direction;
                    var axis=a.rotation.RotateVector(first);
                    Vector(first);Vector(second);Vector(axis);
                    Require((second-first).sqrMagnitude<1e-9f&&(axis-(gap<slop?Vector2.right:Vector2.up)).sqrMagnitude<1e-9f,"axis at slop");
                    wheel.Destroy();slider.Destroy();
                }
            }
            var card=PolygonGeometry.CreateBox(new Vector2(.002f,.4f));
            var shape=b.CreateShape(card);
            Number(b.mass);
            Require(shape.isValid&&Mathf.Abs(b.mass-.0008f)<1e-8f,"thin box mass");
            for(int i=0;i<17;i++){
                float rad=i==0?PhysicsMath.PI*.5f:i*.1839f-1.45f;
                PhysicsMath.CosSin(rad,out float c,out float s);
                var q=PhysicsRotate.FromRadians(rad);
                Vector(q.direction);Number(c);Number(s);
                Require((q.direction-new Vector2(c,s)).sqrMagnitude<1e-10f&&(i!=0||c==0f),"rotation");
            }
        }finally{w.Destroy();}
    }
    void ShortSweeps()
    {
        foreach(bool back in new[]{false,true}){
            foreach(float safety in new[]{0f,.1f,.25f,.5f}){
                foreach(float travel in new[]{.06f,.12f,.2f,.26f,.51f}){
                    var w=PhysicsWorld.Create(new PhysicsWorldDefinition(false){
                        gravity=Vector2.zero,continuousAllowed=true,simulationType=PhysicsWorld.SimulationType.Script});
                    try{
                        float side=back?-1f:1f;
                        using var points=new NativeArray<Vector2>(new[]{new Vector2(20*side,0),new Vector2(10*side,0),
                            new Vector2(-10*side,0),new Vector2(-20*side,0)},Allocator.Temp);
                        var ground=w.CreateBody();
                        var chain=ground.CreateChain(new ChainGeometry(points),new PhysicsChainDefinition{isLoop=false});
                        var body=w.CreateBody(new PhysicsBodyDefinition(false){
                            type=PhysicsBody.BodyType.Dynamic,collisionThreshold=safety,
                            position=new Vector2(0f,1f+travel*.4f),linearVelocity=new Vector2(0f,-travel*60f)});
                        body.CreateShape(PolygonGeometry.CreateBox(Vector2.one*2));
                        w.Simulate(1f/60);
                        var height=body.position.y;
                        Number(height);
                        Require(chain.isValid&&(height>=1f)==(!back&&travel>safety),"one-sided sweep");
                    }finally{w.Destroy();}
                }
            }
        }
    }
    void AutomaticAnchors()
    {
        var w=PhysicsWorld.Create(new PhysicsWorldDefinition(false){
            gravity=Vector2.zero,simulationType=PhysicsWorld.SimulationType.Script});
        try{
            var a=w.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Static});
            var b=w.CreateBody(new PhysicsBodyDefinition(false){type=PhysicsBody.BodyType.Dynamic,position=Vector2.right*3});
            var left=new PhysicsTransform(new Vector2(.25f,.5f),PhysicsRotate.FromDegrees(15));
            var right=new PhysicsTransform(new Vector2(-.75f,-.25f),PhysicsRotate.FromDegrees(-30));
            for(int i=0;i<16;i++){
                if(i==8){
                    a.rotation=PhysicsRotate.FromDegrees(-25);
                    b.rotation=PhysicsRotate.FromDegrees(65);
                }
                bool autoA=(i&1)!=0,autoB=(i&2)!=0,extra=(i&4)!=0;
                var distance=PhysicsDistanceJoint.Create(w,new PhysicsDistanceJointDefinition(false){
                    bodyA=a,bodyB=b,localAnchorA=left,localAnchorB=right,
                    autoAnchorA=autoA,autoAnchorB=autoB,autoDistance=extra,distance=.875f});
                var d=distance.definition;
                JointFrames(d.localAnchorA,d.localAnchorB,d.autoAnchorA,d.autoAnchorB,d.autoDistance);
                Number(d.distance);distance.Destroy();
                var slider=PhysicsSliderJoint.Create(w,new PhysicsSliderJointDefinition(false){
                    bodyA=a,bodyB=b,localAnchorA=left,localAnchorB=right,autoAnchorA=autoA,autoAnchorB=autoB,autoAxis=extra});
                var s=slider.definition;
                JointFrames(s.localAnchorA,s.localAnchorB,s.autoAnchorA,s.autoAnchorB,s.autoAxis);
                slider.Destroy();
                var wheel=PhysicsWheelJoint.Create(w,new PhysicsWheelJointDefinition(false){
                    bodyA=a,bodyB=b,localAnchorA=left,localAnchorB=right,autoAnchorA=autoA,autoAnchorB=autoB,autoAxis=extra});
                var q=wheel.definition;
                JointFrames(q.localAnchorA,q.localAnchorB,q.autoAnchorA,q.autoAnchorB,q.autoAxis);
                wheel.Destroy();
            }
        }finally{w.Destroy();}
    }
    void Start(){
        try{Drawing();Layout();Simulate();Fluids();Character();Paths();Writer();Rewind();ContactPolicies();Fragment();Pivot();FastProjectiles();LazyValues();DegenerateHull();Views();Billboards();WholeJoints();AutomaticAnchors();SmallGaps();ShortSweeps();Gallery();}
        catch(Exception e){failure=e.Message;Debug.LogError(e);}
    }
}
#endif
