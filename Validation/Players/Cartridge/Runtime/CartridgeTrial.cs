using System;
using UnityEngine;
using UnityEngine.Rendering;
using Target = UnityEngine.GraphicsBuffer.Target;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CartridgeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[4096];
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

    const Target Read = Target.Structured | Target.CopySource;
    const Target Write = Target.Structured | Target.CopyDestination;
    const Target Both = Read | Write;

    void Buffer(GraphicsBuffer b)
    {
        Note(b.IsValid()); Note(b.count); Note(b.stride);
        Note((int)b.target); Note((int)b.usageFlags);
        Check(b.IsValid(), "Invalid buffer");
    }
    void Values(GraphicsBuffer data, int first, int step = 1)
    {
        var result = new int[16];
        data.GetData(result);
        for (int i = 0; i < result.Length; i++)
        {
            Note(result[i]);
            Check(result[i] == first + i * step, "Transfer order");
        }
    }

    void Record()
    {
        var words = new int[16];
        using (var a = new GraphicsBuffer(Read, 16, 4))
        using (var b = new GraphicsBuffer(Both, 16, 4))
        using (var c = new GraphicsBuffer(Write, 16, 4))
        using (var commands = new CommandBuffer())
        {
            Buffer(a); Buffer(b); Buffer(c);
            if (stage == 0)
            {
                for (int i = 0; i < words.Length; i++) words[i] = -13 + i;
                a.SetData(words);
                Graphics.CopyBuffer(a, b); Graphics.CopyBuffer(b, c);
                Values(c, -13); Values(b, -13);
            }
            if (stage == 1)
            {
                commands.CopyBuffer(a, b); commands.CopyBuffer(b, c);
                for (int pass = 0; pass < 3; pass++)
                {
                    for (int i = 0; i < words.Length; i++) words[i] = pass * 70 + i * 7;
                    a.SetData(words);
                    Graphics.ExecuteCommandBuffer(commands);
                    Values(c, pass * 70, 7);
                }
            }
            if (stage == 2)
            {
                for (int i = 0; i < words.Length; i++) words[i] = i * 6;
                commands.SetBufferData(b, words);
                commands.CopyBuffer(b, c);
                for (int i = 0; i < words.Length; i++) words[i] = -17;
                Graphics.ExecuteCommandBuffer(commands);
                Values(c, 0, 6);
                commands.Clear();
                commands.SetBufferData(b, words, 0, 7, 4);
                commands.CopyBuffer(b, c);
                Graphics.ExecuteCommandBuffer(commands);
                c.GetData(words);
                for (int i = 0; i < words.Length; i++)
                {
                    Note(words[i]);
                    Check(words[i] == (i >= 7 && i < 11 ? -17 : i * 6), "Partial command data");
                }
            }
            if (stage == 3)
            {
                using (var stream = new GraphicsBuffer(Read, GraphicsBuffer.UsageFlags.LockBufferForWrite, 8, 8))
                {
                    Buffer(stream);
                    var mapped = stream.LockBufferForWrite<int>(0, 16);
                    for (int i = 0; i < mapped.Length; i++) mapped[i] = i * -3 + 200;
                    stream.UnlockBufferAfterWrite<int>(mapped.Length);
                    Graphics.CopyBuffer(stream, c);
                    Values(c, 200, -3);
                }
            }
            if (stage == 4)
            {
                int caught = 0;
                try { Graphics.CopyBuffer(null, b); } catch (ArgumentNullException) { caught |= 1; }
                try { commands.CopyBuffer(a, null); } catch (ArgumentNullException) { caught |= 2; }
                try { commands.CopyBuffer(c, b); } catch (ArgumentException) { caught |= 4; }
                try { Graphics.CopyBuffer(b, a); } catch (ArgumentException) { caught |= 8; }
                using (var shortBuffer = new GraphicsBuffer(Read, 8, 4))
                {
                    try { commands.CopyBuffer(shortBuffer, c); } catch (ArgumentException) { caught |= 16; }
                }
                Note(caught);
                Check(caught == 31, "Incomplete copy validation");
            }
        }
    }
    void Indices()
    {
        var indices = new ushort[] { 0, 1, 2, 0, 2, 3 };
        using (var a = new GraphicsBuffer(Target.Index | Target.CopySource, 6, 2))
        using (var b = new GraphicsBuffer(Target.Raw | Target.CopyDestination, 3, 4))
        {
            Buffer(a); Buffer(b);
            a.SetData(indices);
            Graphics.CopyBuffer(a, b);
            var result = new uint[3];
            b.GetData(result);
            for (int i = 0; i < 3; i++)
            {
                Note(result[i]);
                Check(result[i] == indices[i * 2] + (indices[i * 2 + 1] << 16), "Reinterpreted index words");
            }
        }
    }
    void Geometry()
    {
        var m = new Mesh();
        var p = new[] { Vector3.zero, Vector3.up, Vector3.right, Vector3.one };
        m.vertices = p;
        m.triangles = new[] { 0, 1, 2, 1, 2, 3 };
        m.vertexBufferTarget |= Target.CopyDestination | Target.CopySource;
        m.indexBufferTarget |= Target.CopyDestination | Target.CopySource;
        m.UploadMeshData(false);
        try
        {
            using (var mesh = m.GetVertexBuffer(0))
            using (var from = new GraphicsBuffer(Read, 4, 12))
            using (var to = new GraphicsBuffer(Write, 4, 12))
            {
                Buffer(mesh);
                var changed = new[] { Vector3.down, Vector3.left, Vector3.back, Vector3.forward };
                from.SetData(changed);
                Graphics.CopyBuffer(from, mesh); Graphics.CopyBuffer(mesh, to);
                var draw = new Vector3[4];
                to.GetData(draw);
                var cpu = m.vertices;
                for (int i = 0; i < draw.Length; i++)
                {
                    Note(draw[i]); Note(cpu[i]);
                    Check(draw[i] == changed[i] && cpu[i] == p[i], "GPU and CPU vertex views");
                }
            }
            using (var mesh = m.GetIndexBuffer())
            using (var from = new GraphicsBuffer(Target.Index | Target.CopySource, 6, 2))
            using (var to = new GraphicsBuffer(Target.Index | Target.CopyDestination, 6, 2))
            {
                Buffer(mesh);
                var reversed = new ushort[] { 2,1,0,3,2,1 };
                from.SetData(reversed);
                Graphics.CopyBuffer(from, mesh); Graphics.CopyBuffer(mesh, to);
                var draw = new ushort[6];
                to.GetData(draw);
                var cpu = m.triangles;
                for (int i = 0; i < draw.Length; i++)
                {
                    Note(draw[i]); Note(cpu[i]);
                    Check(draw[i] == reversed[i], "Index buffer copy");
                }
            }
        }
        finally { Destroy(m); }
    }

    void Update()
    {
        if (complete) return;
        if (stage < 5) Record();
        else if (stage == 5) Indices();
        else Geometry();
        End();
        complete = stage == sections.Length;
    }
}
