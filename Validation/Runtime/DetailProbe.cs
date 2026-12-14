using System;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace PolySpecs.Measurements
{
    public class DetailProbe:MonoBehaviour
    {
        public Camera screen;
        public LODGroup group;
        public Renderer high,medium,low;
        [NonSerialized] public int phase,checks;
        int frames;

        void Check(bool ok)
        {
            if(!ok)throw new InvalidOperationException("Detail level check "+checks);
            checks++;
        }
        public void Begin()
        {
            Check(group.enabled&&group.lodCount==3&&group.fadeMode==LODFadeMode.None);
            var first=group.GetLODs();
            Check(first[1].renderers[0]==medium);
            first[1].renderers[0]=low;
            Check(group.GetLODs()[1].renderers[0]==medium);
            var row=new LOD(.24f,new Renderer[]{medium});
            row.fadeTransitionWidth=.125f;
            first[1]=row;
            group.SetLODs(first);
            Check(group.GetLODs()[1].fadeTransitionWidth==.125f);
            Check(Mathf.Abs(group.size-1)<.0001f&&group.localReferencePoint.sqrMagnitude<.0001f);
            Check(group.GetComponent<LODGroup>()==group);
            var node=new GameObject("Dynamic");
            node.transform.position=Vector3.up*10;
            var generated=node.AddComponent<LODGroup>();
            Check(generated.lodCount==3&&generated.size==1);
            generated.SetLODs(new LOD[0]);
            Check(generated.lodCount==0);
            if(!Application.isPlaying)DestroyImmediate(node);
            else Destroy(node);
            BeginView();
        }
        public void BeginView()
        {
            group.ForceLOD(-1);
            group.size=1;
            screen.orthographic=true;
            screen.orthographicSize=.65f*QualitySettings.lodBias;
            screen.transform.position=Vector3.back*4;
            phase=1;
        }
        public void Next()
        {
            float bias=QualitySettings.lodBias;
            switch(++phase){
                case 2:screen.orthographicSize=1.25f*bias;break;
                case 3:screen.orthographicSize=3.25f*bias;break;
                case 4:screen.orthographicSize=6f*bias;break;
                case 5:group.ForceLOD(0);break;
                case 6:group.ForceLOD(1);break;
                case 7:group.ForceLOD(-1);group.size=2;break;
                case 8:group.RecalculateBounds();screen.orthographic=false;
                    screen.transform.position=Vector3.back*2*bias;break;
                case 9:screen.transform.position=Vector3.back*5*bias;break;
                case 10:screen.transform.position=Vector3.back*10*bias;break;
                case 11:group.localReferencePoint=Vector3.back*9*bias;break;
                case 12:group.RecalculateBounds();BeginView();phase=12;break;
            }
        }
        void Start()
        {
            Begin();
            var duplicate=Instantiate(group,Vector3.right*12,Quaternion.identity);
            var first=duplicate.GetLODs()[0].renderers[0];
            Check(first!=high&&first.transform.parent==duplicate.transform);
            Destroy(duplicate.gameObject);
        }
        void Update()
        {
            if(++frames%10!=0)return;
            if(phase<12){Next();return;}
            if(phase==12){
                QualitySettings.maximumLODLevel=1;
                UniversalRenderPipeline.asset.renderScale=.625f;
                phase++;
            }else if(phase==13){
                QualitySettings.maximumLODLevel=0;
                QualitySettings.lodBias*=.2f;
                phase++;
            }else if(phase==14){
                QualitySettings.lodBias*=5;
                UniversalRenderPipeline.asset.renderScale=1;
                phase++;
            }
        }
    }
}
