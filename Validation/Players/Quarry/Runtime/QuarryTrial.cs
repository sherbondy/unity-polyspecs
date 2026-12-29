using System;
using UnityEngine;
using Unity.Collections;
using Unity.Jobs;
using UnityEngine.LowLevelPhysics;
// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class QuarryTrial : MonoBehaviour
{
    public BoxCollider box;
    public SphereCollider sphere;
    public CapsuleCollider drum;
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[12288];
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

    void Snapshot()
    {
        GeometryHolder first = box.GeometryHolder;
        GeometryHolder second = sphere.GeometryHolder;
        GeometryHolder last = drum.GeometryHolder;
        Note((int)first.Type); Note((int)second.Type); Note((int)last.Type);
        Note(first.As<BoxGeometry>().HalfExtents);
        Note(second.As<SphereGeometry>().Radius);
        var capsule = last.As<CapsuleGeometry>();
        Note(capsule.Radius); Note(capsule.HalfLength);
        Note(box.GetGeometry<BoxGeometry>().HalfExtents);
        Note(sphere.GetGeometry<SphereGeometry>().Radius);
        Note(drum.GetGeometry<CapsuleGeometry>().HalfLength);
        bool mismatch = false;
        try { box.GetGeometry<SphereGeometry>(); }
        catch (InvalidOperationException) { mismatch = true; }
        Check(mismatch,"Mismatched geometry");

        var saved = first.As<BoxGeometry>();
        saved.HalfExtents = Vector3.one * 1.25f;
        var copy = GeometryHolder.Create(saved);
        saved.HalfExtents = Vector3.one * 2;
        Note(copy.As<BoxGeometry>().HalfExtents);
        Note(saved.HalfExtents);
        Note((int)saved.GeometryType);
        Note((int)capsule.GeometryType);
        var ball = new SphereGeometry(.3f);
        Note((int)ball.GeometryType);
        ball.Radius = .75f;
        capsule.HalfLength = .45f;
        capsule.Radius = .25f;
        Note(ball.Radius); Note(capsule.HalfLength); Note(capsule.Radius);

        var old = box.size;
        box.size = new Vector3(4,3,2);
        Physics.SyncTransforms();
        Note(box.GetGeometry<BoxGeometry>().HalfExtents);
        Note(first.As<BoxGeometry>().HalfExtents);
        box.size = old;
        Physics.SyncTransforms();
        End();
    }

    void FindNearest(bool usePose)
    {
        const int n = 72;
        using var jobs = new NativeArray<ClosestPointCommand>(n + 2,Allocator.TempJob);
        using var answers = new NativeArray<Vector3>(n + 2,Allocator.TempJob);
        var input = jobs.GetSubArray(1,n);
        var output = answers.GetSubArray(1,n);
        var storage = answers;
        storage[0] = new Vector3(-77,-8,3);
        storage[n+1] = new Vector3(55,7,-4);
        for (int i=0;i<n;i++) {
            Collider c = i%3==0 ? (Collider)box : i%3==1 ? sphere : drum;
            var t = c.transform;
            var position = usePose ? t.position : new Vector3(.25f*(i%4-2),-.4f,.5f);
            var rotation = usePose ? t.rotation : Quaternion.Euler(i*2,i*11,i*7);
            var scale = usePose ? t.lossyScale : new Vector3(.5f+i%4,.75f+(i%3)*.1f,1.5f);
            var point = position + new Vector3(i%7-3,(i*11)%9-4,i%5-2);
            if (i%8==0) point = position;
            ClosestPointCommand cmd;
            switch (i%4) {
                case 0:
                    cmd = new ClosestPointCommand(point,c,position,rotation,scale);
                    break;
                case 1:
                    cmd = new ClosestPointCommand(point,c.GetEntityId(),position,rotation,scale);
                    break;
                default:
                    cmd = new ClosestPointCommand();
                    cmd.colliderEntityId = c.GetEntityId();
                    cmd.point = point; cmd.position = position; cmd.rotation = rotation; cmd.scale = scale;
                    break;
            }
            Check(cmd.colliderEntityId==c.GetEntityId(),"Command target");
            Note(cmd.point); Note(cmd.position); Note(cmd.rotation); Note(cmd.scale);
            input[i] = cmd;
        }
        var firstInput = input.GetSubArray(0,36);
        var firstOutput = output.GetSubArray(0,36);
        var lastInput = input.GetSubArray(36,36);
        var lastOutput = output.GetSubArray(36,36);
        var a = ClosestPointCommand.ScheduleBatch(firstInput,firstOutput,6);
        var b = ClosestPointCommand.ScheduleBatch(lastInput,lastOutput,5,a);
        b.Complete();
        Check(a.IsCompleted && b.IsCompleted,"Point dependencies");
        Note(answers[0]);
        for (int i=0;i<n;i++) Note(output[i]);
        Note(answers[n+1]);
        End();
    }

    // Vary the gap and the pair order. Keep the two arrays independent
    // of the scene so the query cannot rely on contacts from Simulate.
    void Manifolds(float gap, float skin, bool reverse)
    {
        const int n = 37;
        using var a = new NativeArray<GeometryHolder>(n,Allocator.TempJob);
        using var b = new NativeArray<GeometryHolder>(n,Allocator.TempJob);
        using var p = new NativeArray<ImmediateTransform>(n,Allocator.TempJob);
        using var q = new NativeArray<ImmediateTransform>(n,Allocator.TempJob);
        using var hits = new NativeArray<ImmediateContact>(n*8+2,Allocator.TempJob);
        using var counts = new NativeArray<int>(n+2,Allocator.TempJob);
        var left = a; var right = b; var before = p; var after = q;
        var crate = GeometryHolder.Create(new BoxGeometry(Vector3.one*.5f));
        var ball = GeometryHolder.Create(new SphereGeometry(.5f));
        var rod = GeometryHolder.Create(new CapsuleGeometry(.5f,.5f));
        var contact = hits.GetSubArray(1,n*8);
        var perPair = counts.GetSubArray(1,n);
        var sentinel = new ImmediateContact {
            Normal = Vector3.up, Point = new Vector3(2,3,4), Separation = 123
        };
        contact[contact.Length-1] = sentinel;
        for (int i=0;i<n;i++) {
            var one = i%5==1 || i%5==4 ? rod : i%5==2 || i%5==3 ? crate : ball;
            var two = i%5==2 || i%5==4 ? crate : ball;
            var origin = new Vector3(i%7,0,i%9);
            var step = new Vector3(0,1+gap+(i%3)*.015f,0);
            var x = new ImmediateTransform { Position = origin, Rotation = Quaternion.identity };
            var y = new ImmediateTransform { Position = origin + step, Rotation = Quaternion.identity };
            left[i] = reverse ? two : one; right[i] = reverse ? one : two;
            before[i] = reverse ? y : x; after[i] = reverse ? x : y;
            Note(before[i].Position); Note(after[i].Rotation);
        }
        int written = ImmediatePhysics.GenerateContacts(a.AsReadOnly(),b.AsReadOnly(),p.AsReadOnly(),
            q.AsReadOnly(),n,contact,perPair,skin);
        Check(written >= 0 && written < contact.Length,"Contact capacity");
        Note(written);
        int start = 0;
        for (int i=0;i<n;i++) {
            int length = perPair[i];
            Note(length);
            Check(length>=0 && length<=4 && start+length<=written,"Contact range");
            for (int j=0;j<4;j++) {
                var h = j<length ? contact[start+j] : default;
                Note(h.Normal); Note(h.Point); Note(h.Separation);
            }
            start += length;
        }
        Check(start==written,"Contact totals");
        Note(contact[contact.Length-1].Normal); Note(contact[contact.Length-1].Point);
        Note(contact[contact.Length-1].Separation);
        End();
    }

    void Start()
    {
        Physics.SyncTransforms();
        Snapshot();
        FindNearest(true);
        FindNearest(false);
        Manifolds(-.25f,.01f,false);
        Manifolds(-.25f,.01f,true);
        Manifolds(.005f,.01f,false);
        Manifolds(.005f,.04f,true);
        Manifolds(.09f,.01f,false);
        complete = true;
    }
}
