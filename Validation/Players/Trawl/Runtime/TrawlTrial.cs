#define UNITY_ASSERTIONS
#pragma warning disable CS0618
using System;
using System.Collections.Generic;
using UnityEngine;
using Obj = UnityEngine.Object;

[DefaultExecutionOrder(28000)]
public sealed class TrawlTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[8192];
    public string failure;
    public bool complete;
    public GameObject item, inner, leaf, peer;
    readonly List<GameObject> list = new List<GameObject>();

    void Check(bool success, string reason)
    {
        checks++;
        samples[count++] = success ? 1f : 0f;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }


    void Names(GameObject node)
    {
        Check(node.GetComponent("Camera") == node.GetComponent<Camera>(), "Native name");
        Check(node.GetComponent("UnityEngine.Camera") == null, "Qualified native name");
        Check(node.GetComponent("Component") == node.transform, "Base native name");
        Check(node.GetComponent("camera") == null, "Case");
        Check(node.GetComponent("GameObject") == null, "No owner");
        Check(node.GetComponent((string)null) == null, "Null name");
        Check(GetComponent("TrawlTrial") == this, "Script name");
        Check(GetComponent("Behaviour") == this && GetComponent("MonoBehaviour") == this, "Script bases");
        Check(GetComponent("Object") == null && GetComponent("Unknown") == null, "Missing");
    }

    bool Includes(Obj[] found, Obj target)
    {
        for (int i = 0; i < found.Length; ++i) if (found[i] == target) return true;
        return false;
    }

    void Record(Obj[] hits, bool inactive)
    {
        int mask = 0;
        for (int i = 0; i < hits.Length; ++i)
        {
            if (hits[i] == item.transform) mask |= 1;
            if (hits[i] == inner.transform) mask |= 2;
            if (hits[i] == leaf.transform) mask |= 4;
            if (hits[i] == peer.transform) mask |= 8;
        }
        samples[count++] = mask;
        Check(mask == (inactive ? 15 : 9), "Inactive policy");
    }

    void Update()
    {
        if (complete) return;
        var all = FindObjectsInactive.Include;
        var sorted = FindObjectsSortMode.InstanceID;
        if (stage == 0)
        {
            Names(Camera.main.gameObject);
            Record(Obj.FindObjectsByType<Transform>(), false);
            Record(Obj.FindObjectsByType<Transform>(all), true);
            Record(Obj.FindObjectsByType<Transform>(sorted), false);
            Record(Obj.FindObjectsByType<Transform>(all, sorted), true);
        }
        else if (stage == 1)
        {
            var t = typeof(Transform);
            Record(Obj.FindObjectsByType(t), false);
            Record(Obj.FindObjectsByType(t, all), true);
            Record(Obj.FindObjectsByType(t, sorted), false);
            Record(Obj.FindObjectsByType(t, all, sorted), true);
            Check(Obj.FindFirstObjectByType<TrawlTrial>(all) == this, "First script");
            Check(Obj.FindAnyObjectByType(typeof(TrawlTrial), all) == this, "Any script");
        }
        else if (stage == 2)
        {
            var order = item.GetComponentsInChildren<Transform>();
            Check(order.Length == 2 && order[0] == item.transform && order[1] == peer.transform, "Active descendants");
            var branch = inner.GetComponentsInChildren<Transform>();
            Check(branch.Length == 2 && branch[0] == inner.transform && branch[1] == leaf.transform, "Relative branch");
            Check(leaf.GetComponentInParent<Transform>() == item.transform, "Active parent");
            var chain = leaf.GetComponentsInParent<Transform>(true);
            Check(chain.Length == 3 && chain[0] == leaf.transform && chain[2] == item.transform, "Inclusive chain");
            Check(GameObject.Find("/Outer/Inner/Leaf") == null, "Inactive path");
            Check(GameObject.Find("/Outer/Peer") == peer, "Active path");
        }
        else if (stage == 3)
        {
            list.Add(inner);
            var prior = list.GetEnumerator();
            GameObject.FindGameObjectsWithTag("Player", list);
            bool invalidated = false;
            try { prior.MoveNext(); } catch (InvalidOperationException) { invalidated = true; }
            Check(invalidated, "Tag list version");
            Check(list.Count == 2 && list.Contains(item) && list.Contains(peer), "Tag list contents");
            var handle = TagHandle.GetExistingTag("Player");
            Check(item.CompareTag(handle) && peer.transform.CompareTag(handle), "Tag handle");
            Check(GameObject.FindGameObjectsWithTag("Player").Length == 2, "Tag array");
            GameObject.FindGameObjectsWithTag("Finish", list);
            Check(list.Count == 0, "Empty replacement");
        }
        else if (stage == 4)
        {
            bool invalid = false, missing = false, empty = false;
            list.Add(peer);
            try { GameObject.FindGameObjectsWithTag("NoTagInThisProject", list); }
            catch (UnityException) { invalid = true; }
            Check(list.Count == 0 && invalid, "Failed lookup clears destination");
            try { GameObject.FindGameObjectsWithTag("NoTagInThisProject", null); }
            catch (ArgumentNullException) { missing = true; }
            Check(missing, "Destination checked first");
            try { GameObject.FindGameObjectsWithTag(""); }
            catch (ArgumentException) { empty = true; }
            Check(empty && !item.CompareTag("NoTagInThisProject"), "Invalid tag handling");
        }
        else if (stage == 5)
        {
            item.hideFlags = HideFlags.DontSaveInEditor;
            Check(item.transform.hideFlags == HideFlags.DontSaveInEditor, "Attached flags");
            Check(peer.hideFlags == 0 && peer.transform.hideFlags == 0, "Children independent");
            Check(!Includes(Obj.FindObjectsByType<Transform>(all), item.transform), "Hidden owner");
            Check(Includes(Obj.FindObjectsByType<GameObject>(), peer), "Visible child");
            Check(item.GetComponent<Transform>() == item.transform && GameObject.Find("/Outer") == item, "Local and path lookup");
            Check(Includes(GameObject.FindGameObjectsWithTag("Player"), item), "Tagged owner");
            item.transform.hideFlags = 0;
            Check(Includes(Obj.FindObjectsByType<Transform>(), item.transform) &&
                  !Includes(Obj.FindObjectsByType<GameObject>(), item), "Individual override");
        }
        else
        {
            item.hideFlags = HideFlags.DontSaveInEditor;
            Check(item.transform.hideFlags == item.hideFlags, "Repeated assignment");
            item.hideFlags = HideFlags.None;
            var props = new[] { HideFlags.HideInHierarchy, HideFlags.DontSaveInEditor, HideFlags.DontSaveInBuild,
                HideFlags.DontUnloadUnusedAsset, HideFlags.DontSave, HideFlags.HideAndDontSave };
            foreach (var flag in props)
            {
                hideFlags = flag;
                bool find = (flag & HideFlags.DontSaveInEditor) == 0;
                Check(Includes(Obj.FindObjectsByType<TrawlTrial>(all), this) == find, "Script visibility");
                Check(gameObject.hideFlags == 0 && GetComponent<TrawlTrial>() == this, "Owner and local query");
            }
            hideFlags = HideFlags.None;
        }
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}
