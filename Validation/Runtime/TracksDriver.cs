using UnityEngine;
using UnityEngine.UI;
using UnityEngine.Playables;

namespace PolySpecs.Lab
{
    // The test driver records scene observables. Track, clip and mixer
    // implementations stay in their read-only, private sample checkout.
    public sealed class TracksDriver : MonoBehaviour
    {
        public PlayableDirector director;
        public Image panel;
        public Light lamp;
        public Text label;
        public Transform beacon;
        public float[] row;
        public int cursor;
        public void Start()
        {
            row = new float[24];
            director.Play();
        }

        public void Update()
        {
            if(cursor>=82)return;
            if(cursor==81)director.Stop();
            else
            {
                director.time=(cursor<=40?cursor:80-cursor)*.0625;
                director.Evaluate();
            }
            var ink=panel.color;
            row[0]=ink.r;row[1]=ink.g;row[2]=ink.b;row[3]=ink.a;
            var col=lamp.color;
            row[4]=col.r;row[5]=col.g;row[6]=col.b;
            row[7]=lamp.range;row[8]=lamp.intensity;row[9]=lamp.bounceIntensity;
            row[10]=Time.timeScale;
            var p=beacon.position;
            var q=beacon.rotation;
            row[11]=p.x;row[12]=p.y;row[13]=p.z;
            row[14]=q.x;row[15]=q.y;row[16]=q.z;row[17]=q.w;
            var tint=label.color;
            row[18]=tint.r;row[19]=tint.g;row[20]=tint.b;row[21]=tint.a;
            row[22]=label.fontSize;
            row[23]=label.text=="Wake"?1:label.text=="Drift"?2:label.text=="Rest"?0:-1;
            cursor++;
        }
    }
}
