using UnityEngine;
using UnityEngine.XR.Content.Interaction;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Measurements
{
    public class SocketReadout:MonoBehaviour
    {
        public XRLockGridSocketInteractor grid;
        public XRLockSocketInteractor single;
        public XRGrabInteractable[] tiles;
        public Key match;
        [System.NonSerialized] public int command,applied;
        [System.NonSerialized] public float[] values;
        void Update()
        {
            if(command==applied)return;
            switch(command){
                case 1:tiles[3].transform.position=new Vector3(-.1f,.07f,1);break;
                case 2:tiles[0].gameObject.SetActive(false);break;
                case 3:tiles[2].GetComponent<Keychain>().AddKey(match);break;
                case 4:tiles[5].gameObject.SetActive(false);break;
                case 5:tiles[4].GetComponent<Keychain>().AddKey(match);break;
                case 6:grid.socketActive=false;break;
                case 7:grid.socketActive=true;break;
                case 8:grid.enabled=false;break;
                case 9:grid.enabled=true;break;
            }
            applied=command;
        }
        void LateUpdate()
        {
            if(values==null)values=new float[26];
            int k=0;
            values[k++]=grid.interactablesSelected.Count;
            values[k++]=single.interactablesSelected.Count;
            foreach(var tile in tiles){
                values[k++]=tile.isSelected?1:0;
                var p=tile.transform.position;
                values[k++]=p.x;values[k++]=p.y;values[k++]=p.z;
            }
        }
    }
}
