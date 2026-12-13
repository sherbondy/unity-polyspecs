using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Arcade
{
    /// <summary>Time a crane release over three docks. The carriage moves on a rail while the pendant and freight swing freely.</summary>
    public sealed class PortShift : MonoBehaviour
    {
        public Rigidbody trolley,pendant,cargo;
        public HingeJoint hinge;
        public XRSimpleInteractable release,reset;
        public Collider[] docks;
        public GameObject[] markers,delivered;
        public TextMesh score,caption,button;
        public Transform guide,wheel;
        public Renderer arrow,foot;
        public Material ready,wait;
        public AudioSource output;
        public AudioClip clack,land,slip;
        public int count,attempts;
        public bool falling,complete,aligned;
        FixedJoint latch;
        float timer,clock,flight;
        bool loading,touched,onTarget;
        int Bay()=>count==0?0:count==1?2:1;

        void OnEnable()
        {
            release.selectEntered.AddListener(Release);
            reset.selectEntered.AddListener(ResetGame);
        }
        void OnDisable()
        {
            release.selectEntered.RemoveListener(Release);
            reset.selectEntered.RemoveListener(ResetGame);
        }
        void Start(){Restart();}
        void ResetGame(SelectEnterEventArgs args){Restart();}
        void Release(SelectEnterEventArgs args){Drop();}
        void UpdateBoard()
        {
            score.text=count+" / 3";
            for(int i=0;i<3;i++){
                markers[i].SetActive(!complete&&Bay()==i);
                delivered[i].SetActive(i==0?count>0:i==2?count>1:count>2);
            }
        }
        void Bind()
        {
            loading=false;flight=0;aligned=false;touched=false;onTarget=false;
            var turn=pendant.rotation;
            var p=pendant.position+turn*new Vector3(0,-.084f,0);
            cargo.transform.SetPositionAndRotation(p,turn);
            cargo.position=p;cargo.rotation=turn;
            cargo.linearVelocity=pendant.GetPointVelocity(p);
            cargo.angularVelocity=pendant.angularVelocity;
            if(!latch){
                latch=cargo.gameObject.AddComponent<FixedJoint>();
                latch.connectedBody=pendant;
                latch.autoConfigureConnectedAnchor=false;
                latch.anchor=Vector3.zero;
                latch.connectedAnchor=new Vector3(0,-.084f,0);
                latch.enableCollision=false;
            }
            cargo.WakeUp();
            caption.text="Land on dock 0"+(Bay()+1);
            button.text="Drop";
            guide.gameObject.SetActive(true);
            arrow.sharedMaterial=foot.sharedMaterial=wait;
        }
        /// <summary>Clear all delivered loads and connect a new crate at the hook.</summary>
        public void Restart()
        {
            count=0;attempts=0;complete=false;falling=false;clock=0;
            cargo.gameObject.SetActive(true);
            trolley.position=new Vector3(0,.275f,-.06f);
            pendant.transform.SetPositionAndRotation(new Vector3(0,.013f,-.06f),Quaternion.identity);
            pendant.position=pendant.transform.position;pendant.rotation=Quaternion.identity;
            pendant.linearVelocity=Vector3.zero;pendant.angularVelocity=Vector3.zero;
            UpdateBoard();Bind();
        }
        /// <summary>Release the active fixed joint. The crate keeps the velocity of the swinging load.</summary>
        public void Drop()
        {
            if(complete){Restart();return;}
            if(loading||falling||!latch)return;
            Destroy(latch);latch=null;
            falling=true;attempts++;flight=0;
            guide.gameObject.SetActive(false);
            button.text="Falling";output.PlayOneShot(clack);
        }
        void FinishDrop(bool hit)
        {
            falling=false;loading=true;aligned=false;
            if(hit)count++;
            complete=count==3;
            timer=hit?.62f:.72f;
            caption.text=complete?"All three docks supplied":hit?"Delivered":"Missed the mark";
            button.text=complete?"Again":"Loading";
            output.PlayOneShot(hit?land:slip);
            if(hit)cargo.gameObject.SetActive(false);
            UpdateBoard();
        }
        internal void Arrived(Collider surface)
        {
            if(!falling)return;
            int target=Bay();
            // A tilted load can touch both docks during the same step.
            // Collect that step's contacts before resolving a miss.
            touched=true;
            if(surface==docks[target]&&Mathf.Abs(cargo.position.x-docks[target].transform.position.x)<.108f)
                onTarget=true;
        }
        void FixedUpdate()
        {
            clock+=Time.fixedDeltaTime;
            float x=Mathf.Sin(clock*1.32f)*.367f;
            trolley.MovePosition(new Vector3(x,.275f,-.06f));
            if(falling){
                flight+=Time.fixedDeltaTime;
                if(touched)FinishDrop(onTarget);
                else if(flight>.85f||cargo.position.y<-.68f)FinishDrop(false);
            }else if(loading&&!complete){
                timer-=Time.fixedDeltaTime;
                if(timer<=0){
                    cargo.gameObject.SetActive(true);
                    Bind();
                }
            }
        }
        void Update()
        {
            wheel.localRotation=Quaternion.Euler(0,0,-trolley.position.x*1520);
            if(loading||falling||complete)return;
            // A ballistic estimate is guidance only. Scoring always waits
            // for the actual collider callback, including a glancing miss.
            var p=cargo.position;var speed=cargo.linearVelocity;
            float fall=(speed.y+Mathf.Sqrt(Mathf.Max(0,speed.y*speed.y+19.62f*(p.y+.226f))))/9.81f;
            float x=p.x+speed.x*fall;
            guide.localPosition=new Vector3(x,-.267f,-.149f);
            bool now=Mathf.Abs(x-docks[Bay()].transform.position.x)<.093f;
            if(aligned!=now){
                aligned=now;
                arrow.sharedMaterial=foot.sharedMaterial=aligned?ready:wait;
                caption.text=aligned?"On target  /  Drop now":"Land on dock 0"+(Bay()+1);
            }
        }
    }
}
