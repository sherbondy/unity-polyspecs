using UnityEngine;

namespace PolySpecs.XR
{
    /// <summary>A per-hand ray, aim marker and fingertip contact indicator for a SpecsInteractor.
    /// The interactor supplies the hit. This renderer never performs a second target query.</summary>
    [DisallowMultipleComponent,AddComponentMenu("PolySpecs/XR/Pointer Visual")]
    public sealed class SpecsPointerVisual : MonoBehaviour
    {
        public SpecsInteractor interactor;
        [Tooltip("Optional view reference. Defaults to the main camera.")]
        public Transform view;
        [Min(.01f),Tooltip("Depth of the aiming plane, in Unity units from the view, when the ray misses.")]
        public float idleDepth=2.15f;
        [Range(.002f,.08f),Tooltip("Size at one unit from the viewer. About 1.1 degrees at the default setting.")]
        public float diameter=.019f;
        [Range(.0002f,.01f)] public float beamWidth=.0017f;
        public bool showBeam=true,showRing=true,showFingertips=true;
        public Transform art,beam,reticle,dot,index,thumb;
        public Renderer ring,core,shaft;
        public Material idle,hover,pressed,rayIdle,rayHover,rayPressed;
        /// <summary>World-space interaction point before applying the small display offset.</summary>
        public Vector3 AimPoint {get;private set;}
        /// <summary>True for a resolved 3D or spatial Canvas target.</summary>
        public bool HasTarget {get;private set;}
        public bool Direct {get;private set;}
        public bool Pressed {get;private set;}
        float size;
        int previous=-1;
        static void Visible(Transform t,bool visible)
        {
            if(t&&t.gameObject.activeSelf!=visible)t.gameObject.SetActive(visible);
        }
        void Hide()
        {
            Visible(art,false);
            previous=-1;size=0;HasTarget=Pressed=Direct=false;AimPoint=Vector3.zero;
        }
        void OnDisable()=>Hide();
        void LateUpdate()
        {
            if(!interactor||!interactor.isActiveAndEnabled||!art){Hide();return;}
            var source=interactor.Source;
            var input=SpatialInput.Get(source);
            if(!input.Tracked||input.Canceled){Hide();return;}
            var eye=view;
            if(!eye){
                var cam=Camera.main;
                if(!cam){Hide();return;}
                eye=cam.transform;
            }
            var origin=eye.position;
            var forward=eye.forward;
            HasTarget=interactor.TryGetAimPoint(out var point);
            Direct=interactor.IsDirect||interactor.IsDirectUI;
            Pressed=interactor.IsPressed;
            bool first=SpecsHands.TryGetPose(source,HandJoint.IndexTip,out var a);
            bool second=SpecsHands.TryGetPose(source,HandJoint.ThumbTip,out var b);
            if(!HasTarget){
                if(!interactor.CanAimFar){
                    if(!first){Hide();return;}
                    Direct=true;point=a.position;
                }
                else if(!input.TryProject(origin+forward*idleDepth,forward,out point))
                    point=input.Ray.GetPoint(idleDepth);
            }
            var direction=point-origin;
            if(Vector3.Dot(direction,forward)<.015f){Hide();return;}
            AimPoint=point;
            float distance=direction.magnitude;
            Visible(art,true);
            int state=Pressed?2:HasTarget?1:0;
            if(state!=previous){
                ring.sharedMaterial=Pressed?pressed:HasTarget?hover:idle;
                core.sharedMaterial=Pressed?hover:HasTarget?idle:hover;
                shaft.sharedMaterial=Pressed?rayPressed:HasTarget?rayHover:rayIdle;
                previous=state;
            }
            // Shrink the ring throughout a pinch. The centre dot grows as the ring closes.
            float goal=Pressed?.69f:(HasTarget?1.23f:1)-.22f*input.Strength;
            size=size<=0?goal:Mathf.MoveTowards(size,goal,Time.unscaledDeltaTime*6.5f);
            float width=distance*diameter*(Direct?.73f:1)*size;
            var center=point-direction*.0025f;
            Visible(reticle,showRing);
            reticle.SetPositionAndRotation(center,eye.rotation);
            reticle.localScale=Vector3.one*width;
            dot.localScale=Vector3.one*(Pressed?.49f:HasTarget?.245f:.18f);
            // Join the actual index and thumb landmarks. An aim-only frame still
            // gets the reticle, but has no measured fingertip to anchor a beam.
            var start=first?(second?(a.position+b.position)*.5f:a.position):input.Ray.origin;
            var delta=center-start;
            float length=delta.magnitude;
            bool ray=showBeam&&first&&!Direct&&source!=SpatialSource.Touch&&length>width;
            Visible(beam,ray);
            if(ray){
                var vector=delta/length;
                float thickness=distance*beamWidth*(HasTarget?1.25f:1);
                beam.SetPositionAndRotation(start,Quaternion.LookRotation(vector));
                beam.localScale=new Vector3(thickness,thickness,length-width*.53f);
            }
            // The two tracked tip dots give a depth cue and show the closing pinch.
            Visible(index,showFingertips&&first&&!Direct);
            Visible(thumb,showFingertips&&second);
            if(index&&first){
                index.SetPositionAndRotation(a.position,eye.rotation);
                index.localScale=Vector3.one*(Vector3.Distance(origin,a.position)*.0075f);
            }
            if(thumb&&second){
                thumb.SetPositionAndRotation(b.position,eye.rotation);
                thumb.localScale=Vector3.one*(Vector3.Distance(origin,b.position)*.0075f);
            }
        }
    }
}
