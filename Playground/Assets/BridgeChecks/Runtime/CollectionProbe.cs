using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class CollectionProbe : MonoBehaviour
    {
        private readonly Dictionary<Vector3Int,int> cells=new Dictionary<Vector3Int,int>();
        private readonly Queue<Vector3Int> pending=new Queue<Vector3Int>();
        private readonly HashSet<Vector3Int> visited=new HashSet<Vector3Int>();
        private readonly Stack<int> path=new Stack<int>();
        public int result,missing,found,removed,unique,score,query,queue,sum;
        public bool duplicate,contains,sameKey,empty;
        public int[] sorted;

        void Start()
        {
            var key=new Vector3Int(-2,1,0);
            cells.Add(key,3);
            key.x++;
            cells[key]=7;
            cells[key+Vector3Int.right]=5;
            sameKey=cells.TryGetValue(new Vector3Int(-2,1,0),out found);
            missing=42;
            empty=!cells.TryGetValue(Vector3Int.down,out missing);
            foreach(var entry in cells){result+=entry.Key.x*entry.Value;pending.Enqueue(entry.Key);}
            pending.Enqueue(new Vector3Int(-2,1,0));
            while(pending.Count>0){
                var position=pending.Dequeue();
                if(!visited.Add(position)){duplicate=true;continue;}
                path.Push(cells[position]);
            }
            unique=visited.Count;
            while(path.Count>0)queue=queue*10+path.Pop();
            foreach(var value in cells.Values)sum+=value;
            var route=new List<Vector3Int>(cells.Keys);
            contains=route.Contains(new Vector3Int(-2,1,0));
            route.Insert(0,new Vector3Int(-2,1,0));
            removed=route.RemoveAll(p=>p.x<-1);
            var numbers=new List<int>{4,7,1,6,2};
            var even=numbers.Where(i=>i%2==0);
            numbers.Add(8);
            query=even.Select(i=>3*i).Sum();
            numbers.Sort((a,b)=>b.CompareTo(a));
            sorted=numbers.ToArray();
            score=numbers.FindIndex(i=>i<=4)+numbers.FindLast(i=>i>4)+numbers.Find(i=>i>9);
        }
    }
}
