using UnityEngine;
using UnityEngine.Playables;

namespace PolySpecs.Lab
{
    public sealed class ClockDriver : MonoBehaviour
    {
        public sealed class Trace : PlayableBehaviour
        {
            public int starts, stops, prepared, processed, created, destroyed, plays, pauses, order;
            public float dt;
            public int phase, processPhase;
            public override void OnGraphStart(Playable p){starts++;order=order*10+1;}
            public override void OnBehaviourPlay(Playable p,FrameData f){plays++;order=order*10+2;}
            public override void OnBehaviourPause(Playable p,FrameData f){pauses++;order=order*10+3;}
            public override void OnGraphStop(Playable p){stops++;order=order*10+4;}
            public override void OnPlayableCreate(Playable p){created++;order=order*10+5;}
            public override void OnPlayableDestroy(Playable p){destroyed++;order=order*10+6;}
            public override void PrepareFrame(Playable p,FrameData f)
            {
                dt=f.deltaTime;phase=(int)f.evaluationType;prepared++;
            }
            public override void ProcessFrame(Playable p, FrameData f, object data)
            {
                processPhase=(int)f.evaluationType;
                processed++;
            }
        }
        public int number, completed;
        public float unscaled;
        public float[] record;
        public int[] stats;
        Trace monitor;
        PlayableGraph game,real;
        ScriptPlayable<Trace> clock;
        Playable raw;
        double before;
        void Start()
        {
            record=new float[5];
            stats=new int[14];
            game=PlayableGraph.Create("Default clock");
            game.SetTimeUpdateMode(DirectorUpdateMode.GameTime);
            clock=ScriptPlayable<Trace>.Create(game);
            monitor=clock.GetBehaviour();
            ScriptPlayableOutput.Create(game,"Script").SetSourcePlayable(clock);
            game.Play();
            real=PlayableGraph.Create("Unscaled clock");
            real.SetTimeUpdateMode(DirectorUpdateMode.UnscaledGameTime);
            raw=Playable.Create(real);
            ScriptPlayableOutput.Create(real,"Script").SetSourcePlayable(raw);
            real.Play();
        }
        void Update()
        {
            if(number>=15)return;
            number++;
            if(clock.IsValid())before=clock.GetTime();
            switch(number)
            {
                case 3: clock.Pause();break;
                case 5: clock.Play();break;
                case 6: clock.SetTime(.25);break;
                case 7: clock.SetSpeed(2);break;
                case 8: game.Stop();break;
                case 10: game.Play();break;
                case 12: game.Destroy();break;
            }
        }
        void LateUpdate()
        {
            if(completed==number||number>15)return;
            completed=number;
            unscaled=Time.unscaledDeltaTime;
            record[0]=(float)before;
            record[1]=clock.IsValid()?(float)clock.GetTime():-1;
            record[2]=(float)raw.GetTime();
            record[3]=monitor.dt;
            record[4]=Time.deltaTime;
            stats[0]=monitor.starts;
            stats[1]=monitor.stops;
            stats[2]=monitor.created;
            stats[3]=monitor.destroyed;
            stats[4]=monitor.plays;
            stats[5]=monitor.pauses;
            stats[6]=monitor.prepared;
            stats[7]=monitor.processed;
            stats[8]=monitor.order;
            stats[9]=monitor.phase;
            stats[10]=monitor.processPhase;
            stats[11]=game.IsValid()?1:0;
            stats[12]=clock.IsValid()?1:0;
            stats[13]=game.IsValid()?(int)game.GetTimeUpdateMode():-1;
            monitor.order=0;
        }
        void OnDestroy()
        {
            if(game.IsValid())game.Destroy();
            if(real.IsValid())real.Destroy();
        }
    }
}
