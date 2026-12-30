using System;
using UnityEngine;
using TMPro;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SceneryTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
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

    GameObject Panel(string title,GameObject parent){
        var go=new GameObject(title,typeof(RectTransform));
        if(parent) go.transform.SetParent(parent.transform,false);
        return go;
    }
    void Start() {
        var root=Panel("View",null);var canvas=root.AddComponent<Canvas>();canvas.renderMode=RenderMode.WorldSpace;
        var high=Panel("Screen",root);high.AddComponent<Image>();var glass=high.AddComponent<Mask>();
        var overlay=Panel("Overlay",high);var local=overlay.AddComponent<Canvas>();
        var low=Panel("Stencil",overlay);var sprite=low.AddComponent<Image>();var aperture=low.AddComponent<Mask>();
        var text=Panel("Label",low);
        Note(TMP_MaterialManager.GetStencilID(root));
        Note(TMP_MaterialManager.GetStencilID(high));
        Note(TMP_MaterialManager.GetStencilID(overlay));
        Note(TMP_MaterialManager.GetStencilID(low));
        Note(TMP_MaterialManager.GetStencilID(text)); End();
        Check(TMP_MaterialManager.GetStencilID(text)==3,"two masks");
        aperture.enabled=false;Note(TMP_MaterialManager.GetStencilID(text));
        aperture.enabled=true; sprite.enabled=false;
        Note(TMP_MaterialManager.GetStencilID(text));sprite.enabled=true;
        Note(TMP_MaterialManager.GetStencilID(text)); End();
        local.overrideSorting=true;
        Note(TMP_MaterialManager.GetStencilID(text));
        Note(TMP_MaterialManager.GetStencilID(overlay));
        Check(TMP_MaterialManager.GetStencilID(text)==1,"layer");
        local.overrideSorting=false;
        Note(TMP_MaterialManager.GetStencilID(text));End();
        text.transform.SetParent(high.transform,false);Note(TMP_MaterialManager.GetStencilID(text));
        text.transform.SetParent(root.transform,false);Note(TMP_MaterialManager.GetStencilID(text));
        text.transform.SetParent(low.transform,false);glass.enabled=false;
        Note(TMP_MaterialManager.GetStencilID(text));
        End(); complete=true;Destroy(root);
    }
}
