using System;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

// Queue two neighboring chunks through the project's own request queue.
// Only its update callback creates and submits a Unity mesh.
public sealed class RavineTrial : MonoBehaviour
{
    public MeshFilter[] patches;
    public int stage, checks, count;
    public int[] sections = new int[5];
    public float[] samples = new float[9000];
    public bool complete;
    public string failure;
    int patch, main, requests, deliveries;
    MeshSettings mesh;
    HeightMapSettings heights;
    [ThreadStatic] static int marker;
    readonly AsyncLocal<int> logical = new AsyncLocal<int>();

    void Check(bool ok, string message)
    {
        checks++;
        if (!ok && string.IsNullOrEmpty(failure)) failure = message;
        Write(ok ? 1 : 0);
    }

    void Write(float x)
    {
        if (!float.IsFinite(x) && string.IsNullOrEmpty(failure)) failure = "non-finite value";
        samples[count++] = x;
    }

    void End() => sections[stage++] = count;

    async Awaitable<int> CheckBackground()
    {
        await Awaitable.BackgroundThreadAsync();
        int here = Environment.CurrentManagedThreadId;
        int flags = here != main && Thread.CurrentThread.IsThreadPoolThread ? 1 : 0;
        if (SynchronizationContext.Current == null) flags |= 2;
        await Awaitable.BackgroundThreadAsync();
        if (here == Environment.CurrentManagedThreadId) flags |= 4;
        try { _ = Awaitable.NextFrameAsync(); }
        catch (InvalidOperationException) { flags |= 8; }
        return flags;
    }

    async void Start()
    {
        main = Thread.CurrentThread.ManagedThreadId;
        marker = 37;
        logical.Value = 11;
        var gate = new object();
        var slot = Thread.AllocateDataSlot();
        Thread.SetData(slot, "main");
        int run = 0, childMarker = -1, returned = 0;
        bool context = false, state = false, entered = false, background = false;
        var values = new ThreadLocal<int>(() => 7, true);
        values.Value = 19;
        var task = new Thread(arg => {
            childMarker = marker;
            marker = 93;
            var here = Thread.CurrentThread;
            state = here.ManagedThreadId == Environment.CurrentManagedThreadId && here.ManagedThreadId != main;
            background = here.IsAlive && !here.IsThreadPoolThread && here.IsBackground && here.Name == "Sampler";
            context = SynchronizationContext.Current == null && logical.Value == 11 && Thread.GetData(slot) == null;
            logical.Value = 16;
            Thread.SetData(slot, "worker");
            lock (gate)
            {
                entered = Monitor.IsEntered(gate);
                returned = (int)arg + values.Value;
                values.Value = 31;
                run++;
            }
        });
        task.Name = "Sampler";
        task.IsBackground = true;
        Check(!task.IsAlive && task.ThreadState == (ThreadState.Unstarted | ThreadState.Background), "unstarted");
        task.Start(101);
        Check(task.Join(TimeSpan.FromSeconds(10)), "worker timeout");
        Check(state && !task.IsAlive && task.ThreadState == ThreadState.Stopped, "worker identity");
        Check(background, "background");
        Check(context && logical.Value == 11, "flow");
        Check(childMarker == 0 && marker == 37, "thread static");
        Check(entered && !Monitor.IsEntered(gate), "monitor");
        Check(run == 1 && returned == 108 && (string)Thread.GetData(slot) == "main", "slot and parameter");
        Check(values.IsValueCreated && values.Value == 19 && values.Values.Count == 2 &&
            values.Values[0] + values.Values[1] == 50, "thread local values");
        values.Dispose();
        bool rejected = false;
        try { task.Start(); } catch (ThreadStateException) { rejected = true; }
        Check(rejected, "duplicate start");
        var done = new AutoResetEvent(false);
        var queued = new SemaphoreSlim(0, 1);
        int pooled = 0, ran = 0;
        Check(!done.WaitOne(0) && !queued.Wait(0), "early signal");
        Check(ThreadPool.QueueUserWorkItem(value => {
            if (Thread.CurrentThread.IsThreadPoolThread && logical.Value == 11)
                pooled = (int)value;
            done.Set();
        }, 77), "queue");
        var product = Task.Run(() => {
            int factor = logical.Value;
            logical.Value = 17;
            ran++;
            queued.Release();
            return 3 * factor;
        });
        Check(done.WaitOne(10000) && pooled == 77, "pool wait");
        Check(queued.Wait(10000) && queued.CurrentCount == 0, "task signal");
        int total = Task.Run(() => Task.Run(() => 9).Result + product.Result).Result;
        Check(total == 42 && ran == 1 && logical.Value == 11, "nested result");
        var first = Task.Run(() => 5);
        var other = Task.Run(() => 17);
        Check(Task.WaitAll(new Task[] { first, other }, 10000), "wait all");
        Check(first.Result + other.Result == 22 && !done.WaitOne(0) && !queued.Wait(0), "no replay");
        Write(total);
        Write(pooled);
        done.Dispose();
        queued.Dispose();
        int flags = await CheckBackground();
        Check(flags == 15, "background and phase guards");
        Check(Environment.CurrentManagedThreadId == main, "caller affinity");
        await Awaitable.BackgroundThreadAsync();
        bool offThread = Environment.CurrentManagedThreadId != main;
        await Awaitable.MainThreadAsync();
        Check(offThread && Environment.CurrentManagedThreadId == main, "return to main");
        int now = Time.frameCount;
        await Awaitable.MainThreadAsync();
        Check(Time.frameCount == now, "main await already satisfied");
        await Task.Yield();
        Check(Environment.CurrentManagedThreadId == main, "yield context");
        Write(flags);
        End();

        mesh = ScriptableObject.CreateInstance<MeshSettings>();
        mesh.meshScale = .125f;
        heights = ScriptableObject.CreateInstance<HeightMapSettings>();
        heights.noiseSettings = new NoiseSettings {
            normalizeMode = Noise.NormalizeMode.Global, scale = 37.5f, seed = 4201,
            octaves = 3, persistance = .61f, lacunarity = 2.03f, offset = new Vector2(-15.5f, 24)
        };
        heights.heightCurve = AnimationCurve.EaseInOut(0, .1f, 1, 1);
        heights.heightMultiplier = 1.75f;
        RequestHeights();
    }

    void RequestHeights()
    {
        int n = mesh.numVertsPerLine;
        var centre = new Vector2(patch * (n - 3), 0);
        requests++;
        ThreadedDataRequester.RequestData(
            () => HeightMapGenerator.GenerateHeightMap(n, n, heights, centre), GotHeights);
    }

    void GotHeights(object value)
    {
        Check(Thread.CurrentThread.ManagedThreadId == main && ++deliveries == requests, "height delivery");
        var map = (HeightMap)value;
        int n = mesh.numVertsPerLine;
        Check(map.values.GetLength(0) == n && map.values.GetLength(1) == n &&
            map.maxValue - map.minValue > .05f, "height range");
        Write(map.minValue);
        Write(map.maxValue);
        for (int j = 0; j < n; j++)
            for (int i = 0; i < n; i++) Write(map.values[i, j]);
        End();
        int level = patch == 0 ? 2 : 3;
        mesh.useFlatShading = patch == 1;
        requests++;
        ThreadedDataRequester.RequestData(() => MeshGenerator.GenerateTerrainMesh(map.values, mesh, level), GotMesh);
    }

    void GotMesh(object value)
    {
        Check(Thread.CurrentThread.ManagedThreadId == main && ++deliveries == requests, "mesh delivery");
        var result = ((MeshData)value).CreateMesh();
        patches[patch].sharedMesh = result;
        var points = result.vertices;
        var normals = result.normals;
        var uv = result.uv;
        var triangles = result.triangles;
        Check(points.Length > 100 && normals.Length == points.Length && uv.Length == points.Length, "mesh layout");
        Check(triangles.Length > 100 && triangles.Length % 3 == 0, "topology");
        Write(points.Length);
        Write(triangles.Length);
        for (int i = 0; i < 128; i++)
        {
            int k = i * (points.Length - 1) / 127;
            Write(points[k].x); Write(points[k].y); Write(points[k].z);
            Write(normals[k].x); Write(normals[k].y); Write(normals[k].z);
            Write(uv[k].x); Write(uv[k].y);
            Write(triangles[i * (triangles.Length - 1) / 127]);
        }
        End();
        if (++patch == patches.Length) complete = true;
        else RequestHeights();
    }
}
