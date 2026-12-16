using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Arcade
{
    /// <summary>Hear a phrase, then play it back with rays or fingertips. All four notes are generated in C#.</summary>
    public sealed class EchoKeys : MonoBehaviour
    {
        public XRSimpleInteractable[] keys;
        public XRSimpleInteractable play,reset;
        public TextMesh prompt,score,action;
        public AudioSource[] voices;
        public Transform[] bars,faces;
        public Renderer[] steps;
        public Material[] colors;
        public Material dark,pending;
        public GameObject[] halos;
        public int round,length,cursor,mistakes,replays,played;
        public bool ready,listening,answering,complete;
        public float peak;
        const int Rate=24000,Frames=9600,Chunk=1200;
        readonly float[] pitches={261.6256f,329.6276f,391.9954f,440};
        readonly float[] block=new float[Chunk];
        readonly float[] spectrum=new float[512];
        readonly float[] lights=new float[4];
        readonly AudioClip[] tones=new AudioClip[4];
        readonly int[] phrase=new int[5];
        int voice,offset,beat,seed;
        float delay,analyze;
        bool queued;

        void OnEnable()
        {
            keys[0].selectEntered.AddListener(C);
            keys[1].selectEntered.AddListener(E);
            keys[2].selectEntered.AddListener(G);
            keys[3].selectEntered.AddListener(A);
            play.selectEntered.AddListener(Again);
            reset.selectEntered.AddListener(Clear);
            Restart();
        }
        void OnDisable()
        {
            keys[0].selectEntered.RemoveListener(C);
            keys[1].selectEntered.RemoveListener(E);
            keys[2].selectEntered.RemoveListener(G);
            keys[3].selectEntered.RemoveListener(A);
            play.selectEntered.RemoveListener(Again);
            reset.selectEntered.RemoveListener(Clear);
            foreach(var v in voices)if(v)v.Stop();
        }
        void OnDestroy()
        {
            foreach(var clip in tones)if(clip)Destroy(clip);
        }

        void C(SelectEnterEventArgs args)=>Press(0);
        void E(SelectEnterEventArgs args)=>Press(1);
        void G(SelectEnterEventArgs args)=>Press(2);
        void A(SelectEnterEventArgs args)=>Press(3);
        void Again(SelectEnterEventArgs args)=>Play();
        void Clear(SelectEnterEventArgs args)=>Restart();

        // Write a short block per Update. There is no imported audio, no
        // native plugin in the game, and no requirement for an audio thread.
        void Synthesize()
        {
            var source=voices[voice];
            if(offset==0)source.clip=tones[voice]=AudioClip.Create("Key "+voice,Frames,1,Rate,false);
            float frequency=pitches[voice];
            for(int i=0;i<Chunk;i++){
                float t=(offset+i)/(float)Rate;
                float x=2*Mathf.PI*t*frequency;
                float gain=Mathf.Min(1,t*125)*Mathf.Min(1,(.4f-t)*20);
                float bell=Mathf.Sin(x)+.34f*Mathf.Sin(2*x)+.12f*Mathf.Sin(4*x);
                block[i]=.52f*gain*bell*Mathf.Exp(-6*t);
            }
            if(!source.clip.SetData(block,offset)){
                prompt.text="Audio setup failed";
                enabled=false;
                return;
            }
            offset+=Chunk;
            if(offset==Frames){
                offset=0;
                if(++voice==keys.Length){
                    ready=true;
                    prompt.text="Try a key or press Play";
                    if(queued)Play();
                }
            }
        }

        /// <summary>Return to free play. Prepared notes are reused across games.</summary>
        public void Restart()
        {
            queued=complete=listening=answering=false;
            round=length=cursor=beat=mistakes=replays=played=0;
            delay=peak=analyze=0;
            Silence();
            for(int i=0;i<bars.Length;i++)bars[i].localScale=new Vector3(.013f,.009f,.004f);
            action.text="Play";
            score.text="FREE PLAY";
            prompt.text=ready?"Try a key or press Play":"Tuning keys...";
            Progress();
        }

        void Silence()
        {
            for(int i=0;i<4;i++){
                voices[i].Stop();
                lights[i]=0;
                halos[i].SetActive(false);
                faces[i].localPosition=Vector3.zero;
            }
        }

        void Progress()
        {
            for(int i=0;i<steps.Length;i++)
                steps[i].sharedMaterial=i<cursor?colors[phrase[i]]:i<length?pending:dark;
        }

        /// <summary>Start a new game or repeat the current phrase from the first beat.</summary>
        public void Play()
        {
            if(!ready){queued=true;return;}
            if(complete)Restart();
            if(round==0){
                round=1;
                // A small permutation gives each round a recognizable motif.
                // Subsequent games rotate the starting note.
                int first=seed++%4;
                for(int i=0;i<5;i++)phrase[i]=(first+(i==0?0:i==1?2:i==2?1:i==3?3:2))%4;
            }else replays++;
            Listen(.36f,"Listen");
        }
        void Listen(float seconds,string caption)
        {
            Silence();
            beat=cursor=0;
            length=round+2;
            delay=seconds;
            listening=true;answering=false;
            score.text="ROUND  "+round+" / 3";
            prompt.text=caption;
            action.text="Replay";
            Progress();
        }
        void Ring(int i)
        {
            played++;
            lights[i]=.39f;
            voices[i].Play();
        }
        /// <summary>Sound a key. Only notes played during the answer count toward the phrase.</summary>
        public void Press(int key)
        {
            if(!ready||key<0||key>3||listening)return;
            if(answering&&phrase[cursor]!=key){
                mistakes++;
                Listen(1.05f,"Try again");
                Ring(key);
                return;
            }
            Ring(key);
            if(!answering)return;
            cursor++;
            Progress();
            if(cursor!=length)return;
            answering=false;
            if(round==3){
                complete=true;
                prompt.text="All three phrases!";
                score.text="COMPLETE";
                action.text="New game";
            }else{
                round++;
                beat=0;
                delay=1.1f;
                listening=true;
                prompt.text="Good ear!";
            }
        }

        void Update()
        {
            if(!ready){Synthesize();return;}
            float dt=Mathf.Min(Time.deltaTime,.1f);
            if(listening){
                delay-=dt;
                if(delay<=0){
                    if(length!=round+2)Listen(0,"Listen");
                    if(beat==length){
                        listening=false;answering=true;
                        prompt.text="Your turn";
                    }else{
                        prompt.text="Listen";
                        Ring(phrase[beat++]);
                        delay=.63f;
                    }
                }
            }
            for(int i=0;i<4;i++){
                if(lights[i]<=0)continue;
                lights[i]=Mathf.Max(0,lights[i]-dt);
                halos[i].SetActive(lights[i]>0);
                float touch=Mathf.Min(1,lights[i]*8);
                faces[i].localPosition=new Vector3(0,-.009f*touch,.006f*touch);
            }

            // The display reads the actual mix, independent of which keys
            // are highlighted. Limit FFT work to 30 updates per second.
            analyze-=dt;
            if(analyze>0)return;
            analyze=1f/30;
            AudioListener.GetSpectrumData(spectrum,0,FFTWindow.Hanning);
            for(int i=0;i<bars.Length;i++){
                float level=spectrum[3+i*2]+spectrum[4+i*2];
                peak=Mathf.Max(peak,level);
                var bar=bars[i];
                float height=.009f+.103f*Mathf.Clamp01(Mathf.Sqrt(level)*3);
                bar.localScale=new Vector3(.013f,Mathf.Max(height,bar.localScale.y*.79f),.004f);
            }
        }
    }
}
