using UnityEngine;
using UnityEngine.InputSystem;

namespace PolySpecs.Arcade
{
    /// <summary>Release both walkers so they reach the finish within a fifth of a second.</summary>
    public sealed class StrideSync:MonoBehaviour
    {
        public const float StartX=-.866f,FinishX=.856f,Pace=.80f,Window=.20f;
        public Animator mint,amber;
        public TextMesh instructions,clock;
        public Transform indicator;
        public GameObject window,finish;
        public StrideKey[] keys;
        public bool mintMoving,amberMoving,complete,won;
        public float lead,elapsed,mintTime,amberTime,gap;
        Vector3 mintOrigin,amberOrigin;

        void Start()
        {
            mintOrigin=mint.transform.localPosition;
            amberOrigin=amber.transform.localPosition;
            float length=FinishX-StartX;
            float first=length/(Pace*mint.humanScale*mint.transform.localScale.x);
            float second=length/(Pace*amber.humanScale*amber.transform.localScale.x);
            lead=first-second;
            ResetRace();
        }

        static void Rewind(Animator runner,Vector3 origin)
        {
            runner.speed=0;
            runner.Play("Stride",0,0);
            runner.Update(0);
            // A zero-time seek can still send the previous step to OnAnimatorMove.
            runner.transform.localPosition=origin;
        }

        public void ResetRace()
        {
            mintMoving=amberMoving=won=complete=false;
            elapsed=gap=0;mintTime=amberTime=-1;
            Rewind(mint,mintOrigin);Rewind(amber,amberOrigin);
            indicator.localPosition=new Vector3(-.344f,0,-.019f);
            window.SetActive(false);finish.SetActive(false);
            instructions.text="Launch mint first";
            clock.text="READY";
        }

        public void Press(int lane)
        {
            if(lane==2){ResetRace();return;}
            if(complete)return;
            if(lane==0&&!mintMoving){
                mintMoving=true;mint.speed=1;
                instructions.text=amberMoving?"Watch the line":"Release amber in the white zone";
                clock.text="GO";
            }
            if(lane==1&&!amberMoving){
                amberMoving=true;amber.speed=1;
                instructions.text=mintMoving?"Watch the line":"Launch mint";
                clock.text="GO";
            }
        }

        void Update()
        {
            var keyboard=Keyboard.current;
            if(keyboard==null)return;
            if(keyboard.rKey.wasPressedThisFrame)ResetRace();
            else{
                if(keyboard.aKey.wasPressedThisFrame)Press(0);
                if(keyboard.dKey.wasPressedThisFrame)Press(1);
            }
        }

        float Arrival(Animator runner)
        {
            float over=runner.transform.localPosition.x-FinishX;
            if(over<0)return -1;
            float speed=Pace*runner.humanScale*runner.transform.localScale.x;
            runner.speed=0;
            return elapsed-over/speed;
        }

        void LateUpdate()
        {
            if(complete||!mintMoving&&!amberMoving)return;
            elapsed+=Time.deltaTime;
            if(!amberMoving){
                float progress=Mathf.Clamp01(elapsed/(2*lead));
                indicator.localPosition=new Vector3(Mathf.Lerp(-.344f,.344f,progress),0,-.019f);
                bool now=Mathf.Abs(lead-elapsed)<=Window;
                if(now!=window.activeSelf)window.SetActive(now);
            }else if(window.activeSelf)window.SetActive(false);
            if(mintMoving&&mintTime<0)mintTime=Arrival(mint);
            if(amberMoving&&amberTime<0)amberTime=Arrival(amber);
            if(mintTime<0||amberTime<0)return;
            complete=true;
            gap=Mathf.Abs(mintTime-amberTime);
            won=gap<=Window;
            finish.SetActive(won);
            instructions.text=won?"Photo finish!":mintTime<amberTime?"Try amber sooner":"Try amber later";
            clock.text=Mathf.RoundToInt(gap*1000)+" ms";
        }
    }
}
