using BoatAttack;
using Gamekit3D.Cameras;
using UnityEngine;

namespace PolySpecs.Measurements
{
    // This probe and the eight source components are built in SampleLab only.
    // Changing the quality level here affects the exported Lens.
    public class TierProbe:MonoBehaviour
    {
        public LodTweaker choice;
        public MaxLodOption option;
        public LayerCullDistances culling;
        public GameObject city;
        public int phase,checks;
        int frames;

        void Start()
        {
            if(!Application.isEditor)choice.enabled=true;
        }

        void Update()
        {
            if(Application.isEditor)return;
            frames++;
            if(frames==4){
                choice.enabled=false;
                option.IncreaseLevel();
                phase=1;
            }
            if(frames==6){
                option.DecreaseLevel();
                QualitySettings.SetQualityLevel(0);
                culling.ComputeLayerCullDistances();
                phase=2;
            }
            if(frames==10){
                QualitySettings.SetQualityLevel(1);
                city.SetActive(true);
                culling.ComputeLayerCullDistances();
                phase=3;
            }
            if(frames==14){
                choice.enabled=true;
                phase=4;
            }
        }
    }
}
