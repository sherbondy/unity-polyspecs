using UnityEngine;

// Observe the output of the unchanged URP feature from the installed package.
[DefaultExecutionOrder(28000)]
public sealed class FurnaceTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
    public float[] samples = new float[2048];
    public string failure;
    public bool complete;
    public Camera output;
    RenderTexture surface;
    int tick, installed = -1;
    bool pending;
    float previousRate;

    void Awake()
    {
        previousRate = Time.timeScale;
        Time.timeScale = 0;
    }

    void OnDisable()
    {
        Time.timeScale = previousRate;
        if (surface)
        {
            if (output && output.targetTexture == surface) output.targetTexture = null;
            surface.Release();
            Destroy(surface);
        }
    }

    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        if (++tick > 120) { failure = "No heatmap readback"; return; }
        if (pending) return;
        if (installed != stage)
        {
            // Fixed virtual time keeps the source's Perlin noise inputs constant
            // while varying aspect and dispatch size on successive submissions.
            int width = 128 + stage * 32, height = 80 + stage * 8;
            var desc = new RenderTextureDescriptor(width, height,
                UnityEngine.Experimental.Rendering.GraphicsFormat.R8G8B8A8_UNorm, 24);
            var prior = surface;
            surface = new RenderTexture(desc);
            surface.Create();
            output.targetTexture = surface;
            if (prior) { prior.Release(); Destroy(prior); }
            installed = stage;
            return;
        }
        pending = true;
        UnityEngine.Rendering.AsyncGPUReadback.Request(surface, 0,
            UnityEngine.Experimental.Rendering.GraphicsFormat.R8G8B8A8_UNorm, Read);
    }

    void Read(UnityEngine.Rendering.AsyncGPUReadbackRequest result)
    {
        if (result.hasError) { failure = "Image readback failed"; return; }
        int width = result.width, height = result.height;
        var pixels = result.GetData<byte>();
        if (width != surface.width || height != surface.height || pixels.Length != width * height * 4)
        {
            failure = "Unexpected heatmap dimensions";
            return;
        }
        samples[count++] = Time.time;
        samples[count++] = width;
        samples[count++] = height;
        int dark = 255, light = 0;
        for (int iy = 0; iy < 8; iy++)
        for (int ix = 0; ix < 12; ix++)
        {
            int x = (ix * 2 + 1) * width / 24;
            int y = (iy * 2 + 1) * height / 16;
            int index = (x + y * width) * 4;
            int value = pixels[index];
            dark = Mathf.Min(dark, value);
            light = Mathf.Max(light, value);
            for (int channel = 0; channel < 4; channel++) samples[count++] = pixels[index + channel];
        }
        if (dark == light) { failure = "Uniform heatmap"; return; }
        checks++;
        sections[stage++] = count;
        complete = stage == sections.Length;
        pending = false;
    }
}
