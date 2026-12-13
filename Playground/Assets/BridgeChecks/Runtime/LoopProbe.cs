using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class LoopProbe : MonoBehaviour
    {
        public int begins;
        public int ends;
        public bool busy;
        public void BeginAction(){begins++;busy=true;}
        public void FinishAction(){ends++;busy=false;}
    }
}
