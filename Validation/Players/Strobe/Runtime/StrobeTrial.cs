using System;
using UnityEngine;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class StrobeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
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

    int tick;
    Image image;
    Color before, after;
    void Before() => before = image.canvasRenderer.GetColor();
    void After() => after = image.canvasRenderer.GetColor();
    void Start()
    {
        var hud = new GameObject("HUD",typeof(RectTransform),typeof(Canvas));
        hud.GetComponent<Canvas>().renderMode = RenderMode.WorldSpace;
        var item = new GameObject("Notice",typeof(RectTransform));
        item.transform.SetParent(hud.transform,false);
        image = item.AddComponent<Image>();
        Canvas.willRenderCanvases += Before;
        image.CrossFadeColor(new Color(.1f,.2f,.3f,.6f),.2f,false,true);
        Canvas.willRenderCanvases += After;
        NoteColor(image.canvasRenderer.GetColor());
        Check(image.canvasRenderer.GetColor()==Color.white,"Immediate jump");
        End();
    }
    void NoteColor(Color c) {Note(c.r);Note(c.g);Note(c.b);Note(c.a);}
    void Capture()
    {
        NoteColor(before);
        NoteColor(after);
        NoteColor(image.canvasRenderer.GetColor());
    }
    void Update()
    {
        if(complete)return;
        switch(++tick)
        {
            case 2:
                Capture();
                Canvas.ForceUpdateCanvases();
                Capture();
                Canvas.ForceUpdateCanvases();
                Capture();
                Check(before.r > after.r,"Canvas signal order");
                End();
                image.CrossFadeAlpha(.5f,.2f,false);
                break;
            case 4:
                Capture();
                image.CrossFadeColor(new Color(.375f,.5f,.75f,.99f),.15f,false,false);
                Capture(); End();
                Time.timeScale = 0;
                break;
            case 8:
                Capture();
                // The unscaled clock follows wall time in a capture player.
                // Keep both forced renders in this frame, at the same delta.
                float duration=Time.unscaledDeltaTime*2;
                Check(duration>0f,"Clock");
                image.CrossFadeAlpha(.75f,duration,true);
                Capture();
                Canvas.ForceUpdateCanvases(); Capture();
                Canvas.ForceUpdateCanvases(); Capture();
                End(); break;
            case 12:
                Capture();
                Check(Math.Abs(after.a-.75f)<.00001f,"Unscaled");
                Time.timeScale = 1;
                End();
                image.CrossFadeAlpha(.25f,.2f,false);
                break;
            case 14:
                Capture();
                image.gameObject.SetActive(false);
                image.CrossFadeColor(Color.green,.4f,true,true);
                Capture();End(); break;
            case 16:
                image.gameObject.SetActive(true);
                Capture(); End();
                image.CrossFadeColor(Color.blue,0f,true,true);
                break;
            case 18:
                Capture();
                Check(image.canvasRenderer.GetColor()==Color.blue,"Immediate fade");
                Canvas.willRenderCanvases -= Before;
                Canvas.willRenderCanvases -= After;
                End(); complete=true; break;
        }
    }
}
