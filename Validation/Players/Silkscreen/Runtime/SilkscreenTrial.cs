using UnityEngine;
using UnityEngine.Rendering;

// Exercise the unmodified URP sample using the final camera color as
// the observation. Temporary textures are private to the renderer.
[DefaultExecutionOrder(28000)]
public sealed class SilkscreenTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[2048];
    public string failure;
    public bool complete;
    public Camera output;
    public Transform stripe;
    bool pending;
    int tick, installed = -1, warm;

    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        if (++tick > 120) { failure = "No camera readback"; return; }
        if (pending) return;
        if (stage != installed)
        {
            stripe.position = new Vector3((stage - 2) * .5f, 0, 0);
            stripe.gameObject.layer = stage == 1 ? 13 : 12;
            stripe.GetComponent<Renderer>().enabled = stage != 3;
            output.cullingMask = stage == 4 ? ~(1 << 12) : -1;
            output.backgroundColor = stage % 2 == 0 ? Color.red : Color.blue;
            installed = stage;
            warm = 0;
            return;
        }
        if (++warm < 3) return;
        pending = true;
        AsyncGPUReadback.Request(output.targetTexture, 0,
            UnityEngine.Experimental.Rendering.GraphicsFormat.R8G8B8A8_UNorm, Read);
    }

    void Read(AsyncGPUReadbackRequest result)
    {
        if (result.hasError) { failure = "Readback"; return; }
        var pixels = result.GetData<byte>();
        if (result.width != 96 || result.height != 64 || pixels.Length != 96 * 64 * 4)
        {
            failure = "Target dimensions";
            return;
        }
        int dark = 0, green = 0;
        for (int x = 1; x < 96; x += 2)
        {
            int index = (x + 32 * 96) * 4;
            int r = pixels[index], g = pixels[index + 1], b = pixels[index + 2];
            if (r <= 1 && g <= 1 && b <= 1) dark++;
            if (r <= 1 && g >= 254 && b <= 1) green++;
            for (int c = 0; c < 4; c++) samples[count++] = pixels[index + c];
        }
        bool visible = stage == 0 || stage == 2 || stage == 5;
        if ((dark > 0) != visible) { failure = "Layer or renderer visibility did not reach camera color"; return; }
        if (green < 36 || dark + green != 48) { failure = "Expected a green camera pass"; return; }
        checks++;
        samples[count++] = dark;
        samples[count++] = green;
        sections[stage++] = count;
        complete = stage == sections.Length;
        pending = false;
    }
}
