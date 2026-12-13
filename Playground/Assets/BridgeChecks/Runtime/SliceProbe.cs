using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class SliceProbe : MonoBehaviour
    {
        public SpriteRenderer strip;
        public Sprite alternate;
        public int phase;
        public float border;
        public Vector2 readback;
        public void Change()
        {
            phase++;
            switch(phase){
                case 1:
                    strip.drawMode=SpriteDrawMode.Sliced;
                    strip.size=new Vector2(2.38f,.35f);
                    break;
                case 2:
                    strip.drawMode=SpriteDrawMode.Tiled;
                    strip.tileMode=SpriteTileMode.Continuous;
                    strip.size=new Vector2(1.8f,.88f);
                    break;
                case 3:
                    strip.tileMode=SpriteTileMode.Adaptive;
                    strip.adaptiveModeThreshold=.5f;
                    strip.size=new Vector2(1.22f,.88f);
                    break;
                case 4:
                    strip.size=Vector2.zero;
                    break;
                case 5:
                    strip.sprite=alternate;
                    strip.size=new Vector2(2.37f,.64f);
                    break;
                case 6:
                    strip.drawMode=SpriteDrawMode.Simple;
                    break;
            }
            border=strip.sprite.border.x;
            readback=strip.size;
        }
    }
}
