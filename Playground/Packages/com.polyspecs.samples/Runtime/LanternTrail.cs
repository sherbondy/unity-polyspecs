using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Arcade
{
    /// <summary>A travelling tabletop puzzle. Find the right sun or moon to guide a rigged forest companion home.</summary>
    public sealed class LanternTrail : MonoBehaviour
    {
        public Animator friend;
        public Transform view,traveler;
        public GameObject start,moon,sun;
        public XRSimpleInteractable companion,hintButton,resetButton;
        public XRSimpleInteractable[] choices;
        public Transform[] icons;
        public GameObject[] highlights,lanterns,hearts;
        public bool[] isMoon,sequence;
        public TextMesh status,progress,resetLabel;
        public AudioSource audioOut;
        public AudioClip jump,light,wrong,finish,bell;
        public int step,misses,beats;
        public bool over,leaping;
        public float travel;
        int destination=-1;
        float hintTimer,stun,pet;
        Vector3 from,to,startView;
        Quaternion rest;
        static readonly int Jump=Animator.StringToHash("Jump");
        static readonly int Chirp=Animator.StringToHash("Chirp");
        void OnEnable()
        {
            for(int i=0;i<choices.Length;i++)choices[i].selectEntered.AddListener(Picked);
            companion.selectEntered.AddListener(Pet);
            hintButton.selectEntered.AddListener(Request);
            resetButton.selectEntered.AddListener(Return);
        }
        void OnDisable()
        {
            for(int i=0;i<choices.Length;i++)choices[i].selectEntered.RemoveListener(Picked);
            companion.selectEntered.RemoveListener(Pet);
            hintButton.selectEntered.RemoveListener(Request);
            resetButton.selectEntered.RemoveListener(Return);
        }
        void Start()
        {
            startView=view.position;
            rest=traveler.rotation;
            Home();
        }
        void Picked(SelectEnterEventArgs args)
        {
            var target=args.interactableObject as XRSimpleInteractable;
            for(int i=0;i<choices.Length;i++)if(choices[i]==target){Choose(i);return;}
        }
        void Request(SelectEnterEventArgs args)=>Hint();
        void Return(SelectEnterEventArgs args){audioOut.PlayOneShot(bell);Home();}
        void Pet(SelectEnterEventArgs args)
        {
            if(leaping||over)return;
            pet=.85f;
            friend.SetTrigger(Chirp);
            audioOut.PlayOneShot(bell);
            status.text="Pip says hello!";
        }
        /// <summary>Called by the landing clip. The same event runs in the standalone graph.</summary>
        public void Footfall(int value){beats+=value;}
        /// <summary>Show the next safe lantern. Also bound to a right-hand V sign.</summary>
        public void Hint()
        {
            if(leaping||over)return;
            hintTimer=2.4f;audioOut.PlayOneShot(bell);
        }
        /// <summary>Return the camera and character to their initial poses.</summary>
        public void Home()
        {
            step=misses=beats=0;over=leaping=false;
            hintTimer=stun=travel=pet=0;destination=-1;
            traveler.SetPositionAndRotation(start.transform.position,rest);
            view.position=startView;
            friend.ResetTrigger(Jump);friend.ResetTrigger(Chirp);friend.Play("Idle",0,0);
            Refresh();
        }
        void Refresh()
        {
            bool done=step>=sequence.Length;
            over=done||misses>=hearts.Length;
            progress.text=step.ToString()+" / "+sequence.Length.ToString();
            resetLabel.text=over?"Again":"Reset";
            for(int i=0;i<hearts.Length;i++)hearts[i].SetActive(i>=misses);
            if(!over){
                moon.SetActive(sequence[step]);sun.SetActive(!sequence[step]);
                status.text=stun>0?"Try the other lantern":sequence[step]?"Find the moon":"Find the sun";
            }else{
                moon.SetActive(false);sun.SetActive(false);
                status.text=done?"Pip is home!":"The trail went dark";
                LensBridge.Send("trail.result",progress.text);
            }
            start.SetActive(step==0);
            for(int i=0;i<choices.Length;i++)
            {
                int column=i/2;
                bool present=column==step||column==step-1&&i==destination;
                choices[i].gameObject.SetActive(present);
                icons[i].gameObject.SetActive(!over&&column==step);
                lanterns[i].SetActive(column==step-1&&i==destination);
                highlights[i].SetActive(false);
            }
        }
        /// <summary>Choose a tile by index. Ignore repeats, inactive columns and taps during a hop.</summary>
        public void Choose(int index)
        {
            if(leaping||over||stun>0||index<0||index>=choices.Length||index/2!=step)return;
            pet=0;
            if(isMoon[index]!=sequence[step])
            {
                misses++;
                stun=.64f;audioOut.PlayOneShot(wrong);Refresh();return;
            }
            destination=index;
            from=traveler.position;to=choices[index].transform.position;
            leaping=true;travel=hintTimer=0;
            friend.SetTrigger(Jump);
            audioOut.PlayOneShot(jump);
            status.text="Follow the light";
        }
        void Update()
        {
            float dt=Time.deltaTime;
            hintTimer-=dt;
            if(pet>0){pet-=dt;if(pet<=0&&!leaping&&!over)Refresh();}
            if(stun>0){stun-=dt;if(stun<=0&&!over)Refresh();}
            if(leaping)
            {
                travel=Mathf.Min(1,travel+dt/.72f);
                var t=Mathf.SmoothStep(0,1,travel);
                var arc=Mathf.Sin(travel*Mathf.PI);
                traveler.position=Vector3.Lerp(from,to,t)+Vector3.up*(arc*.173f);
                var facing=Quaternion.LookRotation(new Vector3(to.x-from.x,0,(to.z-from.z)*.3f-.195f));
                traveler.rotation=Quaternion.Slerp(rest,facing,arc);
                if(travel>=1){
                    traveler.SetPositionAndRotation(to,rest);
                    leaping=false;step++;Refresh();
                    if(over)friend.SetTrigger(Chirp);
                    audioOut.PlayOneShot(over?finish:light);
                }
            }
            float x=traveler.position.x;
            float back=over?0:1;
            var follow=startView+new Vector3(x-.18f*(1-back),0,traveler.position.z*.24f);
            view.position=Vector3.Lerp(view.position,follow,1-Mathf.Exp(-dt*8));
            if(!over)for(int i=step*2;i<step*2+2;i++)
            {
                bool mark=hintTimer>0&&sequence[step]==isMoon[i];
                bool hover=choices[i].isHovered;
                highlights[i].SetActive(mark||hover);
                float phase=Time.time*3+i;
                float h=.092f+.009f*Mathf.Cos(phase);
                icons[i].localPosition=new Vector3(0,h,0);
                icons[i].localScale=Vector3.one*(mark?1.25f+.08f*Mathf.Sin(phase*4):hover?1.12f:1f);
            }
        }
    }
}
