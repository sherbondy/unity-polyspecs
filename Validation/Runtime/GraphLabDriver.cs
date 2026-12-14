using UnityEngine;
using UnityEngine.UI;
using UnityEngine.Playables;

namespace PolySpecs.Lab
{
    public sealed class GraphLabDriver : MonoBehaviour
    {
        public Image panel;
        public Light lamp;
        public Transform guided;
        public DefaultAnimationStarter starter;
        public int cursor;
        public float[] row;
        PlayableGraph graph;
        ScriptPlayable<ScreenFaderMixerBehaviour> imageMixer;
        ScriptPlayable<LightControlMixerBehaviour> lightMixer;
        ScriptPlayable<TimeDilationMixerBehaviour> rateMixer;
        public void Start()
        {
            graph = PlayableGraph.Create("Mixers");
            graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
            row = new float[13];
            imageMixer = ScriptPlayable<ScreenFaderMixerBehaviour>.Create(graph, 2);
            lightMixer = ScriptPlayable<LightControlMixerBehaviour>.Create(graph, 2);
            rateMixer = ScriptPlayable<TimeDilationMixerBehaviour>.Create(graph, 2);
            var a = ScriptPlayableOutput.Create(graph, "Backdrop");
            var b = ScriptPlayableOutput.Create(graph, "Point");
            var c = ScriptPlayableOutput.Create(graph, "Rate");
            a.SetUserData(panel); a.SetSourcePlayable(imageMixer);
            b.SetUserData(lamp); b.SetSourcePlayable(lightMixer);
            c.SetSourcePlayable(rateMixer);
            for (int i=0; i<2; i++)
            {
                var fader = ScriptPlayable<ScreenFaderBehaviour>.Create(graph);
                fader.GetBehaviour().color = i==0 ? new Color(.1f,.2f,.4f,.8f) : new Color(.5f,.2f,.1f,.6f);
                var spot = ScriptPlayable<LightControlBehaviour>.Create(graph);
                var data = spot.GetBehaviour();
                data.color = i==0 ? Color.red : Color.green;
                data.intensity = i==0 ? .8f : 2f;
                data.range = i==0 ? 4 : 9;
                data.bounceIntensity = .5f + i;
                var rate = ScriptPlayable<TimeDilationBehaviour>.Create(graph);
                rate.GetBehaviour().timeScale = .5f + i;
                graph.Connect(fader,0,imageMixer,i);
                graph.Connect(spot,0,lightMixer,i);
                graph.Connect(rate,0,rateMixer,i);
            }
            graph.Play();
        }
        public void Update()
        {
            if (cursor>=80)return;
            float t = (cursor%20)/20f;
            float u = (cursor/20+1)/4f;
            for (int i=0;i<2;i++)
            {
                float w = (i==0 ? t : 1-t)*u;
                imageMixer.SetInputWeight(i,w);
                lightMixer.SetInputWeight(i,w);
                rateMixer.SetInputWeight(i,w);
            }
            graph.Evaluate(1f/60);
            var col = panel.color;
            row[0]=col.r;row[1]=col.g;row[2]=col.b;row[3]=col.a;
            col = lamp.color;
            row[4]=col.r;row[5]=col.g;row[6]=col.b;
            row[7]=lamp.range;row[8]=lamp.intensity;row[9]=lamp.bounceIntensity;
            row[10]=Time.timeScale;
            row[11]=starter.DefaultClip.length;
            row[12]=starter.Animator==guided.GetComponent<Animator>() ? 1 : 0;
            cursor++;
            if(cursor==80)graph.Destroy();
        }
        public void OnDestroy(){if(graph.IsValid())graph.Destroy();}
    }
}
