#if UNITY_6000_7_OR_NEWER
using UnityEngine;

// Run the same generated calls in a Unity player and in the Lens. There
// are no expected values, tolerances or reference files in this client.
public sealed class CompassTrial : MonoBehaviour
{
    public SpatialValues suite;
    public string captureName = "Compass";
    public int page;
    public bool complete;

    void Awake()
    {
        Time.captureFramerate = 60;
    }

    void Start()
    {
        suite = new SpatialValues { anchor = transform };
    }

    void Update()
    {
        if (complete) return;
        suite.Run(page % SpatialValues.Pages, page / SpatialValues.Pages);
        ++page;
        complete = page == SpatialValues.Inputs * SpatialValues.Pages;
    }
}
#endif
