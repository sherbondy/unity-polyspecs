using UnityEngine;
namespace PolySpecs.Checks
{
    public sealed class UnsupportedProbe : MonoBehaviour
    {
        // Reading the host's filesystem is deliberately outside the bridge contract.
        public bool found;
        void Update(){found=System.IO.File.Exists("missing-test-file");}
    }
}
