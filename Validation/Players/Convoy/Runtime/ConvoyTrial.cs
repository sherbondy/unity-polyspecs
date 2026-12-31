using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Jobs;
using Unity.Jobs;
using Unity.Collections;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ConvoyTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[18];
    public float[] samples = new float[6000];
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
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    // Assemble a fleet under rotated parents. Each scheduled read observes
    // both the world-space pose and the local values written by the move job.
    struct Move : IJobParallelForTransform
    {
        public int step;
        public void Execute(int index, TransformAccess t)
        {
            float n = (index + 1) * .0625f;
            Vector3 offset = new Vector3(n, -.25f, .125f * step);
            Quaternion spin = Quaternion.AngleAxis(30 + step, Vector3.up);
            if ((step & 1) == 0)
            {
                t.position = t.position + offset;
                t.rotation = t.rotation * spin;
            }
            else
            {
                t.localPosition = t.localPosition + offset;
                t.localRotation = spin * t.localRotation;
            }
            t.localScale = new Vector3(1 + n, .5f, 1 + .25f * (step % 4));
        }
    }

    struct Read : IJobParallelForTransform
    {
        [WriteOnly] public NativeArray<Vector3> world, local, scale;
        [WriteOnly] public NativeArray<Quaternion> spin, turn;
        public void Execute(int index, TransformAccess t)
        {
            if (!t.isValid) return;
            world[index] = t.position; local[index] = t.localPosition; scale[index] = t.localScale;
            spin[index] = t.rotation; turn[index] = t.localRotation;
        }
    }

    readonly Transform[] units = new Transform[9];
    TransformAccessArray fleet;
    Read scan;
    void Start()
    {
        fleet = new TransformAccessArray(3);
        scan = new Read {
            world = new NativeArray<Vector3>(9, Allocator.Persistent),
            local = new NativeArray<Vector3>(9, Allocator.Persistent),
            scale = new NativeArray<Vector3>(9, Allocator.Persistent),
            spin = new NativeArray<Quaternion>(9, Allocator.Persistent),
            turn = new NativeArray<Quaternion>(9, Allocator.Persistent)
        };
        var carriers = new Transform[3];
        for (int i = 0; i < carriers.Length; i++)
        {
            var carrier = carriers[i] = new GameObject("Lane" + i).transform;
            carrier.SetParent(transform, false);
            carrier.localRotation = Quaternion.Euler(0, i * 30, 0);
            carrier.localPosition = new Vector3(i - 1, 0, 0);
            carrier.localScale = Vector3.one * (1 + i * .5f);
        }
        for (int i = 0; i < units.Length; i++)
        {
            units[i] = new GameObject("Car" + i).transform;
            units[i].SetParent(carriers[i % 3], false);
            units[i].localPosition = Vector3.forward * (i / 3);
            if (i < 3) fleet.Add(units[i]);
        }
    }

    void Update()
    {
        if (complete) return;
        switch (stage)
        {
            case 1: fleet.Add(units[3]); break;
            case 2: fleet.Add(units[4]); break;
            case 3: fleet.RemoveAtSwapBack(1); break;
            case 4: fleet[0] = units[7]; break;
            case 6: fleet.SetTransforms(units); break;
            case 9: fleet.SetTransforms(new[] { units[6], units[2] }); break;
            case 11: fleet.capacity = 15; break;
            case 12: fleet.Add(units[1]); break;
            case 14: fleet.SetTransforms(new Transform[0]); break;
            case 15: fleet.SetTransforms(units); break;
        }
        Check(fleet.isCreated && fleet.capacity >= fleet.length, "Fleet allocation");
        Note(fleet.length); Note(fleet.capacity);
        if (fleet.length > 0)
        {
            var moves = new Move { step = stage }.Schedule(fleet);
            scan.ScheduleReadOnly(fleet, 2, moves).Complete();
            for (int i = 0; i < fleet.length; i++)
            {
                Transform t = fleet[i];
                Check((t.position - scan.world[i]).sqrMagnitude < .000001f, "Position read");
                Check(Math.Abs(Quaternion.Dot(t.rotation, scan.spin[i])) > .99999f, "Rotation read");
                Note(scan.world[i]); Note(scan.local[i]); Note(scan.scale[i]);
                Note(scan.spin[i]); Note(scan.turn[i]);
                Note(t.TransformPoint(Vector3.one));
            }
        }
        End();
        if (stage == sections.Length)
        {
            fleet.Dispose();
            Check(!fleet.isCreated, "Fleet released");
            scan.world.Dispose(); scan.local.Dispose(); scan.scale.Dispose(); scan.turn.Dispose(); scan.spin.Dispose();
            complete = true;
        }
    }
}
