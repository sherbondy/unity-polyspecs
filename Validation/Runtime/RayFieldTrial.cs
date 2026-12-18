using System;
using UnityEngine;

// Cast against a large set and edit the same colliders from nested calls.
// A successful comparison requires both ordered queries and live edits.
public sealed class RayFieldTrial : MonoBehaviour
{
    public BoxCollider moving;
    public Rigidbody compound;
    public int checks;
    public string summary;
    void Fail() => throw new InvalidOperationException("RayField step " + checks);
    void Check(bool ok)
    {
        if (!ok) Fail();
        checks++;
    }

    static bool Occupied(float x)
    {
        return Physics.Raycast(new Vector3(x, 0, -3), Vector3.forward, 4, -1, QueryTriggerInteraction.Ignore);
    }

    void ScanRow()
    {
        for (int i = 0; i < 16; i++)
        {
            Check(Occupied(2 * i));
            Check(!Occupied(2 * i + .75f));
        }
    }

    void ScanVolumes()
    {
        var hits = new RaycastHit[2];
        var colliders = new Collider[2];
        var up = Vector3.up * .3f;
        var half = Vector3.one * .25f;
        for (int i = 0; i < 16; i++)
        {
            var at = new Vector3(i * 2, 2, 0);
            var origin = at - Vector3.forward * 3;
            Check(Physics.SphereCast(origin, .2f, Vector3.forward, out var hit, 4, 1));
            Check(Physics.CapsuleCastNonAlloc(origin - up, origin + up, .2f, Vector3.forward, hits, 4, 1) == 1);
            Check(Physics.BoxCastAll(origin, half, Vector3.forward, Quaternion.identity, 4, 1).Length == 1);
            Check(!Physics.SphereCast(origin, .2f, Vector3.forward, out hit, 2, 1));
            Check(Physics.CheckSphere(at, .4f, 1));
            Check(Physics.OverlapCapsule(at - up, at + up, .2f, 1).Length == 1);
            Check(Physics.OverlapBoxNonAlloc(at, half, colliders, Quaternion.identity, 1) == 1);
            Check(!Physics.CheckBox(at, half, Quaternion.identity, 1 << 19));
        }
        Check(compound.SweepTest(Vector3.forward, out _, 5));
        Check(compound.SweepTestAll(Vector3.forward, 5).Length == 2);
        Check(!compound.SweepTest(Vector3.forward, out _, 3));
        Check(compound.SweepTestAll(Vector3.back, 10).Length == 0);
    }

    void Teleport(float x)
    {
        moving.transform.position = new Vector3(x, 0, 0);
    }

    void ResizeThenThrow()
    {
        moving.size = new Vector3(3, 1, 1);
        throw new InvalidOperationException();
    }

    void ChangeMask(bool useExtra)
    {
        moving.gameObject.layer = useExtra ? 19 : 0;
    }

    void DetectChanges()
    {
        ScanRow();
        Teleport(-4);
        Check(!Occupied(0));
        Check(Occupied(-4));
        Check(!Occupied(-3));
        try { ResizeThenThrow(); }
        catch (InvalidOperationException) { Check(Occupied(-3)); }
        ChangeMask(true);
        Check(Physics.Raycast(new Vector3(-4, 0, -3), Vector3.forward, 4, 1 << 19));
        Check(!Physics.Raycast(new Vector3(-4, 0, -3), Vector3.forward, 4, 1));
        ChangeMask(false);
        Check(Occupied(-4));
    }

    void Retire()
    {
        moving.isTrigger = true;
        Check(!Occupied(-4));
        Check(Physics.Raycast(new Vector3(-4, 0, -3), Vector3.forward, 4, -1, QueryTriggerInteraction.Collide));
        moving.isTrigger = false;
        moving.enabled = false;
        Check(!Occupied(-4));
        moving.enabled = true;
        Check(Occupied(-4));
        moving.size = Vector3.one;
        Teleport(0);
    }

    static bool Sync() => Physics.autoSyncTransforms;
    void SetSync(bool enabled) => Physics.autoSyncTransforms = enabled;
    void Deferred()
    {
        SetSync(false);
        Teleport(-5);
        Check(Occupied(0));
        Check(!Occupied(-5));
        Physics.SyncTransforms();
        Check(Occupied(-5));
        Check(!Occupied(0));
        Teleport(0);
        Physics.SyncTransforms();
        Check(Occupied(0));
    }

    public void Evaluate()
    {
        bool sync = Sync();
        SetSync(true);
        DetectChanges();
        Retire();
        ScanRow();
        ScanVolumes();
        Deferred();
        SetSync(sync);
        summary = "RayField PASS";
    }

    void Update()
    {
        if (checks == 0) Evaluate();
    }
}
