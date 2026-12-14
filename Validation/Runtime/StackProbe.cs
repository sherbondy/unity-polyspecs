using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace PolySpecs.Measurements
{
    public sealed class StackProbe : MonoBehaviour
    {
        public Camera screen,green,blue,behind;
        public int phase,checks;
        int frames;
        public void Begin()
        {
            var baseData=screen.GetUniversalAdditionalCameraData();
            var extras=baseData.cameraStack;
            if(extras.Count==2&&extras[0]==green&&extras[1]==blue)checks++;
            if(green.GetUniversalAdditionalCameraData().renderType==CameraRenderType.Overlay)checks++;
            if(blue.GetComponent<UniversalAdditionalCameraData>().clearDepth)checks++;
            if(!behind.GetUniversalAdditionalCameraData().clearDepth)checks++;
            if(baseData.renderType==CameraRenderType.Base)checks++;
            phase=1;
        }
        public void Advance()
        {
            var extras=screen.GetUniversalAdditionalCameraData().cameraStack;
            if(phase==1){
                extras.Remove(blue);
                extras.Insert(0,blue);
            }else if(phase==2)green.enabled=false;
            else if(phase==3)extras.Clear();
            else if(phase==4)extras.Add(behind);
            else if(phase==5){
                extras.Clear();
                green.enabled=true;
                extras.Add(green);extras.Add(blue);
            }
            phase++;
        }
        void Start()=>Begin();
        void Update()
        {
            if(phase<7&&++frames%10==0)Advance();
        }
    }
}
