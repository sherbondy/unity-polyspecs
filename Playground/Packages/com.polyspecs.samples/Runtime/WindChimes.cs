using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Arcade
{
    /// <summary>Blow a silk tail through three rings. Only a measured cloth vertex can ring a bell.</summary>
    public sealed class WindChimes : MonoBehaviour
    {
        public Cloth silk;
        public int tip;
        public Transform bead;
        public Transform[] rings;
        public Renderer[] lamps;
        public GameObject[] notes,indicators;
        public XRSimpleInteractable left,calm,right,reset;
        public TextMesh caption,score;
        public AudioSource output;
        public AudioClip[] tones;
        public Material sleeping,lit,hit;
        public int count,direction;
        public bool complete;
        public float contact;
        float flash,time;
        int ringing;

        void OnEnable()
        {
            left.selectEntered.AddListener(Left);
            right.selectEntered.AddListener(Right);
            calm.selectEntered.AddListener(Calm);
            reset.selectEntered.AddListener(ResetGame);
        }
        void OnDisable()
        {
            left.selectEntered.RemoveListener(Left);
            right.selectEntered.RemoveListener(Right);
            calm.selectEntered.RemoveListener(Calm);
            reset.selectEntered.RemoveListener(ResetGame);
        }
        void Left(SelectEnterEventArgs e)=>Blow(-1);
        void Calm(SelectEnterEventArgs e)=>Blow(0);
        void Right(SelectEnterEventArgs e)=>Blow(1);
        void ResetGame(SelectEnterEventArgs e)=>Restart();
        void Start()
        {
            // Unity restores this property to 10 Hz when the scene loads.
            // Set it on the running cloth so damping is consistent after a reload.
            silk.stiffnessFrequency=240;
            Restart();
        }

        /// <summary>Change the wind. The fabric keeps its momentum when you switch directions.</summary>
        public void Blow(int side)
        {
            direction=Mathf.Clamp(side,-1,1);
            silk.externalAcceleration=new Vector3(direction*8.6f,0,-.32f);
            for(int j=0;j<3;j++)indicators[j].SetActive(j==direction+1);
        }
        /// <summary>Return to still air and clear the tune. The ribbon falls back naturally.</summary>
        public void Restart()
        {
            time=0;count=0;flash=0;contact=0;complete=false;ringing=-1;
            silk.ClearTransformMotion();
            Blow(0);
            Refresh();
        }
        int Target()=>count==0?0:count==1?2:1;
        void Refresh()
        {
            score.text=count+" / 3";
            caption.text=complete?"All three chimes!":count==0?"Guide the tip to the left ring":
                count==1?"Catch the ring on the right":"Let the tip fall to the center";
            for(int j=0;j<3;j++){
                bool done=complete||j==0&&count>0||j==2&&count>1;
                notes[j].SetActive(done);
                lamps[j].sharedMaterial=done?hit:j==Target()?lit:sleeping;
            }
        }
        void LateUpdate()
        {
            float dt=Time.deltaTime;
            time+=dt;
            if(flash>0)flash=Mathf.Max(0,flash-dt);
            var tail=silk.vertices;
            if(tip<0||tip>=tail.Length)return;
            // The mesh and its single root bone share a local frame. Keep
            // the test in board space even when the whole game is moved.
            var p=transform.InverseTransformPoint(silk.transform.TransformPoint(tail[tip]));
            bead.localPosition=p+new Vector3(0,0,-.008f);
            int next=Target();
            if(!complete){
                Vector3 delta=p-rings[next].localPosition;
                bool inside=delta.x*delta.x+delta.y*delta.y<.075f*.075f;
                contact=inside?contact+Mathf.Min(dt,.05f):0;
                if(contact>=.26f){
                    flash=.52f;ringing=next;contact=0;
                    output.PlayOneShot(tones[count]);count++;
                    complete=count==3;
                    Refresh();
                }
            }
            for(int j=0;j<3;j++){
                float s=j==ringing&&flash>0?1+.34f*Mathf.Sin(flash*6f):
                    j==Target()&&!complete?1.045f+.055f*Mathf.Sin(time*4f)+contact*.78f:1;
                rings[j].localScale=Vector3.one*s;
            }
        }
    }
}
