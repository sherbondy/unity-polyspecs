using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class TilingProbe : MonoBehaviour
    {
        public SpriteRenderer strip;
        public BoxCollider2D box;
        public Sprite border;
        public int checks;
        public bool trace;

        void Start()
        {
            if(box.autoTiling&&box.shapeCount>1&&box.bounds.size.x>2.2f)checks++;
            strip.size=new Vector2(3.5f,1.5f);
            if(box.bounds.size.x>3.0f&&box.size==new Vector2(.8f,.7f))checks++;
            var n=box.shapeCount;
            strip.drawMode=SpriteDrawMode.Sliced;
            if(box.shapeCount<n&&box.bounds.size.x>2)checks++;
            box.autoTiling=false;
            if(box.shapeCount==1&&Mathf.Abs(box.bounds.size.x-.8f)<.001f)checks++;
            if(trace)LensBridge.Send("tiling.result",checks.ToString());
        }
    }
}
