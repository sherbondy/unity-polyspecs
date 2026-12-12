using UnityEngine;

namespace PolySpecs.Arcade
{
    /// <summary>Single-action timing game. Six gates, three misses and a faster orbit on each hit.</summary>
    public sealed class PrismRelay : MonoBehaviour
    {
        public Transform hand, gate, core;
        public Transform[] sparks;
        public GameObject[] sockets, lives;
        public TextMesh score, hint, badge;
        public AudioSource audioOut;
        public AudioClip hit, miss, finish;
        public float speed=96, window=22;
        public float angle, target=90, pulse, timer;
        public int points, mistakes, record;
        public bool playing, ended;
        void Start()
        {
            record=PlayerPrefs.GetInt("prism.best",0);
            Refresh();
        }
        public void Begin()
        {
            playing=true;ended=false;points=0;mistakes=0;angle=0;target=90;timer=30;
            pulse=.5f;audioOut.PlayOneShot(hit);Refresh();
        }
        public void Strike()
        {
            if(!playing){Begin();return;}
            if(Mathf.Abs(Mathf.DeltaAngle(angle,target))<=window)
            {
                points++;
                pulse=1;
                target=Mathf.Repeat(target+127+points*7,360);
                audioOut.PlayOneShot(points==sockets.Length?finish:hit);
                if(points>record){record=points;PlayerPrefs.SetInt("prism.best",points);}
                if(points>=sockets.Length)End();
            }
            else
            {
                mistakes++;pulse=-1;audioOut.PlayOneShot(miss);
                if(mistakes>=lives.Length)End();
            }
            Refresh();
        }
        void End()
        {
            playing=false;ended=true;
            LensBridge.Send("result",points.ToString());
        }
        void Refresh()
        {
            score.text=points.ToString()+" / "+sockets.Length.ToString();
            badge.text="BEST   "+record.ToString();
            for(int i=0;i<sockets.Length;i++)sockets[i].SetActive(i<points);
            for(int i=0;i<lives.Length;i++)lives[i].SetActive(i>=mistakes);
            hint.text=playing?"Pinch inside the mint gate":ended?(points==sockets.Length?"Circuit complete   /   Play again":"Signal lost   /   Retry"):"Pinch or tap to start";
        }
        void Update()
        {
            float dt=Time.deltaTime;
            if(SpecsInput.Down)Strike();
            if(playing)
            {
                timer-=dt;
                angle=Mathf.Repeat(angle+dt*(speed+points*16),360);
                if(timer<=0){End();Refresh();}
            }
            else if(!ended)angle=Mathf.Repeat(angle+dt*36,360);
            hand.localRotation=Quaternion.Euler(0,0,angle);
            gate.localRotation=Quaternion.Euler(0,0,target);
            core.localRotation=Quaternion.Euler(22+Mathf.Sin(Time.time)*8,Time.time*44,30);
            float magnitude=Mathf.Abs(pulse);
            core.localScale=Vector3.one*(1+magnitude*.28f);
            gate.localScale=Vector3.one*(1+.015f*Mathf.Sin(Time.time*5)+.05f*magnitude);
            for(int i=0;i<sparks.Length;i++){
                float phase=i*2.4f;
                sparks[i].localScale=Vector3.one*(.009f+.018f*magnitude);
                sparks[i].localPosition=new Vector3(Mathf.Cos(phase),Mathf.Sin(phase),0)*(.19f+.05f*(1-magnitude));
            }
            pulse=Mathf.MoveTowards(pulse,0,dt*2.4f);
        }
    }
}
