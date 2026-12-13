using System;
using System.IO;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    // Render the same paused effect over black, white and a known UV grid.
    // Per channel, color = foreground + transmittance * background(sampleUV).
    // Subtracting the first two measurements isolates transmittance. The
    // third then gives an estimate of the displaced screen UV, even when
    // additive particles share the output with the refracting ones.
    internal sealed class VfxRefraction : IDisposable
    {
        internal static readonly Color32 Neutral=new Color32(128,128,0,255);
        readonly SpriteRenderer backdrop;
        readonly Material material;
        readonly Texture2D grid;
        readonly Sprite sprite;
        readonly Color[] baseline;
        internal bool Found {get;private set;}

        // A Time node can change between two Camera.Render calls even while
        // the particle simulation is paused. Only probe outputs that reference
        // the URP sorting-layer texture. Unity 6 can omit Shader Graph references
        // embedded in a VFX output from GetDependencies, so also follow those
        // asset GUIDs through the AssetDatabase. Never modify the source graph.
        internal static bool SamplesBackground(string path)
        {
            if(string.IsNullOrEmpty(path))return false;
            var seen=new HashSet<string>(StringComparer.Ordinal);
            var paths=new Queue<string>(AssetDatabase.GetDependencies(path,true));
            while(paths.Count>0){
                var file=paths.Dequeue();
                if(string.IsNullOrEmpty(file)||!seen.Add(file))continue;
                string type=Path.GetExtension(file).ToLowerInvariant();
                bool graph=type==".vfx"||type==".vfxoperator"||type==".vfxblock";
                if(!graph&&type!=".shadergraph"&&type!=".shadersubgraph"&&type!=".hlsl"&&type!=".shader")continue;
                var src=FileUtil.GetPhysicalPath(file);
                if(!File.Exists(src))continue;
                foreach(string line in File.ReadLines(src)){
                    if(line.Contains("_CameraSortingLayerTexture"))return true;
                    if(!graph||line.IndexOf("shaderGraph",StringComparison.OrdinalIgnoreCase)<0)continue;
                    int i=line.IndexOf("guid: ",StringComparison.Ordinal);
                    if(i<0||i+38>line.Length)continue;
                    var guid=line.Substring(i+6,32);
                    if(!Guid.TryParseExact(guid,"N",out _))continue;
                    var linked=AssetDatabase.GUIDToAssetPath(guid);
                    if(string.IsNullOrEmpty(linked)||seen.Contains(linked)||!linked.EndsWith(".shadergraph",StringComparison.OrdinalIgnoreCase))continue;
                    paths.Enqueue(linked);
                    foreach(var dep in AssetDatabase.GetDependencies(linked,true))paths.Enqueue(dep);
                }
            }
            return false;
        }
        public VfxRefraction(Camera camera,int size,Func<Color,Color[]> read)
        {
            try{
                var plane=new GameObject("PolySpecs calibration");
                SceneManager.MoveGameObjectToScene(plane,camera.scene);
                backdrop=plane.AddComponent<SpriteRenderer>();
                grid=new Texture2D(size,size,TextureFormat.RGBAHalf,false,true){wrapMode=TextureWrapMode.Clamp};
                var colors=new Color[size*size];
                for(int y=0;y<size;y++)for(int x=0;x<size;x++)
                    colors[y*size+x]=new Color((x+.5f)/size,(y+.5f)/size,(x/7+y/7)%2,1);
                grid.SetPixels(colors);grid.Apply(false);
                sprite=Sprite.Create(grid,new Rect(0,0,size,size),Vector2.one*.5f,size,0,SpriteMeshType.FullRect);
                material=new Material(Shader.Find("Sprites/Default"));
                backdrop.sharedMaterial=material;
                backdrop.sprite=sprite;
                backdrop.sortingLayerID=SortingLayer.layers[0].id;
                backdrop.sortingOrder=-30000;
                plane.transform.position=Vector3.forward*10;
                baseline=Read(camera,read);
            }catch{Dispose();throw;}
        }

        public void Dispose()
        {
            if(backdrop)Object.DestroyImmediate(backdrop.gameObject);
            if(material)Object.DestroyImmediate(material);
            if(sprite)Object.DestroyImmediate(sprite);
            if(grid)Object.DestroyImmediate(grid);
        }

        internal void Reset()=>Found=false;

        internal Color[] Read(Camera camera,Func<Color,Color[]> read)
        {
            backdrop.transform.localScale=Vector3.one*(camera.orthographicSize*2);
            backdrop.enabled=true;
            try{return read(Color.clear);}
            finally{backdrop.enabled=false;}
        }

        static float Shift(float black,float white,float probe,float reference)
        {
            float t=white-black;
            // Avoid amplifying noise in mostly opaque fragments.
            if(t<.25f||t>1.02f)return 0;
            return (probe-black)/t-reference;
        }
        internal static Color32 Encode(Color d,Color l,Color p,Color reference,out bool crosses)
        {
            float dx=Shift(d.r,l.r,p.r,reference.r),dy=Shift(d.g,l.g,p.g,reference.g);
            // Clipping or a nonlinear blend can be mistaken for motion on
            // a ramp. Require confirmation from the independent checkerboard.
            crosses=Mathf.Abs(Shift(d.b,l.b,p.b,reference.b))>.015f;
            if(!float.IsFinite(dx)||!float.IsFinite(dy)||Mathf.Max(Mathf.Abs(dx),Mathf.Abs(dy))<.0015f)
                return Neutral;
            byte Channel(float v)=>(byte)Mathf.RoundToInt(Mathf.Clamp(128+1020*v,1,255));
            return new Color32(Channel(dx),Channel(dy),255,255);
        }

        internal Color32[] Measure(Color[] dark,Color[] light,Color[] pattern)
        {
            var result=new Color32[dark.Length];
            int moved=0,edges=0;
            for(int i=0;i<dark.Length;i++){
                result[i]=Encode(dark[i],light[i],pattern[i],baseline[i],out bool crossed);
                if(result[i].b==0)continue;
                moved++;
                if(crossed)edges++;
            }
            // Reject a sub-pixel change or a lone hot pixel. Empty and
            // ordinary foreground frames do not need another texture.
            if(moved<3||edges<2)return null;
            Found=true;
            return result;
        }
    }
}
