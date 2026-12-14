using UnityEngine;
using Unity.Profiling;

namespace PolySpecs.Arcade
{
    /// <summary>Set the wind heading and lift to send a balloon to three observation posts.</summary>
    public sealed class Updraft:MonoBehaviour
    {
        static readonly ProfilerMarker flightTick=new ProfilerMarker("Updraft.Flight");
        public UpdraftControl heading,lift,launch;
        public Transform balloon,envelope,basket,windSock;
        public Transform[] clouds,ports;
        public GameObject[] lights,progress;
        public GameObject readyKey,flare;
        public TextMesh message,counter,action;
        public int delivered;
        public bool flying,complete;
        public bool Ready=>!flying&&!complete&&heading.value==heading.target&&lift.value==lift.target;
        float age,elapsed;
        Vector3 home,from,to;
        string prompt;

        void Start()
        {
            home=balloon.localPosition;
            Restart();
        }
        void Route()
        {
            heading.SetGoal(delivered==0?0:delivered==1?4:2);
            lift.SetGoal(delivered==0?3:delivered==1?1:4);
            counter.text=(delivered+1)+" / 3";
        }

        /// <summary>Return to the launch pad, including during a flight.</summary>
        public void Restart()
        {
            delivered=0;flying=complete=false;
            for(int i=0;i<3;i++){
                lights[i].SetActive(false);progress[i].SetActive(false);
            }
            balloon.localPosition=home;balloon.localScale=Vector3.one;
            flare.SetActive(false);
            heading.SetValue(2);lift.SetValue(0);Route();
            UpdatePanel();
        }

        /// <summary>Start a flight if both pointers are on their gold stops.</summary>
        public void Launch()
        {
            if(!Ready)return;
            flying=true;elapsed=0;from=balloon.localPosition;
            to=ports[delivered].localPosition+Vector3.up*.12f+Vector3.back*.108f;
            flare.SetActive(true);
            UpdatePanel();
        }
        void UpdatePanel()
        {
            var canGo=Ready;
            string text=complete?"Three deliveries! Reset to fly again":flying?"Flying to the next outpost":
                canGo?"Ready for takeoff. Press Fly":heading.value==heading.target?"Move Lift to the gold mark":
                lift.value==lift.target?"Turn Wind to the gold mark":"Match both gold marks";
            if(text==prompt)return;
            prompt=text;message.text=text;
            action.text=complete?"Done":flying?"Away":"Fly";
            readyKey.SetActive(canGo);
        }
        void Flight(float dt)
        {
            elapsed+=dt;
            var t=Mathf.Clamp01(elapsed/1.65f);
            float ease=t*t*(3-2*t),arc=4*t*(1-t);
            balloon.localPosition=Vector3.Lerp(from,to,ease)+new Vector3(.024f*arc,.13f*arc,.095f*arc);
            balloon.localScale=Vector3.one*Mathf.Lerp(1,.45f,ease);
            if(t>=.9f)lights[delivered].SetActive(true);
            // Leave the last balloon moored. Between routes, pack it down
            // at the dock and inflate the next one on the launch pad.
            if(delivered<2&&elapsed>=1.85f){
                float pack=Mathf.Clamp01((elapsed-1.85f)/.27f);
                float inflate=Mathf.Clamp01((elapsed-2.12f)/.38f);
                balloon.localPosition=inflate>0?home:to;
                float size=inflate>0?inflate*inflate*(3-2*inflate):.45f*(1-pack*pack*(3-2*pack));
                balloon.localScale=Vector3.one*Mathf.Max(.001f,size);
                flare.SetActive(false);
                if(elapsed<2.5f)return;
            }
            if(elapsed<2.15f)return;
            flare.SetActive(false);progress[delivered].SetActive(true);
            delivered++;
            flying=false;
            complete=delivered==3;
            if(complete){counter.text="3 / 3";return;}
            Route();
        }
        void Update()
        {
            float dt=Mathf.Min(.1f,Time.deltaTime);
            age+=dt;
            if(flying){
                using(flightTick.Auto())Flight(dt);
            }else if(!complete){
                balloon.localPosition=home+Vector3.up*(.009f*Mathf.Sin(age*2.1f));
                balloon.localScale=Vector3.one;
            }
            envelope.localRotation=Quaternion.Euler(0,Mathf.Sin(age*.8f)*10,2*Mathf.Sin(age*1.7f));
            basket.localRotation=Quaternion.Euler(0,0,2*Mathf.Sin(age*1.7f-.3f));
            windSock.localRotation=Quaternion.Euler(0,0,(heading.value-2)*9+3*Mathf.Sin(age*3));
            for(int i=0;i<clouds.Length;i++){
                var p=clouds[i].localPosition;
                p.y=(i==0?.255f:.315f)+.013f*Mathf.Sin(age*.73f+i*1.6f);
                clouds[i].localPosition=p;
            }
            UpdatePanel();
        }
    }
}
