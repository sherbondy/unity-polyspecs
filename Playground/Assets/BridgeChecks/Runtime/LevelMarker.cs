using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class LevelMarker : MonoBehaviour
    {
        public bool entry;
        void Start()
        {
            if(!entry){
                LevelRunner.arrivals++;
                var text=GetComponent<TextMesh>();
                if(text)text.text="Lagoon  /  "+LevelRunner.visits;
            }
        }
        void OnDestroy(){if(entry)LevelRunner.departures++;}
    }
}
