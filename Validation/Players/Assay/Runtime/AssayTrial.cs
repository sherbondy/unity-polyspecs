#define UNITY_ASSERTIONS
#pragma warning disable CS0618
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Assertions;
using UnityEngine.Assertions.Comparers;
using Obj = UnityEngine.Object;

// Retained object references change what diagnostic messages say after
// destruction. Record every UTF-16 unit as well as the expected outcomes.
[DefaultExecutionOrder(28000)]
public sealed class AssayTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[8192];
    public string failure;
    public bool complete;
    GameObject item, copy;
    Transform frame;
    public override string ToString() => "entry[" + base.ToString() + "]";

    void Check(bool success, string reason)
    {
        checks++;
        samples[count++] = success ? 1f : 0f;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Record(string line)
    {
        samples[count++] = line.Length;
        for (int i = 0; i < line.Length; ++i) samples[count++] = line[i];
    }

    void Label(Obj subject, string expected, string type)
    {
        object boxed = subject;
        string native = subject.ToString();
        string indirect = boxed.ToString();
        string composite = string.Format("{0}", boxed);
        string joined = boxed + "";
        string actual = subject.GetType().FullName;
        Check(native == expected && indirect == native, "Object slot");
        Check(composite == expected && joined == expected, "String conversion");
        Check(actual == type, "Runtime type");
        Record(native);
        Record(indirect);
        Record(composite);
        Record(joined);
        Record(actual);
    }

    sealed class Digit : IEqualityComparer<int>
    {
        public bool Equals(int a, int b) => a % 10 == b % 10;
        public int GetHashCode(int v) => v % 10;
    }

    static bool Clean(Obj scene)
    {
        Assert.IsTrue(true);
        Assert.IsFalse(false);
        Assert.AreEqual(31, 11, "last digit", new Digit());
        Assert.AreNotEqual(17, 21, "last digit", new Digit());
        Assert.AreEqual<string>("word", "word");
        Assert.AreNotEqual<string>("word", "other");
        Assert.IsNull<string>(null);
        Assert.IsNotNull<string>("set", "present");
        Assert.IsNotNull(scene);
        Assert.AreNotEqual<Obj>(null, scene);
        Assert.AreApproximatelyEqual(.1f, .11f, .02f, "inside");
        Assert.AreNotApproximatelyEqual(1, 2, "outside");
        return FloatComparer.AreEqualRelative(1, 1.04f, .05f);
    }

    static string Fail(int k, Obj item)
    {
        try
        {
            switch (k)
            {
                case 0: Assert.IsFalse(true, "user"); break;
                case 1: Assert.IsTrue(false); break;
                case 2: Assert.AreEqual(7, 8, "mismatch"); break;
                case 3: Assert.AreNotEqual(3, 3); break;
                case 4: Assert.IsNotNull<string>(null); break;
                case 5: Assert.IsNull("X", "null"); break;
                case 6: Assert.AreApproximatelyEqual(1, 2, .1f); break;
                case 7: Assert.AreNotApproximatelyEqual(2, 2, .1f); break;
                case 8: Assert.IsNull<Obj>(item); break;
                case 9: Assert.IsNotNull<Obj>(item); break;
                case 10: Assert.AreEqual<Obj>(item, null); break;
                case 11: Assert.AreNotEqual<Obj>(item, null); break;
                case 12: throw new AssertionException("raw", "detail");
                case 13: throw new AssertionException("raw", null);
                case 14: Assert.AreEqual("blue", "red"); break;
            }
            return "pass";
        }
        catch (AssertionException error)
        {
            return error.Message;
        }
    }

    void Test(int index, bool passes)
    {
        string message = Fail(index, item);
        Check(passes ? message == "pass" : message != "pass" && message.Length > 0, "Assertion outcome");
        Record(message);
    }

    void Update()
    {
        if (complete) return;
        bool before = Assert.raiseExceptions;
        try
        {
            Assert.raiseExceptions = true;
            if (stage == 0)
            {
                item = new GameObject("Anchor");
                frame = item.transform;
                Label(item, "Anchor (UnityEngine.GameObject)", "UnityEngine.GameObject");
                Label(frame, "Anchor (UnityEngine.Transform)", "UnityEngine.Transform");
                Label(this, "entry[Client (AssayTrial)]", "AssayTrial");
                Check(Clean(item), "Successful checks and custom comparers");
            }
            else if (stage == 1)
            {
                copy = Instantiate(item);
                item.name = "Changed";
                Label(copy, "Anchor(Clone) (UnityEngine.GameObject)", "UnityEngine.GameObject");
                Label(frame, "Changed (UnityEngine.Transform)", "UnityEngine.Transform");
                for (int k = 0; k < 4; k++) Test(k, false);
            }
            else if (stage == 2)
            {
                item.name = "";
                Label(item, " (UnityEngine.GameObject)", "UnityEngine.GameObject");
                for (int k = 4; k < 8; k++) Test(k, false);
            }
            else if (stage == 3)
            {
                item.name = "Anchor";
                for (int k = 8; k < 12; k++) Test(k, k == 9 || k == 11);
                Destroy(item);
                Check(item != null, "Pending destroy");
            }
            else if (stage == 4)
            {
                Check(item == null && !ReferenceEquals(item, null), "Retained destroyed wrapper");
                Label(item, "null", "UnityEngine.GameObject");
                Label(frame, "null", "UnityEngine.Transform");
                for (int k = 8; k < 12; k++) Test(k, k == 8 || k == 10);
            }
            else if (stage == 5)
            {
                for (int k = 12; k <= 14; k++) Test(k, false);
                Check(copy && item != copy, "Live clone");
                Destroy(copy);
            }
            else
            {
                Check(!copy && !item && item != copy, "Distinct expired wrappers");
                Label(copy, "null", "UnityEngine.GameObject");
                Label(this, "entry[Client (AssayTrial)]", "AssayTrial");
            }
        }
        finally
        {
            Assert.raiseExceptions = before;
        }
        Check(Assert.raiseExceptions == before, "Restore assertion policy");
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}
