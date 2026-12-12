using UnityEngine;
using PolySpecs.XR;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;

namespace PolySpecs.Arcade
{
    /// <summary>Match three hand-sized planets to their orbital sockets. A right-hand V sign toggles guide lines.</summary>
    public sealed class OrbitFoundry : MonoBehaviour
    {
        public XRGrabInteractable[] planets;
        public XRSocketInteractor[] docks;
        public XRSimpleInteractable reset,guide;
        public Transform[] homes,rotors;
        public GameObject[] beacons,halos;
        public GameObject routes;
        public SpecsGesture vSign;
        public Transform hold;
        float feedback,rayOnly;
        public TextMesh score,status,help,handCue;
        public AudioSource output;
        public AudioClip select,snap,complete;
        public int filled,grabs;
        public float pulse;
        public bool won;
        void OnEnable()
        {
            reset.selectEntered.AddListener(Restart);guide.selectEntered.AddListener(GuidePressed);
            for(int i=0;i<planets.Length;i++)planets[i].selectEntered.AddListener(PickedUp);
        }
        void OnDisable()
        {
            reset.selectEntered.RemoveListener(Restart);guide.selectEntered.RemoveListener(GuidePressed);
            for(int i=0;i<planets.Length;i++)planets[i].selectEntered.RemoveListener(PickedUp);
        }
        void GuidePressed(SelectEnterEventArgs args)=>ToggleGuide();
        void PickedUp(SelectEnterEventArgs args)
        {
            if(args.interactorObject is XRSocketInteractor)return;
            grabs++;pulse=1;output.PlayOneShot(select);
        }
        /// <summary>Restore all three planets without reloading the scene.</summary>
        public void Restart(SelectEnterEventArgs args)
        {
            for(int i=0;i<docks.Length;i++)docks[i].gameObject.SetActive(false);
            for(int i=0;i<planets.Length;i++){
                planets[i].gameObject.SetActive(false);
                planets[i].transform.SetPositionAndRotation(homes[i].position,Quaternion.identity);
                planets[i].transform.localScale=Vector3.one;
                planets[i].gameObject.SetActive(true);
            }
            for(int i=0;i<docks.Length;i++)docks[i].gameObject.SetActive(true);
            won=false;filled=0;grabs=0;pulse=1;feedback=0;routes.SetActive(false);
            output.PlayOneShot(select);
        }
        /// <summary>Called by the custom gesture recognizer or the hint control.</summary>
        public void ToggleGuide(){
            routes.SetActive(!routes.activeSelf);feedback=1.65f;
            output.PlayOneShot(select);
        }
        string PoseHint()
        {
            if(!SpecsHands.IsTracked(SpatialSource.Right))return rayOnly>.45f?"R  /  Ray only":"";
            if(vSign.Recognized)return "R  /  V held";
            if(vSign.HoldProgress>0)return "R  /  Hold V";
            float index=SpecsHands.Flexion(SpatialSource.Right,Fingers.Index);
            float middle=SpecsHands.Flexion(SpatialSource.Right,Fingers.Middle);
            float ring=SpecsHands.Flexion(SpatialSource.Right,Fingers.Ring);
            float little=SpecsHands.Flexion(SpatialSource.Right,Fingers.Little);
            if(index<0||middle<0||ring<0||little<0)return "R  /  Partial";
            if(index>.36f&&middle>.36f)return "R  /  Tracked";
            if(ring<.64f&&little<.64f)return "V  /  Fold two";
            if(index>.36f)return "V  /  Index up";
            if(middle>.36f)return "V  /  Middle up";
            if(ring<.64f)return "V  /  Fold ring";
            if(little<.64f)return "V  /  Fold pinky";
            return "R  /  Ready";
        }
        void GestureCue(bool dragging)
        {
            if(!vSign||!hold)return;
            var pointer=SpatialInput.Get(SpatialSource.Right);
            rayOnly=pointer.Tracked&&!SpecsHands.IsTracked(SpatialSource.Right)?rayOnly+Time.unscaledDeltaTime:0;
            if(handCue)handCue.text=PoseHint();
            float progress=vSign.HoldProgress;
            bool candidate=progress>0&&!vSign.Recognized;
            bool confirmed=feedback>0;
            if(hold.gameObject.activeSelf!=candidate)hold.gameObject.SetActive(candidate);
            if(candidate)hold.localScale=new Vector3(.32f*progress,.008f,.004f);
            if(!won&&!dragging){
                if(confirmed)status.text=routes.activeSelf?"Paths on   /   follow the dots":"Paths off";
                else if(candidate)status.text="Hold the V sign";
                else if(rayOnly>.45f)status.text=routes.activeSelf?"Ray only   /   pinch Hide paths":"Ray only   /   pinch Show paths";
                else if(guide.isHovered)status.text="Poke, pinch or make a right-hand V";
                else if(reset.isHovered)status.text="Poke or pinch to start over";
            }
            feedback=Mathf.Max(0,feedback-Time.unscaledDeltaTime);
        }
        void Update()
        {
            int count=0;
            bool dragging=false;
            for(int i=0;i<docks.Length;i++){
                bool linked=docks[i].hasSelection;
                if(linked)count++;
                if(beacons[i].activeSelf!=linked)beacons[i].SetActive(linked);
                if(planets[i].isSelected&&!linked)dragging=true;
                if(halos!=null&&i<halos.Length){
                    bool focus=!linked&&(planets[i].isHovered||planets[i].isSelected);
                    if(halos[i].activeSelf!=focus)halos[i].SetActive(focus);
                }
                rotors[i].localRotation=Quaternion.Euler(0,0,Time.time*(i%2==0?12:-16));
            }
            if(count>filled){pulse=1;output.PlayOneShot(count==3?complete:snap);}
            if(count==3&&!won){won=true;LensBridge.Send("foundry.complete",grabs.ToString());}
            if(count!=3)won=false;
            filled=count;
            score.text=filled.ToString()+" / 3";
            status.text=won?"System in balance":dragging?"Release inside the matching orbit":"Grab a planet and match its color";
            GestureCue(dragging);
            help.text=routes.activeSelf?"Hide paths":"Show paths";
            pulse=Mathf.MoveTowards(pulse,0,2.8f*Time.deltaTime);
            score.transform.localScale=Vector3.one*(1+.13f*pulse);
        }
    }
}
