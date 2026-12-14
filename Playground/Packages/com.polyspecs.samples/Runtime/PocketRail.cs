using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;
using UnityEngine.UI;

namespace PolySpecs.Arcade
{
    /// <summary>Route the night train through five parcels. Both routes use the same clock.</summary>
    public sealed class PocketRail : MonoBehaviour
    {
        public AnimationClip sunLine, moonLine;
        public Animator train;
        public Transform[] wheels, cargo, bursts;
        public Transform lantern;
        public Button sun, moon, reset;
        public GameObject sunLight, moonLight;
        public Text score, prompt, resetLabel;
        public bool[] upper;
        public float[] stops;
        public float seconds=9;
        public int delivered, loops;
        public float progress, blend;
        public bool running, high, won;

        PlayableGraph graph;
        AnimationClipPlayable bright, dark;
        AnimationMixerPlayable junction;
        float clock, last;
        float[] pulses;

        void OnEnable()
        {
            sun.onClick.AddListener(TakeSun);
            moon.onClick.AddListener(TakeMoon);
            reset.onClick.AddListener(Restart);
        }
        void OnDisable()
        {
            sun.onClick.RemoveListener(TakeSun);
            moon.onClick.RemoveListener(TakeMoon);
            reset.onClick.RemoveListener(Restart);
        }
        void Start()
        {
            graph=PlayableGraph.Create("Pocket Rail");
            graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
            bright=AnimationClipPlayable.Create(graph,sunLine);
            dark=AnimationClipPlayable.Create(graph,moonLine);
            junction=AnimationMixerPlayable.Create(graph,2);
            junction.ConnectInput(0,bright,0,1);
            junction.ConnectInput(1,dark,0,0);
            var output=AnimationPlayableOutput.Create(graph,"Engine",train);
            output.SetSourcePlayable(junction);
            graph.Play();
            pulses=new float[cargo.Length];
            Restart();
        }

        /// <summary>Start or switch to the upper gold track.</summary>
        public void TakeSun() => Switch(true);
        /// <summary>Start or switch to the lower blue track.</summary>
        public void TakeMoon() => Switch(false);
        void Switch(bool up)
        {
            if(won)return;
            running=true;
            high=up;
            sunLight.SetActive(up);
            moonLight.SetActive(!up);
            prompt.text="Switch lines to collect all five parcels";
        }

        /// <summary>Return to the first junction. No scene reload or graph rebuild is needed.</summary>
        public void Restart()
        {
            running=false;won=false;high=true;
            loops=0;delivered=0;blend=1;progress=.128f;last=progress;
            sunLight.SetActive(false);moonLight.SetActive(false);
            ShowScore();
            resetLabel.text="Reset";
            prompt.text="Choose Sun or Moon to start";
            for(int i=0;i<cargo.Length;i++){
                cargo[i].gameObject.SetActive(true);
                bursts[i].gameObject.SetActive(false);
                pulses[i]=0;
            }
            Pose();
        }

        void ShowScore() => score.text=delivered+" / "+cargo.Length;
        void Pose()
        {
            // Scrub two clips at a shared phase so changing tracks never
            // changes the engine's distance along the route.
            bright.SetTime(progress*sunLine.length);
            dark.SetTime(progress*moonLine.length);
            junction.SetInputWeight(0,blend);
            junction.SetInputWeight(1,1-blend);
            graph.Evaluate(0);
            float edge=Mathf.Clamp01(Mathf.Min(progress,1-progress)*18);
            lantern.localScale=Vector3.one*edge;
            var turn=Quaternion.Euler(0,0,-progress*2490);
            for(int i=0;i<wheels.Length;i++)wheels[i].localRotation=turn;
        }

        void Update()
        {
            float dt=Time.deltaTime;
            clock+=dt;
            if(running){
                blend=Mathf.MoveTowards(blend,high?1:0,dt*5.6f);
                last=progress;
                progress+=dt/Mathf.Max(3,seconds);
                if(progress>=1){
                    progress-=1;last=0;loops++;
                    prompt.text="Missed parcels stay for another loop";
                }
                Pose();
            }
            for(int i=0;i<cargo.Length;i++){
                var parcel=cargo[i];
                if(parcel.gameObject.activeSelf){
                    float wave=Mathf.Sin(clock*3.4f+i);
                    parcel.localScale=Vector3.one*(1+wave*.075f);
                    parcel.localRotation=Quaternion.Euler(0,0,wave*6);
                    if(running&&last<stops[i]&&progress>=stops[i]&&(upper[i]?blend>.65f:blend<.35f)){
                        parcel.gameObject.SetActive(false);
                        bursts[i].gameObject.SetActive(true);
                        pulses[i]=1;
                        delivered++;
                        ShowScore();
                        if(delivered==cargo.Length){
                            running=false;won=true;
                            prompt.text="All five parcels delivered!";
                            resetLabel.text="Again";
                        }
                    }
                }
                if(pulses[i]>0){
                    pulses[i]=Mathf.Max(0,pulses[i]-dt*1.8f);
                    float t=1-pulses[i];
                    bursts[i].localRotation=Quaternion.Euler(0,0,95*t);
                    bursts[i].localScale=Vector3.one*(.15f+1.25f*Mathf.Sin(t*Mathf.PI));
                    if(pulses[i]==0)bursts[i].gameObject.SetActive(false);
                }
            }
        }
        void OnDestroy(){if(graph.IsValid())graph.Destroy();}
    }
}
