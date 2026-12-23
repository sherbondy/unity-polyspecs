using System.Collections;
using UnityEngine;

// Record the frame and player-loop phase at which each continuation runs.
// Independent lanes use separate slots because Unity does not promise an
// ordering for unrelated coroutines finishing in the same frame.
public sealed class CadenceTrial : MonoBehaviour
{
    public bool complete;
    public int stage, checks;
    public int[] counts = new int[256];
    [System.NonSerialized] public string failure;
    int phase, frame, origin, sequence;
    Coroutine stopped, shared, leave, leaveLate, orphan, other, longChain;
    IEnumerator nested;
    bool opened;

    void Awake()
    {
        Time.captureFramerate = 60;
        Time.fixedDeltaTime = 1f / 60;
    }

    void FixedUpdate() => phase = 1;
    void LateUpdate() => phase = 3;
    void Record(int slot)
    {
        if (counts[slot] != 0) failure = "Repeated slot " + slot;
        counts[slot] = 10 * (Time.frameCount - origin + 1) + phase;
        checks++;
    }

    void Update()
    {
        phase = 2;
        frame++;
        if (frame == 5)
        {
            origin = Time.frameCount;
            for (int i = 0; i < 8; i++)
            {
                StartCoroutine(Parent(i, 8*i, false));
                StartCoroutine(Parent(i, 8*i+4, true));
            }
            StartCoroutine(Chain(12));
            shared = StartCoroutine(Child(2, 80));
            StartCoroutine(Join(shared, 82));
            StartCoroutine(Join(shared, 84));
            stopped = StartCoroutine(Child(7, 86));
            StartCoroutine(Join(stopped, 88));
            StartCoroutine(Repeat());
            StartCoroutine(NamedParent());
            StartCoroutine(WaitInSecondPhase());
            orphan = StartCoroutine(Child(7, 150));
            leave = StartCoroutine(Join(orphan, 152));
            leaveLate = StartCoroutine(Owner());
            StartCoroutine(Immediate());
            StartCoroutine(BeforePhase());
            StartCoroutine(Due());
            StartCoroutine(Until());
            StartCoroutine(FixedToFixed());
            StartCoroutine(EmptyParent());
            StartCoroutine(Inline());
            StartCoroutine(DirectFixed());
            StartCoroutine(DirectPhase());
            StartCoroutine(ImmediateEnd());
            StartCoroutine(JoinAgain());
            StartCoroutine(Replay());
            nested = Child(7, 218);
            StartCoroutine(DirectStop());
            longChain = StartCoroutine(Join(StartCoroutine(Child(7, 224)), 226));
            StartCoroutine(Join(longChain, 228));
        }
        if (frame == 6)
        {
            Record(90);
            StopCoroutine(stopped);
            Record(91);
            StopCoroutine(leave);
            StopCoroutine(leaveLate);
            StopCoroutine(nested);
            StopCoroutine(longChain);
        }
        if (frame == 7)
        {
            StartCoroutine(Join(orphan, 156));
            StartCoroutine(Join(leave, 158));
            StartCoroutine(Join(other, 162));
        }
        if (frame == 9) opened = true;
        if (frame == 12)
        {
            StartCoroutine(Join(shared, 92));
            StartCoroutine(Join(stopped, 94));
        }
        if (frame == 50)
        {
            if (sequence != 12) failure = "Unfinished sequence";
            complete = true;
            stage = counts.Length;
        }
    }

    IEnumerator Owner()
    {
        other = StartCoroutine(Child(7, 154));
        yield return other;
        Record(160);
    }

    IEnumerator DirectStop() { yield return nested; Record(220); }

    IEnumerator Empty()
    {
        yield break;
    }

    IEnumerator BeforePhase()
    {
        yield return new WaitUntil(() => true);
        Record(166);
        yield return new WaitUntil(() => true);
        Record(167);
    }

    IEnumerator Until()
    {
        yield return new WaitWhile(() => false);
        Record(168);
        yield return new WaitWhile(() => false);
        Record(169);
    }

    IEnumerator Due()
    {
        yield return new WaitForSeconds(0);
        Record(170);
        yield return new WaitForSeconds(0);
        Record(171);
    }

    IEnumerator Immediate()
    {
        var job = StartCoroutine(Empty());
        Record(job == null ? 172 : 173);
        yield return job;
        Record(174);
    }

    IEnumerator FixedToFixed()
    {
        yield return new WaitForFixedUpdate();
        Record(175);
        yield return new WaitForFixedUpdate();
        Record(176);
        yield return new WaitUntil(() => true);
        Record(177);
    }

    IEnumerator EmptyParent()
    {
        yield return Empty();
        Record(178);
        yield return Empty();
        Record(179);
    }

    IEnumerator Inline()
    {
        yield return NestedEmpty();
        Record(182);
    }

    IEnumerator NestedEmpty()
    {
        Record(180);
        yield return Empty();
        Record(181);
    }

    IEnumerator DirectFixed()
    {
        yield return new WaitForFixedUpdate();
        Record(183);
        yield return StartCoroutine(Child(0, 184));
        Record(186);
    }

    IEnumerator DirectPhase()
    {
        yield return new WaitForEndOfFrame();
        Record(187);
        yield return StartCoroutine(Child(3, 188));
        Record(190);
    }

    IEnumerator ImmediateEnd()
    {
        yield return new WaitForEndOfFrame();
        yield return StartCoroutine(Child(6, 192));
        Record(194);
    }

    IEnumerator JoinAgain()
    {
        var job = StartCoroutine(Child(2, 200));
        yield return job;
        Record(202);
        yield return job;
        Record(203);
        yield return null;
        yield return job;
        Record(204);
    }

    IEnumerator Replay()
    {
        var iter = Child(0, 208);
        yield return iter;
        Record(210);
        yield return iter;
        Record(211);
        var job = StartCoroutine(iter);
        Record(job == null ? 212 : 213);
        yield return job;
        Record(214);
    }

    IEnumerator Child(int kind, int slot)
    {
        Record(slot);
        switch (kind)
        {
            case 0: yield return null; break;
            case 1: yield return new WaitForFixedUpdate(); break;
            case 2: yield return null; yield return null; break;
            case 3: yield return new WaitForEndOfFrame(); break;
            case 4: yield return new WaitUntil(() => opened); break;
            case 5: yield return new WaitForSeconds(.041f); break;
            case 6: break;
            case 7: for (int i = 0; i < 10; i++) yield return null; break;
        }
        Record(slot + 1);
    }

    IEnumerator Parent(int kind, int slot, bool handle)
    {
        var iterator = Child(kind, slot);
        if (handle) yield return StartCoroutine(iterator);
        else yield return iterator;
        Record(slot + 2);
        yield return null;
        Record(slot + 3);
    }

    IEnumerator Chain(int n)
    {
        if (n == 0) yield return null;
        else yield return StartCoroutine(Chain(n-1));
        Record(64+n);
    }

    IEnumerator Join(Coroutine job, int slot)
    {
        Record(slot);
        yield return job;
        Record(slot+1);
    }

    IEnumerator Repeat()
    {
        while (sequence < 12)
        {
            yield return StartCoroutine(Child(0, 100+sequence*3));
            Record(102+sequence*3);
            sequence++;
        }
    }

    IEnumerator Named()
    {
        Record(136);
        yield return null;
        Record(137);
    }
    IEnumerator NamedParent()
    {
        yield return StartCoroutine("Named");
        Record(138);
    }
    IEnumerator WaitInSecondPhase()
    {
        yield return new WaitForFixedUpdate();
        yield return StartCoroutine(Child(3, 140));
        Record(142);
        yield return new WaitForEndOfFrame();
        Record(143);
        yield return StartCoroutine(Child(1, 144));
        Record(146);
    }
}
