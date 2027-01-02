using UnityEngine;

// Observe the output of the unchanged URP feature from the installed package.
[DefaultExecutionOrder(28000)]
public sealed class GroundglassTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
    public float[] samples = new float[2048];
    public string failure;
    public bool complete;
    public Camera output;
    public RenderTexture[] surfaces;
    public Transform stripe;
    public bool split;
    int tick, installed = -1, warm, channel;
    bool pending;

    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        if (++tick > 100) { failure = "No frame readback"; return; }
        if (pending) return;
        if (stage != installed)
        {
            // Alternating each input independently catches slots that
            // alias one another or retain the preceding frame.
            output.backgroundColor = new Color(stage == 0 ? 0 : 1, stage == 1 ? 0 : 1, stage == 2 ? 0 : 1, 1);
            stripe.position = new Vector3(stage - 1.5f, 0, 0);
            channel = 0;
            installed = stage;
            warm = 0;
            return;
        }
        if (++warm < 3) return;
        pending = true;
        UnityEngine.Rendering.AsyncGPUReadback.Request(surfaces[channel], 0,
            UnityEngine.Experimental.Rendering.GraphicsFormat.R8G8B8A8_UNorm, Read);
    }

    void Read(UnityEngine.Rendering.AsyncGPUReadbackRequest result)
    {
        if (result.hasError) { failure = "Attachment readback failed"; return; }
        var pixels = result.GetData<byte>();
        int width = result.width;
        int height = result.height;
        if (width != 96 || height != 64 || pixels.Length != width * height * 4)
        {
            failure = "Attachment dimensions";
            return;
        }
        int peak = 0;
        samples[count++] = channel;
        // Intersect a moving dark stripe and the changing background.
        for (int x = 2; x < width; x += 4)
        {
            int index = (x + (height / 2) * width) * 4;
            for (int c = 0; c < 4; c++)
            {
                int value = pixels[index + c];
                samples[count++] = value;
                if (c == 3) continue;
                if (c == (split ? channel : 2)) peak = Mathf.Max(value, peak);
                else if (value > 1) { failure = "Color leaked across outputs"; return; }
            }
        }
        if ((peak > 240) != (stage != (split ? channel : 2)))
        {
            failure = "Unexpected color source";
            return;
        }
        checks++;
        if (++channel == surfaces.Length)
        {
            sections[stage++] = count;
            complete = stage == sections.Length;
        }
        pending = false;
    }
}
