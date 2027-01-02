using UnityEngine;

// Observe the output of the unchanged URP feature from the installed package.
[DefaultExecutionOrder(28000)]
public sealed class VerdigrisTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[2048];
    public string failure;
    public bool complete;
    public Camera output;
    public RenderTexture[] surfaces;
    public Transform stripe;
    public Material grade;
    int tick, installed = -1, warm, channel;
    bool pending;

    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        if (++tick > 100) { failure = "No frame readback"; return; }
        if (pending) return;
        if (stage != installed)
        {
            // Vary the inputs independently and then in combination.
            output.backgroundColor = Color.white;
            stripe.position = new Vector3((stage % 4) - 1.5f, 0, 0);
            grade.SetFloat("_Mix", stage == 0 ? 0f : stage == 5 ? .5f : 1f);
            grade.SetColor("_Tone", stage >= 2 ? new Color(.5f, 1, .25f, 1) : Color.white);
            grade.SetFloat("_Exposure", stage == 1 || stage == 5 ? .5f : 1f);
            grade.SetVector("_Lift", stage >= 3 ? new Vector4(.125f, 0, .25f, 0) : Vector4.zero);
            if (stage == 4) grade.SetFloat(Shader.PropertyToID("_Exposure"), .25f);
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
                if (c == 1) peak = Mathf.Max(value, peak);
            }
        }
        if (peak == 0 || (stage == 0 && peak < 250) || (stage == 4 && peak >= 244))
        {
            failure = "Full Screen Pass did not follow the animated material";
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
