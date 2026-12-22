#if UNITY_6000_7_OR_NEWER
using UnityEngine;

// Run the same generated calls in a Unity player and in the Lens. There
// are no expected values, tolerances or reference files in this client.
public sealed class LatticeTrial : MonoBehaviour
{
    public LinearCases suite;
    public string captureName = "Lattice";
    public int page;
    public bool complete;

    void Start()
    {
        suite = new LinearCases();
    }

    void Update()
    {
        if (complete) return;
        suite.Run(page % LinearCases.Pages, page / LinearCases.Pages);
        ++page;
        complete = page == LinearCases.Inputs * LinearCases.Pages;
    }
}
#endif
