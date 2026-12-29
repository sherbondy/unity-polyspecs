using System;
using UnityEngine;
using UnityEngine.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class StippleTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[23];
    public float[] samples = new float[6144];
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

    public Camera eye;
    public Material paint, tileInk;
    Mesh tile;
    GraphicsBuffer quad, indices, calls, indexed;
    ComputeBuffer control;
    RenderTexture window;
    Texture2D view;
    MaterialPropertyBlock block;
    int tick, pass;
    bool pending, immediate;

    void Awake()
    {
        eye.enabled = false;
        eye.clearFlags = CameraClearFlags.SolidColor;
        eye.backgroundColor = Color.blue;
        eye.allowMSAA = false;
        eye.allowHDR = false;
        window = new RenderTexture(64, 64, 16, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
        window.Create();
        eye.targetTexture = window;
        view = new Texture2D(64, 64, TextureFormat.RGBA32, false, true);
        quad = new GraphicsBuffer(GraphicsBuffer.Target.Structured, 6, 16);
        Vector4 a = new Vector4(-.75f,-.75f,0,1), b = new Vector4(-.75f,.25f,0,1);
        Vector4 c = new Vector4(-.25f,.25f,0,1), d = new Vector4(-.25f,-.75f,0,1);
        tile = new Mesh();
        tile.vertices = new Vector3[] { a,b,c,a,c,d };
        tile.colors = new[] { Color.white, Color.white, Color.white, Color.white, Color.white, Color.white };
        var bias = new Vector2(.125f,0);
        tile.uv = new[] { bias,bias,bias,bias,bias,bias };
        tile.triangles = new[] { 5,4,0, 2,1,0, 5,4,3 };
        quad.SetData(new[] { a,b,c,a,c,d });
        indices = new GraphicsBuffer(GraphicsBuffer.Target.Index, 9, 2);
        indices.SetData(new ushort[] { 5,4,0, 2,1,0, 5,4,3 });
        calls = new GraphicsBuffer(GraphicsBuffer.Target.IndirectArguments, 3, GraphicsBuffer.IndirectDrawArgs.size);
        var item = new GraphicsBuffer.IndirectDrawArgs { vertexCountPerInstance=6, instanceCount=2 };
        calls.SetData(new[] { default(GraphicsBuffer.IndirectDrawArgs), item, default(GraphicsBuffer.IndirectDrawArgs) });
        indexed = new GraphicsBuffer(GraphicsBuffer.Target.IndirectArguments, 2, GraphicsBuffer.IndirectDrawIndexedArgs.size);
        var keyed = new GraphicsBuffer.IndirectDrawIndexedArgs { indexCountPerInstance=6, instanceCount=2, startIndex=3 };
        indexed.SetData(new[] { default(GraphicsBuffer.IndirectDrawIndexedArgs), keyed });
        control = new ComputeBuffer(5, 4, ComputeBufferType.IndirectArguments);
        paint.SetBuffer("_Locations", quad);
        block = new MaterialPropertyBlock();
    }
    void OnDestroy()
    {
        quad?.Dispose(); indices?.Dispose(); calls?.Dispose(); indexed?.Dispose(); control?.Dispose();
    }
    const MeshTopology Mode = MeshTopology.Triangles;

    void Render()
    {
        block.SetColor("_Ink", stage % 2 == 0 ? Color.red : Color.green);
        if (stage >= 12) MeshDraw();
        else if (stage < 4)
        {
            var parameters = new RenderParams(paint) {
                camera = eye, matProps = block,
                worldBounds = new Bounds(Vector3.zero, new Vector3(3,3,3))
            };
            switch (stage)
            {
                case 0: Graphics.RenderPrimitives(parameters, Mode, 6, 2); break;
                case 1: Graphics.RenderPrimitivesIndexed(parameters, Mode, indices, 6, 3, 2); break;
                case 2: Graphics.RenderPrimitivesIndirect(parameters, Mode, calls, 2, 1); break;
                case 3: Graphics.RenderPrimitivesIndexedIndirect(parameters, Mode, indices, indexed, 1, 1); break;
            }
            eye.Render();
        }
        else if (stage < 8)
        {
            using (var commands = new CommandBuffer())
            {
                commands.SetRenderTarget(window);
                commands.ClearRenderTarget(true, true, Color.blue);
                var m = Matrix4x4.identity;
                switch (stage)
                {
                    case 4: commands.DrawProcedural(m, paint, 0, Mode, 6, 2, block); break;
                    case 5: commands.DrawProcedural(indices, m, paint, 0, Mode, 3, 2, block); break;
                    case 6:
                        control.SetData(new uint[5]);
                        commands.DrawProceduralIndirect(m, paint, 0, Mode, control, 4, block);
                        control.SetData(new uint[] { 0, 6, 1, 0, 0 });
                        break;
                    case 7:
                        commands.DrawProceduralIndirect(indices, m, paint, 0, Mode, indexed, 20, block);
                        break;
                }
                block.Clear();
                Graphics.ExecuteCommandBuffer(commands);
            }
        }
        else
        {
            pass = 0;
            immediate = true;
            eye.Render();
            immediate = false;
            Check(pass == 1, "Immediate callback");
        }
    }
    void OnRenderObject()
    {
        if (!immediate || Camera.current != eye) return;
        ++pass;
        paint.SetColor("_Ink", stage % 2 == 0 ? Color.red : Color.green);
        Check(paint.SetPass(0), "Procedural material");
        switch(stage)
        {
            case 8: Graphics.DrawProceduralNow(Mode, 6, 2); break;
            case 9: Graphics.DrawProceduralNow(Mode, indices, 3, 2); break;
            case 10: Graphics.DrawProceduralIndirectNow(Mode, calls, 16); break;
            case 11: Graphics.DrawProceduralIndirectNow(Mode, indices, indexed, 20); break;
        }
    }
    void MeshDraw()
    {
        var parameters = new RenderParams(tileInk) {
            camera = eye, matProps = block,
            worldBounds = new Bounds(Vector3.zero, new Vector3(3,3,3))
        };
        switch(stage)
        {
            case 12:
                Graphics.RenderMeshPrimitives(parameters, tile, 0, 2);
                eye.Render();
                break;
            case 13:
                Graphics.RenderMeshIndirect(parameters, tile, indexed, 1, 1);
                eye.Render();
                break;
            case 19: case 20: case 21: case 22:
                using (var commands=new CommandBuffer())
                {
                    commands.SetRenderTarget(window);
                    commands.ClearRenderTarget(true,true,Color.blue);
                    commands.SetInstanceMultiplier(2);
                    var draw=Matrix4x4.identity;
                    if(stage==19)commands.DrawProcedural(draw,paint,0,Mode,6,1,block);
                    if(stage==20)commands.DrawProcedural(indices,draw,paint,0,Mode,3,1,block);
                    if(stage==21){
                        control.SetData(new uint[]{0,6,1,0,0});
                        commands.DrawProceduralIndirect(draw,paint,0,Mode,control,4,block);
                    }
                    if(stage==22)commands.DrawProceduralIndirect(indices,draw,paint,0,Mode,indexed,20,block);
                    commands.SetInstanceMultiplier(1);
                    Graphics.ExecuteCommandBuffer(commands);
                }
                break;
            case 14: case 15: case 16: case 17: case 18:
                using (var commands = new CommandBuffer())
                {
                    commands.SetRenderTarget(window);
                    commands.ClearRenderTarget(true, true, Color.blue);
                    if (stage >= 16) commands.SetInstanceMultiplier(2);
                    if (stage == 18) commands.SetInstanceMultiplier(1);
                    if (stage == 14 || stage == 16 || stage == 18)
                        commands.DrawMeshInstancedProcedural(tile, 0, tileInk, 0, stage == 14 ? 2 : 1, block);
                    else
                    {
                        if (stage == 17)
                        {
                            var arg = new GraphicsBuffer.IndirectDrawIndexedArgs { indexCountPerInstance=6, instanceCount=1, startIndex=3 };
                            indexed.SetData(new[] { default(GraphicsBuffer.IndirectDrawIndexedArgs), arg });
                        }
                        commands.DrawMeshInstancedIndirect(tile, 0, tileInk, 0, indexed, 20, block);
                    }
                    commands.SetInstanceMultiplier(1);
                    Graphics.ExecuteCommandBuffer(commands);
                }
                break;
        }
    }
    void Read()
    {
        var before = RenderTexture.active;
        RenderTexture.active = window;
        try { view.ReadPixels(new Rect(0,0,64,64),0,0,false); }
        finally { RenderTexture.active = before; }
        var pixels = view.GetPixels32();
        int red = 0, blue = 0, green = 0;
        for (int y = 5; y < 64; y += 8) for (int x = 4; x < 64; x += 8)
        {
            Color32 c = pixels[y * 64 + x];
            Note(c.r); Note(c.g); Note(c.b); Note(c.a);
            if (c.r == 255 && c.b == 0) red++;
            if (c.g == 255 && c.b == 0) green++;
            if (c.b == 255 && c.r == 0) blue++;
        }
        Check(red + green + blue == 64 && blue > 0 && red + green > 0,"Geometry colors");
        Note(red); Note(green); Note(blue);
        End();
    }

    void Update()
    {
        if (complete || ++tick < 4) return;
        tick = 0;
        if (pending)
        {
            pending = false;
            Read();
            if (stage == sections.Length) { complete = true; return; }
        }
        Render();
        pending = true;
    }
}
