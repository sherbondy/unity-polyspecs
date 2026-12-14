using UnityEngine;

// Test harness for the two UI manual examples in an installed SDK.
public sealed class GuidePickProbe : MonoBehaviour
{
    public Signal signal;
    public ScreenPick pointer;
    public int hits;
    void Start()
    {
        var pixel=(Vector2)Camera.main.WorldToScreenPoint(signal.transform.position);
        if(pointer.FirstAt(pixel)==signal.gameObject)hits++;
        signal.raycastTarget=false;
        if(!pointer.FirstAt(pixel))hits++;
        signal.raycastTarget=true;
    }
}
