using UnityEngine;

// Record the real game actors, including the overlap between a defeated
// instance and its replacement. Identifiers are relative to this playthrough.
[DefaultExecutionOrder(-31000)]
public sealed class CrosswireTrial : MonoBehaviour
{
    public const int Frames = 150, Width = 16;
    public int count, checks, stage;
    public int[] sections = new int[Frames/5];
    public float[] samples = new float[Width * Frames];
    public string failure;
    public bool complete;
    public static int Frame { get; private set; }
    Hero last;
    int spawns, deaths, moving, dashes;
    Vector2 prior;

    void Awake()
    {
        Frame = 0;
        Time.captureFramerate = 60;
        Random.InitState(7943);
    }

    void Check(bool pass, string message)
    {
        checks++;
        if (!pass && string.IsNullOrEmpty(failure)) failure = message;
    }

    void Write(float value)
    {
        if (!float.IsFinite(value) && string.IsNullOrEmpty(failure)) failure = "non-finite";
        samples[count++] = value;
    }

    void Update()
    {
        if (!complete) Frame++;
    }

    void LateUpdate()
    {
        if (complete) return;
        Hero live = null;
        var seen = FindObjectsByType<Hero>(FindObjectsSortMode.None);
        int alive = 0;
        foreach (var hero in seen)
            if (!hero.dead)
            {
                alive++;
                live = hero;
            }
        Check(alive <= 1, "multiple live actors");
        if (last && last.dead) deaths++;
        if (live && live != last) spawns++;
        Vector2 p = live ? live.transform.position : Vector2.zero;
        var v = live ? live.GetComponent<Rigidbody2D>().linearVelocity : Vector2.zero;
        if (live && last == live && Vector2.Distance(prior, p) > .5f) dashes++;
        if (v.sqrMagnitude > .0001f) moving++;
        prior = p;
        last = live;
        Write(Frame); Write(seen.Length); Write(alive); Write(spawns);
        Write(deaths); Write(moving); Write(dashes); Write(p.x); Write(p.y);
        Write(v.x); Write(v.y);
        Write(live ? live.lookFacing.x : 0); Write(live ? live.lookFacing.y : 0);
        Write(live && live.animator.GetBool("moving") ? 1 : 0);
        Write(live && live.animator.GetBool("dash_ready") ? 1 : 0);
        Write(live && live.animator.GetBool("alive") ? 1 : 0);
        if (Frame % 5 == 0) sections[stage++] = count;
        if (Frame != Frames) return;
        Check(spawns > 0, "start");
        Check(moving > 0, "movement");
        Check(dashes > 0, "dash");
        complete = true;
    }
}
