using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class ArithmeticProbe : MonoBehaviour
    {
        public int seed=7, quotient,remainder,total,flag,stage,looks,entries;
        public float ratio,phase;
        public string display;
        public Transform template,clone;
        public Vector3 right;
        public bool pulse;
        static readonly int[] Weights={3,5,7,11,13,17,19,23};

        void Awake(){stage=1;}
        void OnEnable(){stage+=10;}
        void Start()
        {
            Evaluate();
            StartCoroutine(Flash());
        }
        public void Evaluate()
        {
            quotient=-seed/2;
            remainder=-seed%3;
            ratio=seed/2f;
            total=0;
            var scratch=new List<int>();
            var map=new Dictionary<string,int>();
            for(int i=0;i<Weights.Length;i++){
                scratch.Add(Weights[i]);
                total+=scratch[i]*(i%2==0?1:2);
            }
            map.Add("count",scratch.Count);
            if(map.TryGetValue("count",out int result))entries=result;
            flag=seed%2!=0&&total>0?3:4;
            int chosen=seed%4;
            switch(chosen){case 0:flag+=2;break;case 1:flag+=3;break;case 2:flag+=4;break;default:flag+=5;break;}
            display=string.Format("{0:D3} / {1:F1}",total,ratio);
            transform.Rotate(Vector3.forward,90);
            right=transform.right;
            if(template){
                clone=Instantiate(template,new Vector3(2,3,4),Quaternion.identity);
                clone.name="Replica";
                clone.gameObject.SetActive(true);
                if(clone.Find("Tip")!=null)looks=clone.childCount;
            }
            phase=Mathf.LerpAngle(350,10,.5f);
        }
        IEnumerator Flash()
        {
            pulse=true;
            yield return new WaitForSeconds(.04f);
            pulse=false;stage+=100;
        }
    }
}
