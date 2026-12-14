using UnityEngine;

namespace PolySpecs.Arcade
{
    /// <summary>Open the channel for three cargo runs. The boat reads the live
    /// Unity terrain under its keel. Each switch moves its neighboring banks.</summary>
    public sealed class Breakwater:MonoBehaviour
    {
        public Terrain shore;
        public TerrainCollider seabed;
        public Transform ship,lightHouse,foam;
        public Transform[] buoys,smoke;
        public GameObject[] raised,lanes,crates,markers;
        public BreakwaterKey[] keys;
        public TextMesh prompt,count,sail;
        public int crossings,turns,selected,hint;
        public bool sailing,won;
        public float progress;
        public const float Sea=-.12f;
        const float Radius=.68f;
        TerrainData original,waterway;
        float[] levels;
        float[,] brush;
        float lastStroke;
        bool moving,open;
        string promptText;
        int direction=1;
        int lastPreview=-2;

        /// <summary>The actual height readings must all be below the waterline.</summary>
        public bool IsOpen=>open&&!moving&&!sailing&&!won;

        void Awake()
        {
            levels=new float[3];brush=new float[9,19];
            original=shore.terrainData;
            waterway=Instantiate(original);
            shore.terrainData=waterway;
            seabed.terrainData=waterway;
            Restart();
        }
        void OnDestroy()
        {
            if(!waterway)return;
            if(shore)shore.terrainData=original;
            if(seabed)seabed.terrainData=original;
            Destroy(waterway);
        }
        static int Change(int id)=>id==0?3:id==1?7:6;
        static float Center(int i)=>(i-1)*.36f;
        /// <summary>Write a smoothly tapered shoal into a 19 by 9 patch.
        /// TerrainData stores samples in row, column order.</summary>
        public static void Sculpt(TerrainData grid,float[,] patch,float[] heights)
        {
            for(int z=0;z<9;z++)for(int x=0;x<19;x++){
                int bank=Mathf.Min(2,x/6);
                float dx=(x-3-6*bank)/2.83f,dz=(z-4)/4f;
                float ridge=Mathf.Clamp01(1-dx*dx-dz*dz);
                patch[z,x]=.06f+.66f*heights[bank]*Mathf.Min(1,1.42f*ridge);
            }
            grid.SetHeights(7,12,patch);
        }
        void Status(string text)
        {
            if(promptText==text)return;
            promptText=text;prompt.text=text;
        }
        void Soundings()
        {
            open=true;
            for(int i=0;i<3;i++){
                var p=new Vector3(Center(i),0,0);
                float h=shore.SampleHeight(p)+shore.GetPosition().y;
                bool dry=h>Sea-.018f;
                if(dry)open=false;
                raised[i].SetActive(dry);
                lanes[i].SetActive(!dry&&!sailing);
                buoys[i].localPosition=new Vector3(p.x,Mathf.Max(h,Sea)+.012f,0);
            }
            if(!moving&&!sailing&&!won){
                keys[4].ready.SetActive(open);
                if(open)Status("Channel clear. Press Sail");
            }
        }
        void NewLoad()
        {
            selected=crossings==0?3:crossings==1?5:2;
            hint=-1;progress=0;moving=sailing=false;lastStroke=0;
            direction=crossings==1?-1:1;
            for(int i=0;i<3;i++){
                levels[i]=((selected>>i)&1);
                crates[i].SetActive(i<=crossings);
                markers[i].SetActive(i<crossings);
            }
            count.text=crossings+" / 3";
            ship.localPosition=new Vector3(-direction*Radius,Sea,0);
            ship.localRotation=Quaternion.Euler(0,direction==1?0:180,0);
            foam.gameObject.SetActive(false);
            Sculpt(waterway,brush,levels);
            Soundings();
            Status(crossings==0?"Lower the red banks with 1":crossings==1?"Lower both outer banks":"Last load. Each key flips its neighbors");
            lastPreview=-2;
        }
        /// <summary>Stop the crossing and reset the grid, hints and cargo.</summary>
        public void Restart()
        {
            won=false;crossings=turns=0;sail.text="Sail";NewLoad();
        }
        int Suggest()
        {
            for(int bits=1;bits<=7;bits++){
                int mask=selected;
                for(int i=0;i<3;i++)if((bits&(1<<i))!=0)mask^=Change(i);
                if(mask==0)return (bits&1)!=0?0:(bits&2)!=0?1:2;
            }
            return -1;
        }
        /// <summary>Switches 0 to 2 flip the banks. 3 gives a hint, 4 sails, 5 resets.</summary>
        public void Press(int id)
        {
            if(id==5||id==4&&won){Restart();return;}
            if(sailing||won)return;
            if(id>=0&&id<3){
                selected^=Change(id);
                turns++;moving=true;hint=-1;
                keys[4].ready.SetActive(false);
                Status("Changing tide");
            }else if(id==3||id==4&&!IsOpen){
                if(open&&!moving){Status("Channel clear. Press Sail");return;}
                hint=Suggest();
                if(hint>=0)Status("Try "+(hint+1)+" next");
            }else if(id==4&&IsOpen){
                sailing=true;progress=0;hint=-1;
                Status("Cargo under way");
                keys[4].ready.SetActive(false);
                foam.gameObject.SetActive(true);
                for(int i=0;i<3;i++)lanes[i].SetActive(false);
            }
        }
        void Update()
        {
            float dt=Mathf.Min(Time.deltaTime,.1f);
            if(moving){
                moving=false;
                for(int i=0;i<3;i++){
                    int goal=(selected>>i)&1;
                    levels[i]=Mathf.MoveTowards(levels[i],goal,dt*3.5f);
                    if(levels[i]!=goal)moving=true;
                }
                lastStroke+=dt;
                if(!moving||lastStroke>=.04f){
                    lastStroke=0;
                    Sculpt(waterway,brush,levels);
                    Soundings();
                    if(!moving&&!open&&hint<0)Status("Flip banks until the path is clear");
                }
            }
            if(sailing){
                progress=Mathf.Min(1,progress+dt*.43f);
                if(progress>=1){
                    crossings++;sailing=false;
                    if(crossings==3){
                        won=true;count.text="3 / 3";markers[2].SetActive(true);
                        Status(turns==6?"Perfect run! All cargo delivered":"Harbor supplied in "+turns+" turns");
                        sail.text="Again";keys[4].ready.SetActive(true);
                        foam.gameObject.SetActive(false);
                    }else NewLoad();
                }
            }
            float t=Time.time;
            float x=Mathf.SmoothStep(-Radius,Radius,progress);
            ship.localPosition=new Vector3(direction*x,Sea+.004f*Mathf.Sin(t*3),0);
            ship.localRotation=Quaternion.Euler(2*Mathf.Cos(2.5f*t),direction==1?0:180,2*Mathf.Sin(3*t));
            lightHouse.localRotation=Quaternion.Euler(0,t*62,0);
            for(int i=0;i<smoke.Length;i++){
                float u=Mathf.Repeat(t*.67f+i*.33333f,1);
                smoke[i].localPosition=new Vector3(-.046f-u*.09f,.143f+.116f*u,0);
                smoke[i].localScale=Vector3.one*(.019f*Mathf.Sin(u*Mathf.PI));
            }
            int preview=0;
            if(!won&&!sailing)for(int i=0;i<3;i++)if(keys[i].isHovered||keys[i].isSelected||hint==i)preview|=Change(i);
            if(lastPreview!=preview){
                lastPreview=preview;
                for(int i=0;i<3;i++)keys[i].outline.SetActive((preview&(1<<i))!=0);
            }
        }
    }
}
