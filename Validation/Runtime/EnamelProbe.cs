using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class EnamelProbe : MonoBehaviour
    {
        public MeshRenderer patterned, masked, fired;
        public Material replacement;
        public Light key;
        public int frame, checks;
        Material live;
        MaterialPropertyBlock block;

        void Start()
        {
            live=new Material(patterned.sharedMaterial);
            patterned.sharedMaterial=live;
            if(live!=masked.sharedMaterial)checks++;
            if(live.shader.name=="PolySpecs/Studies/Stencil Ink")checks++;
            if(live.mainTexture!=null)checks++;
            live.color=new Color(.07f,.92f,.13f,1);
            live.mainTextureScale=new Vector2(2,1);
            live.SetVector("_Slide",new Vector4(.08f,0,0,0));
            if(live.GetColor("_BaseColor").g>.91f&&live.GetTextureScale("_InkMap").x==2)checks++;
            block=new MaterialPropertyBlock();
            block.SetColor("_BaseColor",new Color(.16f,.21f,.94f,1));
            masked.SetPropertyBlock(block);
            block.Clear();
            masked.GetPropertyBlock(block);
            if(block.GetColor("_BaseColor").b>.9f)checks++;
            if(Mathf.Abs(fired.sharedMaterial.GetFloat("_Smoothness")-.36f)<.01f)checks++;
            if(replacement.shader==live.shader)checks++;
        }
        void Update()
        {
            frame++;
            if(frame==55){
                patterned.sharedMaterial=replacement;
                masked.SetPropertyBlock(null);
                key.transform.rotation=Quaternion.Euler(0,30,0);
                if(patterned.sharedMaterial.GetColor("_BaseColor").r>.9f)checks++;
                if(!masked.HasPropertyBlock())checks++;
                fired.sharedMaterial.SetFloat("_Smoothness",.91f);
                if(Mathf.Abs(fired.sharedMaterial.GetFloat("_Smoothness")-.91f)<.001f)checks++;
            }
            if(frame==105){
                var shader=Shader.Find("PolySpecs/Studies/Stencil Ink");
                if(shader==replacement.shader)checks++;
                var source=new Material(shader);
                source.color=new Color(.84f,.75f,.07f,1);
                source.mainTexture=live.mainTexture;
                source.SetVector("_Slide",new Vector4(-.06f,0,0,0));
                masked.sharedMaterial=source;
                if(source.GetColor("_BaseColor").g>.7f)checks++;
                patterned.sharedMaterial=live;
            }
        }
    }
}
