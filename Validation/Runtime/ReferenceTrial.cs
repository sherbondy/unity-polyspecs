using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Events;

public sealed class ReferenceTrial : MonoBehaviour, ISerializationCallbackReceiver
{
    public interface IRule
    {
        int Score();
    }
    [Serializable]
    public abstract class Rule : IRule, ISerializationCallbackReceiver
    {
        public int amount;
        public UnityEvent applied = new UnityEvent();
        [SerializeReference] public IRule next;
        [NonSerialized] public int read;
        [NonSerialized] public int written;
        [NonSerialized] public bool complete;
        public abstract int Score();
        public void OnAfterDeserialize()
        {
            read++;
            complete = next is Rule r && r.next == this;
        }
        public void OnBeforeSerialize()
        {
            written++;
        }
    }
    [Serializable]
    public sealed class Add : Rule
    {
        public override int Score() => amount + ((Rule)next).amount;
    }
    [Serializable]
    public sealed class Multiply : Rule
    {
        public override int Score() => amount * ((Rule)next).amount;
    }
    [Serializable]
    public struct Pair
    {
        [SerializeReference] public Rule first;
        [SerializeReference] public Rule second;
    }

    [SerializeReference] public List<Rule> sequence;
    [SerializeReference] public IRule head;
    [SerializeReference] public IRule[] steps;
    public Pair pair;
    public UnityEvent changed = new UnityEvent();
    public ReferenceCatalog catalog;
    [SerializeReference] public Transform[] attachments;
    public Transform child;
    public Transform destination;
    [NonSerialized] public int checks;
    [NonSerialized] public string summary = "";
    [NonSerialized] public bool done, rulesReady;
    [NonSerialized] public int links;
    [NonSerialized] public int observed;
    public void Capture(int value)
    {
        observed += value;
    }
    bool running;

    public void OnBeforeSerialize()
    {
    }
    public void OnAfterDeserialize()
    {
        if (head is Rule r)
        {
            rulesReady = r.read == 1 && r.complete;
            links = r.next.Score();
        }
    }
    void Check(bool result, string label)
    {
        checks++;
        if (!result)
            summary += label + " ";
    }
    void Start()
    {
        if (running)
            return;
        running = true;
        Check(head is Add, "concrete");
        Check(catalog.entries.Count == 3 && catalog.entries[1] == null, "asset list");
        Check(catalog.entries[0] == catalog && catalog.entries[2] == catalog, "asset identity");
        Check(attachments.Length == 3 && attachments[0] == child && attachments[1] == null &&
            attachments[2] == child, "object table");
        Check(sequence.Count == 4 && sequence[1] is Multiply && sequence[2] == null, "list");
        Check(head == sequence[0] && sequence[0] == sequence[3], "identity");
        Check(steps[0] == head && steps[1] == null && steps[2] == sequence[1], "array");
        Check(pair.first == head && pair.second == sequence[1], "struct");
        Check(pair.first.next == pair.second && pair.second.next == head, "cycle");
        Check(head.Score() == 7 && pair.second.Score() == 12, "virtual");
        Check(rulesReady && links == 12, "order");
        Check(pair.first.read == 1 && pair.second.read == 1 && pair.first.complete && pair.second.complete, "read");
        pair.first.amount = 7;
        var original = child.position;
        changed.Invoke();
        Check(child.parent == destination && Vector3.Distance(original, child.position) < .00001f, "event");
        pair.second.applied.Invoke();
        Check(observed == 37, "nested event");
        int writes = pair.first.written;
        var clone = Instantiate(this);
        Check(pair.first.written > writes, "before");
        Check(clone.catalog == catalog && clone.catalog.entries[0].number == 41, "shared asset");
        Check(clone.attachments[0] == clone.child && clone.attachments[2] == clone.child &&
            clone.attachments[0] != child, "remapped object table");
        Check(clone.pair.first != pair.first && clone.pair.second != pair.second, "copy");
        Check(clone.sequence[0] == clone.head && clone.pair.first == clone.steps[0], "alias");
        Check(clone.pair.second.next == clone.head && clone.sequence[1] == clone.pair.first.next, "remap");
        Check(clone.rulesReady && clone.links == 28 && clone.pair.first.read == 1 && clone.pair.second.read == 1, "clone order");
        Check(clone.head.Score() == 11 && clone.pair.second.Score() == 28, "copied values");
        clone.pair.first.amount = 1;
        Check(head.Score() == 11 && clone.head.Score() == 5, "isolation");
        Check(clone.destination != destination && clone.child.parent == clone.destination, "transform");
        clone.pair.second.applied.Invoke();
        Check(clone.observed == 37 && observed == 37, "nested event target");
        Destroy(clone.gameObject);
        bool caught = false;
        try
        {
            throw new MissingComponentException("absent");
        }
        catch (UnityException) { caught = false; }
        catch (SystemException e) { caught = e is MissingComponentException && e.Message == "absent"; }
        Check(caught, "exception");
        done = true;
    }
}
