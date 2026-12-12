using UnityEngine;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using PolySpecs.XR;

namespace PolySpecs.Arcade
{
    /// <summary>Five playable flowers with an echo challenge, XR Hands joint displays and optional surface placement.</summary>
    public sealed class SignalGarden : MonoBehaviour
    {
        public PolyHands hands;
        public SpecsHandVisual leftHand,rightHand;
        public Transform stage;
        public Transform[] markers,flowers,sparks;
        public XRSimpleInteractable[] notes;
        public XRSimpleInteractable echo,place;
        public TextMesh prompt,left,right,placeText,echoText,points;
        public AudioSource speaker;
        public AudioClip[] tones;
        public AudioClip victory;
        public int[] pattern={0,2,4,1,3};
        public float[] pulses=new float[5];
        public int score,step,notesPlayed;
        public bool listening,demonstrating,grounded;
        float nextBeat,expires;
        Vector3 home;
        Quaternion orientation;
        void Awake()
        {
            home=stage.position;orientation=stage.rotation;
        }
        void OnEnable()
        {
            echo.selectEntered.AddListener(Challenge);
            place.selectEntered.AddListener(Anchor);
            for(int i=0;i<notes.Length;i++)notes[i].selectEntered.AddListener(Struck);
        }
        void OnDisable()
        {
            echo.selectEntered.RemoveListener(Challenge);
            place.selectEntered.RemoveListener(Anchor);
            for(int i=0;i<notes.Length;i++)notes[i].selectEntered.RemoveListener(Struck);
        }
        void Challenge(SelectEnterEventArgs args)=>Begin();
        /// <summary>Light five flowers in sequence. A closed left fist or the Echo control can start this.</summary>
        public void Begin()
        {
            listening=false;demonstrating=true;score=0;step=0;
            nextBeat=Time.time+.28f;
            prompt.text="Watch the five blooms";
            echoText.text="Replay";
        }
        void Anchor(SelectEnterEventArgs args)
        {
            if(grounded){Home();return;}
            if(!SpecsSurface.Available)
            {
                prompt.text="Aim at a table or floor";
                expires=Time.time+2;
                return;
            }
            var up=SpecsSurface.Normal;
            if(Vector3.Dot(up,Vector3.up)<.68f){
                prompt.text="Choose a level surface";
                expires=Time.time+2;
                return;
            }
            var forward=Vector3.ProjectOnPlane(SpecsSurface.Point-Camera.main.transform.position,up);
            if(forward.sqrMagnitude<.001f)forward=Vector3.ProjectOnPlane(Vector3.forward,up);
            stage.SetPositionAndRotation(SpecsSurface.Point+up*.565f,Quaternion.LookRotation(forward,up));
            grounded=true;placeText.text="Bring back";
        }
        /// <summary>Restore the tabletop layout, including after a right-hand V sign.</summary>
        public void Home()
        {
            stage.SetPositionAndRotation(home,orientation);
            grounded=false;placeText.text="Place";
        }
        void Ring(int index)
        {
            speaker.PlayOneShot(tones[index]);
            pulses[index]=1;
        }
        void Struck(SelectEnterEventArgs args)
        {
            if(demonstrating)return;
            var key=args.interactableObject as XRSimpleInteractable;
            int index=0;
            while(index<notes.Length&&notes[index]!=key)index++;
            if(index==notes.Length)return;
            Ring(index);notesPlayed++;
            if(!listening)return;
            if(pattern[score]!=index)
            {
                score=0;prompt.text="Try from the first flower";
                return;
            }
            score++;prompt.text="Echo the pattern";
            if(score==pattern.Length)
            {
                speaker.PlayOneShot(victory);
                prompt.text="Perfect echo";listening=false;
                expires=Time.time+2;
                echoText.text="Again";
                LensBridge.Send("garden.complete",notesPlayed.ToString());
            }
        }
        void ShowHand(Handedness side,SpecsHandVisual visual,TextMesh readout)
        {
            var subsystem=hands.Subsystem;
            int count=visual?visual.TrackedCount:0;
            bool ok=count>0&&subsystem!=null&&subsystem.running;
            string label=side==Handedness.Left?"L  ":"R  ";
            if(!ok){readout.text=label+"—";return;}
            var gestures=subsystem.GetCommonGestures(side);
            int pinch=gestures.TryGetPinchValue(out float value)?Mathf.RoundToInt(value*100):0;
            readout.text=label+count.ToString()+" joints  "+pinch.ToString()+"%";
        }
        void LateUpdate()
        {
            ShowHand(Handedness.Left,leftHand,left);
            ShowHand(Handedness.Right,rightHand,right);
        }
        void Update()
        {
            if(demonstrating&&Time.time>=nextBeat)
            {
                if(step<pattern.Length){Ring(pattern[step++]);nextBeat=Time.time+(step%2==0?.70f:.53f);}
                else {listening=true;demonstrating=false;prompt.text="Your turn";}
            }
            if(!listening&&!demonstrating&&Time.time>=expires)prompt.text="Touch a bloom or pinch from afar";
            points.text=demonstrating?(step.ToString()+" / 5"):score.ToString()+" / 5";
            for(int i=0;i<flowers.Length;i++)
            {
                bool hover=notes[i].isHovered;
                pulses[i]=Mathf.MoveTowards(pulses[i],0,Time.deltaTime*2.5f);
                float k=pulses[i];
                flowers[i].localScale=Vector3.one*(1+k*.22f+(hover?.1f:0));
                flowers[i].localRotation=Quaternion.Euler(0,0,5*Mathf.Sin(Time.time*1.3f+i*3)+k*28);
                sparks[i].localScale=Vector3.one*(1+(1-k)*.34f);
                if(sparks[i].gameObject.activeSelf!=(k>.05f))sparks[i].gameObject.SetActive(k>.05f);
            }
        }
    }
}
