using System;
using UnityEngine;

// Each lane runs the original Move calls. Expected positions and flags
// are measured on a separate Unity pass before the Lens is built.
public sealed class StepsTrial : MonoBehaviour
{
    public CharacterController[] walkers;
    public Vector3[] moves;
    public Vector3[] expected;
    public int[] counts;
    public int checks;
    public string summary;
    public int lane;
    public float worst;

    public CharacterController[] probes;
    public Collider[] posts;
    void Filters()
    {
        bool previous = Physics.GetIgnoreLayerCollision(11, 15);
        try
        {
            for (int j = 0; j < probes.Length; j++)
            {
                var c = probes[j];
                var wall = posts[j];
                if (j == 0) Physics.IgnoreLayerCollision(11, 15, false);
                if (j == 1) c.detectCollisions = false;
                if (j == 2) Physics.IgnoreCollision(c, wall);
                if (j == 3) c.excludeLayers = 1 << 15;
                if (j == 4) wall.excludeLayers = 1 << 11;
                if (j == 5) Physics.IgnoreLayerCollision(11, 15, true);
                if (j == 6) c.includeLayers = 1 << 15;
                if (j == 7) wall.includeLayers = 1 << 11;
                int flag = (int)c.Move(Vector3.forward * 2);
                bool blocked = j < 2 || j > 5;
                float target = blocked ? .599f : 2f;
                if (flag != (blocked ? 1 : 0) || Mathf.Abs(c.transform.position.z - target) > .002f ||
                    Physics.GetIgnoreCollision(c, wall) != (j == 2))
                    throw new InvalidOperationException("Steps filter " + j);
                checks++;
            }
        }
        finally
        {
            Physics.IgnoreLayerCollision(11, 15, previous);
        }
    }

    public void Evaluate()
    {
        var walker = walkers[lane];
        for (int i = 0; i < counts[lane]; i++)
        {
            var flags = walker.Move(moves[lane]);
            var p = walker.transform.position;
            var row = expected[checks];
            float gap = Mathf.Max(Mathf.Abs(row.x - p.z), Mathf.Abs(row.y - p.y));
            worst = Mathf.Max(worst, gap);
            if (!(gap <= .002f) || (int)flags != (int)row.z)
                throw new InvalidOperationException("Steps sample " + checks);
            checks++;
        }
        if (++lane == walkers.Length)
        {
            Filters();
            summary = "Steps PASS";
        }
    }

    void Update()
    {
        if (lane < walkers.Length) Evaluate();
    }
}
