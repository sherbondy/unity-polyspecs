using System;
using System.Collections;
using UnityEngine;

// Mix engine waits with iterators authored outside the component and
// with coroutine factories selected by name at runtime.
public sealed class LifelineTrial : MonoBehaviour
{
    public string route = "Collect";
    public bool complete;
    public int checks, count;
    [System.NonSerialized] public string failure;
    public float[] samples = new float[256];
    int score, calls, stopped, until, during, expired;

    void Check(bool ok, string name)
    {
        checks++;
        if (!ok && failure == null) failure = name;
    }

    void Record(int value) => samples[count++] = value;

    sealed class Gate : CustomYieldInstruction
    {
        public int reads;
        public override bool keepWaiting => ++reads < 4;
        public override void Reset() => reads = 0;
    }

    // No compiler-generated Current field. Reading Current advances a
    // counter and returns a second iterator, once per successful move.
    sealed class Stages : IEnumerator
    {
        public int moves, reads;
        public Gate gate = new Gate();
        bool IEnumerator.MoveNext() => ++moves <= 2;
        object IEnumerator.Current
        {
            get
            {
                reads++;
                gate.Reset();
                return gate;
            }
        }
        void IEnumerator.Reset() { moves = reads = 0; }
    }

    struct Boxed : IEnumerator
    {
        int left;
        readonly LifelineTrial game;
        public Boxed(LifelineTrial owner, int amount) { game = owner; left = amount; }
        public bool MoveNext() => left-- > 0;
        public object Current
        {
            get { game.Record(left); return null; }
        }
        public void Reset() => left = 3;
    }

    IEnumerator Collect(int amount)
    {
        calls++;
        Record(amount);
        yield return null;
        score += amount;
        Record(score);
    }

    IEnumerator Award(object payload)
    {
        yield return null;
        score += (int)payload;
        Record(score);
    }

    IEnumerator Finish()
    {
        Record(90);
        yield return null;
        Record(91);
    }

    int begun, completedRun;
    IEnumerator ParallelJob()
    {
        int index = ++begun;
        yield return null;
        completedRun = completedRun * 10 + index;
    }

    IEnumerator Stopped()
    {
        stopped++;
        yield return null;
        stopped++;
    }

    bool Until() => ++until >= 3;
    bool During() => ++during < 4;
    void Timeout() => expired++;

    IEnumerator Start()
    {
        var stages = new Stages();
        yield return stages;
        Check(stages.moves == 3 && stages.reads == 2, "explicit interface");
        Check(stages.gate.reads == 4, "nested gate");
        Record(stages.moves);
        Record(stages.reads);
        Record(stages.gate.reads);
        IEnumerator other = stages;
        other.Reset();
        Check(stages.moves == 0 && stages.reads == 0, "reset");
        yield return StartCoroutine(other);
        Check(stages.moves == 3 && stages.reads == 2 && stages.gate.reads == 4, "second visit");

        IEnumerator boxed = new Boxed(this, 3);
        yield return boxed;
        Record(92);
        Check(count == 7 && samples[3] == 2 && samples[4] == 1 && samples[5] == 0, "boxed iterator");
        boxed.Reset();
        yield return StartCoroutine(boxed);
        Check(count == 10 && samples[7] == 2 && samples[8] == 1 && samples[9] == 0, "boxed reset");

        var first = StartCoroutine(nameof(Collect), 4);
        Check(first != null && calls == 1 && score == 0, "named immediate");
        yield return first;
        Check(score == 4, "named finish");
        yield return StartCoroutine(route, 5);
        Check(calls == 2 && score == 9, "configured name");
        yield return StartCoroutine(nameof(Award), 3);
        Check(score == 12, "boxed argument");
        yield return StartCoroutine(nameof(Finish));
        Check(samples[count-1] == 91, "no argument");

        StartCoroutine(nameof(Stopped));
        StopCoroutine(nameof(Stopped));
        var iter = Stopped();
        StartCoroutine(iter);
        StopCoroutine(iter);
        var handle = StartCoroutine(Stopped());
        StopCoroutine(handle);
        yield return null;
        yield return null;
        Record(stopped);
        Check(stopped == 3, "three stops");

        // Three named tasks and one direct iterator use the same method.
        for (int i = 0; i < 3; i++) StartCoroutine(nameof(ParallelJob));
        StartCoroutine(ParallelJob());
        StopCoroutine(nameof(ParallelJob));
        Record(begun);
        Check(begun == 4 && completedRun == 0, "parallel entry");
        yield return null;
        yield return null;
        Record(completedRun);
        Check(completedRun == 4, "stop by name leaves direct job running");

        yield return new WaitUntil(Until);
        yield return new WaitWhile(During);
        Record(until);
        Record(during);
        Check(until == 3 && during == 4, "predicates");
        until = during = 0;
        yield return new WaitUntil(Until, TimeSpan.FromSeconds(12), Timeout, WaitTimeoutMode.Realtime);
        yield return new WaitWhile(During, TimeSpan.FromSeconds(12), Timeout, WaitTimeoutMode.InGameTime);
        Record(until);
        Record(during);
        Check(until == 3 && during == 4 && expired == 0, "time budget");
        yield return new WaitUntil(() => false, TimeSpan.FromMilliseconds(24), Timeout, WaitTimeoutMode.InGameTime);
        yield return new WaitWhile(() => true, TimeSpan.FromMilliseconds(24), Timeout, WaitTimeoutMode.Realtime);
        Record(expired);
        Check(expired == 2, "timeout callbacks");
        var delay = new WaitForSecondsRealtime(.02f);
        yield return delay;
        delay.Reset();
        delay.waitTime = .03f;
        int frame = Time.frameCount;
        yield return delay;
        Check(Time.frameCount > frame && delay.waitTime > .025f, "reused real clock");
        Record(score);
        complete = true;
    }
}
