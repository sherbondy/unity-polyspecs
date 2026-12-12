using UnityEngine;
using PolySpecs;

namespace PolySpecs.Checks
{
    public sealed class VisualProbe : MonoBehaviour
    {
        public SpriteRenderer animated;
        public Sprite[] frames;
        public Texture2D original;
        public Renderer sharedA,sharedB,tiled,pbr;
        public bool ready;
        int frame;
        static readonly int BaseColor=Shader.PropertyToID("_BaseColor");
        void Start()
        {
            // Material instances must not change a shared neighbor.
            sharedA.sharedMaterial.color=Color.white;
            var instance=sharedA.material;
            instance.SetColor(BaseColor,Color.cyan);
            bool isolated=sharedB.sharedMaterial.color==Color.white&&instance.GetColor(BaseColor)==Color.cyan;
            var block=new MaterialPropertyBlock();
            block.SetColor(BaseColor,Color.yellow);
            sharedB.SetPropertyBlock(block);
            block.Clear();
            sharedB.GetPropertyBlock(block);
            bool preserved=sharedB.HasPropertyBlock()&&block.GetColor(BaseColor)==Color.yellow;
            sharedB.SetPropertyBlock(null);
            bool clean=!sharedB.HasPropertyBlock()&&sharedB.sharedMaterial.color==Color.white;
            instance.color=Color.white;
            var lit=pbr.material;
            lit.SetFloat("_Metallic",.12f);
            lit.SetFloat("_Smoothness",.75f);
            var m=tiled.material;
            m.mainTexture=original;
            m.mainTextureScale=new Vector2(2,2);
            animated.sprite=frames[1];
            var s=animated.sprite;
            bool image=s==frames[1]&&s.texture==original&&s.pixelsPerUnit==64&&s.rect.width==32&&
                s.pivot==Vector2.one*16&&Mathf.Abs(s.bounds.size.x-.5f)<.00001f&&s.texture.width==64;
            ready=isolated&&preserved&&clean&&image&&m.mainTexture==original&&lit.GetFloat("_Smoothness")==.75f;
        }
        void Update()
        {
            ++frame;
            animated.sprite=frames[(frame/20)%frames.Length];
            animated.flipX=(frame/60)%2==1;
            tiled.material.mainTextureOffset=new Vector2(Time.time*.125f,0);
            if(frame==52)LensBridge.Send("check.visual",ready?"PASS":"FAIL");
        }
    }
}
