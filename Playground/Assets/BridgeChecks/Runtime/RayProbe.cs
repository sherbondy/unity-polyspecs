using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;

namespace PolySpecs.Checks
{
    public sealed class RayProbe : MonoBehaviour
    {
        public XRRayInteractor ray;
        public Vector3[] points;
        public int count,index;
        public bool hit;
        public float distance;
        public Vector3 point,origin,forward;
        public bool trace;
        int elapsed;
        public static XRRayInteractor Make(GameObject source,Transform reference)
        {
            source.SetActive(false);
            var ray=source.AddComponent<XRRayInteractor>();
            ray.handedness=InteractorHandedness.Right;
            ray.rayOriginTransform=source.transform;
            ray.raycastMask=1<<28;
            ray.enableUIInteraction=false;
            ray.blendVisualLinePoints=false;
            ray.referenceFrame=reference;
            ray.sampleFrequency=19;ray.maxRaycastDistance=6.2f;
            ray.velocity=4.3f;ray.acceleration=8.7f;
            ray.additionalGroundHeight=.2f;ray.additionalFlightTime=.35f;
            ray.endPointDistance=4.5f;ray.endPointHeight=-2.2f;
            ray.controlPointDistance=1.7f;ray.controlPointHeight=.65f;
            ray.lineType=XRRayInteractor.LineType.ProjectileCurve;
            ray.selectInput=new XRInputButtonReader("Select",inputSourceMode:XRInputButtonReader.InputSourceMode.InputAction);
            ray.selectInput.inputActionPerformed=new InputAction("Select",InputActionType.Button,"<XRController>{RightHand}/{TriggerButton}");
            source.SetActive(true);
            return ray;
        }
        void Update()
        {
            elapsed++;
            if(trace&&elapsed==7)LensBridge.Send("ray.trace","start");
            if(!ray.GetLinePoints(ref points,out count))return;
            ray.GetLineOriginAndDirection(out origin,out forward);
            hit=ray.TryGetCurrent3DRaycastHit(out var info,out index);
            if(hit){distance=info.distance;point=info.point;}
            if(!trace)return;
            if(elapsed==12){
                LensBridge.Send("ray.trace",hit&&count==19&&index>2&&Mathf.Abs(point.y)<.001f?"curve":"bad");
                ray.lineType=XRRayInteractor.LineType.BezierCurve;
                ray.sampleFrequency=25;
            }
            if(elapsed==16)LensBridge.Send("ray.trace",hit&&count==25&&index>2&&Mathf.Abs(point.y)<.001f?"end":"bad");
        }
    }
}
