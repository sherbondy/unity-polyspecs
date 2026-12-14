using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;

namespace PolySpecs.Measurements
{
    public sealed class SummitProbe:MonoBehaviour
    {
        public MeshCollider rock;
        public Terrain hills;
        public MeshFilter filter;
        public int checks;
        public Vector2 wheel;
        public float scalar;
        public Vector3 position;
        public int meshCount,tagCount;
        public bool changed;
        void Check(bool ok){if(ok)checks++;}
        void Start()
        {
            var display=Display.main;
            var screens=Display.displays;
            Check(screens.Length==1&&screens[0]==display&&display.active);
            Check(display.renderingWidth==Screen.width&&display.renderingHeight==Screen.height);
            Check(display.systemWidth>0&&display.systemHeight>0);
            var ratio=new RefreshRate{numerator=60000,denominator=1001};
            var resolution=new Resolution{width=900,height=450,refreshRateRatio=ratio};
            Check(resolution.width==900&&resolution.height==450);
            Check(resolution.refreshRateRatio.CompareTo(ratio)==0&&ratio.Equals(resolution.refreshRateRatio));
            Check(Mathf.Abs((float)ratio.value-59.94006f)<.0001f);
            Check(Screen.currentResolution.refreshRateRatio.value>0);
            var x=Vector2.zero;x.Set(2,4);
            position.Set(1,2,3);
            Check(x.x==2&&x.y==4&&position==new Vector3(1,2,3));
            var grid=new Vector3[1];
            grid[0].Set(.5f,1,.25f);
            Check(grid[0].y==1);
        }
        void LateUpdate()
        {
            var sources=new List<NavMeshBuildSource>();
            NavMeshSourceTag.Collect(ref sources);
            tagCount=sources.Count;meshCount=0;
            foreach(var item in sources){
                if(item.shape==NavMeshBuildSourceShape.Mesh&&item.sourceObject==filter.sharedMesh)meshCount++;
                if(item.shape==NavMeshBuildSourceShape.Terrain&&item.sourceObject==hills.terrainData)meshCount++;
            }
            changed=rock.sharedMesh!=filter.sharedMesh;
            wheel=Input.mouseScrollDelta;
            scalar=Input.GetAxis("Mouse ScrollWheel");
        }
    }
}
