using System;
using UnityEngine;
using Obj = UnityEngine.Object;

[DefaultExecutionOrder(28000)]
public sealed class PosthouseTrial : MonoBehaviour
{
    sealed class CachedRequest : ResourceRequest
    {
        public TextAsset file;
        public int reads;
        protected override Obj GetResult() { reads++; return file; }
    }

    sealed class Mount : ResourcesAPI
    {
        public TextAsset file;
        public int finds, shaders, loads, batches, jobs, drops;
        protected override Obj[] FindObjectsOfTypeAll(Type t)
        {
            if (t != typeof(TextAsset)) return base.FindObjectsOfTypeAll(t);
            finds++;
            return new Obj[] { file };
        }
        protected override Shader FindShaderByName(string name)
        {
            if (name != "Posthouse/Surface") return base.FindShaderByName(name);
            shaders++;
            return base.FindShaderByName("Sprites/Default");
        }
        protected override Obj Load(string path, Type t)
        {
            loads++;
            if (path == "PosthouseCached" && t == typeof(TextAsset)) return file;
            return base.Load("PosthouseData/" + path, t);
        }
        protected override Obj[] LoadAll(string path, Type t)
        {
            batches++;
            if (path == "PosthouseCached") return new Obj[] { file };
            return base.LoadAll("PosthouseData/" + path, t);
        }
        protected override ResourceRequest LoadAsync(string path, Type t)
        {
            jobs++;
            if (path == "PosthouseMemo") return new CachedRequest { file = file };
            return base.LoadAsync(path, t);
        }
        protected override void UnloadAsset(Obj target)
        {
            drops++;
            if (target != file) base.UnloadAsset(target);
        }
    }

    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[128];
    public string failure;
    public bool complete;
    Mount first, second;
    ResourceRequest job;
    TextAsset stored;

    void Check(bool success, string reason)
    {
        checks++;
        samples[count++] = success ? 1f : 0f;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Update()
    {
        if (complete || stage == 5 && !job.isDone) return;
        var original = ResourcesAPI.overrideAPI;
        try
        {
            if (stage == 0)
            {
                first = new Mount { file = new TextAsset("one") };
                second = new Mount { file = new TextAsset("two") };
                Check(original == null, "Isolated override");
                stored = Resources.Load<TextAsset>("PosthouseData/Notes/Delta");
                Check(stored != null && stored.text == "Five", "Bundled text");
            }
            else if (stage == 1)
            {
                ResourcesAPI.overrideAPI = first;
                Check(ResourcesAPI.overrideAPI == first, "Override identity");
                Check(Resources.Load<TextAsset>("PosthouseCached") == first.file, "Typed alias");
                Check(Resources.Load("Notes/Delta", typeof(TextAsset)) == stored, "Forwarded mount");
                Check(Resources.Load<TextAsset>("Absent") == null, "Missing asset");
                Check(first.loads == 3, "No recursive base load");
            }
            else if (stage == 2)
            {
                ResourcesAPI.overrideAPI = first;
                var cached = Resources.LoadAll<TextAsset>("PosthouseCached");
                var leaves = Resources.LoadAll<TextAsset>("Notes");
                Check(cached.Length == 1 && cached[0] == first.file, "Custom array");
                Check(leaves.Length == 1 && leaves[0] == stored, "Typed folder");
                cached[0] = null;
                Check(Resources.LoadAll<TextAsset>("PosthouseCached")[0] == first.file, "Fresh array");
                Check(first.batches == 3, "Bulk dispatch");
            }
            else if (stage == 3)
            {
                ResourcesAPI.overrideAPI = first;
                Check(Resources.FindObjectsOfTypeAll<TextAsset>()[0] == first.file, "Search redirect");
                Check(first.finds == 1, "Search dispatch");
                Check(Shader.Find("Posthouse/Surface") == Shader.Find("Sprites/Default"), "Shader redirect");
                Check(first.shaders == 1, "Shader dispatch");
                Resources.UnloadAsset(first.file);
                Check(first.drops == 1 && first.file.text == "one", "Unload override");
            }
            else if (stage == 4)
            {
                ResourcesAPI.overrideAPI = first;
                job = Resources.LoadAsync<TextAsset>("PosthouseCached");
                Check(job != null && first.jobs == 1, "Async dispatch");
                Check(first.loads == 3, "Deferred result");
            }
            else if (stage == 5)
            {
                Check(job.isDone && job.progress == 1f, "Ready");
                ResourcesAPI.overrideAPI = second;
                Check(job.asset == second.file, "Resolve on read");
                ResourcesAPI.overrideAPI = first;
                Check(job.asset == first.file, "Provider changed");
                Check(first.loads == 4 && second.loads == 1, "Two reads");
            }
            else if (stage == 6)
            {
                ResourcesAPI.overrideAPI = second;
                var memo = Resources.LoadAsync<TextAsset>("PosthouseMemo");
                Check(memo is CachedRequest, "Custom request class");
                Check(memo.asset == second.file && memo.asset == second.file, "Virtual GetResult");
                Check(((CachedRequest)memo).reads == 2 && second.loads == 1, "Custom result count");
                Check(second.jobs == 1, "Separate provider state");
            }
            else
            {
                Check(job.asset == null, "Read with default provider");
                Check(Resources.Load<TextAsset>("PosthouseCached") == null, "Reset provider");
                Check(Resources.Load<TextAsset>("PosthouseData/Notes/Delta") == stored, "Restored mount");
                Destroy(first.file);
                Destroy(second.file);
            }
        }
        finally { ResourcesAPI.overrideAPI = original; }
        Check(ResourcesAPI.overrideAPI == original, "Restored provider");
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}
