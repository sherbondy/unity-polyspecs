using UnityEngine;
namespace PolySpecs.Checks
{
    public sealed class PixelProbe : MonoBehaviour
    {
        public Material surface;
        public Texture2D image,lookup;
        public float address,between,amount,corner;
        public int pixels,width;
        public bool readable;

        void Start()
        {
            Measure();
            if(pixels==256 && width==16 && address==-4.5f && between==9f && amount==12f && readable)
                Debug.Log("Pixel upload PASS");
        }
        public void Measure()
        {
            lookup=new Texture2D(2,1,TextureFormat.RGBAFloat,false);
            lookup.wrapMode=TextureWrapMode.Clamp;
            lookup.SetPixels(new[]{new Color(-4.5f,0,0,1),new Color(9f,1f,0,1)},0);
            lookup.Apply(false);
            address=lookup.GetPixel(0,0).r;
            between=lookup.GetPixelBilinear(.5f,.5f).r;
            image=new Texture2D(16,16,TextureFormat.RGBA32,false);
            image.filterMode=FilterMode.Point;
            var gold=new Color(.99f,.83f,.19f,1);
            var green=new Color(.08f,.85f,.62f,1);
            for(int y=0;y<16;y++)for(int x=0;x<16;x++){
                float dx=Mathf.Abs(7.5f-x),dy=Mathf.Abs(7.5f-y);
                bool sparkle=dx+dy<5f||Mathf.Min(dx,dy)<1&&Mathf.Max(dx,dy)<7;
                image.SetPixel(x,y,sparkle?gold:y>=8?green:new Color(.05f,.07f,.12f,1));
            }
            image.Apply(false);
            readable=image.isReadable;
            corner=image.GetPixel(1,1).r;
            width=image.width;
            pixels=image.GetPixels32().Length;
            surface.mainTexture=image;
            surface.SetVector("_GameData",new Vector4(1,3,5,12));
            amount=surface.GetVector("_GameData").w;
        }
    }
}
