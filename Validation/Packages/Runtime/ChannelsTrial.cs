using System;
using Cysharp.Threading.Tasks;
using Cysharp.Threading.Tasks.Linq;

// Each input contributes a distinct positional weight so a missing,
// repeated or transposed delegate argument changes the output.
public sealed class ChannelsTrial : PackageTrial
{
    static IUniTaskAsyncEnumerable<int> Score(AsyncReactiveProperty<int>[] p)
    {
        switch(p.Length){
            case 2:return p[0].CombineLatest(p[1],
                (a,b)=>a+b*2);
            case 3:return p[0].CombineLatest(p[1],p[2],
                (a,b,c)=>a+b*2+c*3);
            case 4:return p[0].CombineLatest(p[1],p[2],p[3],
                (a,b,c,d)=>a+b*2+c*3+d*4);
            case 5:return p[0].CombineLatest(p[1],p[2],p[3],p[4],
                (a,b,c,d,e)=>a+b*2+c*3+d*4+e*5);
            case 6:return p[0].CombineLatest(p[1],p[2],p[3],p[4],p[5],
                (a,b,c,d,e,f)=>a+b*2+c*3+d*4+e*5+f*6);
            case 7:return p[0].CombineLatest(p[1],p[2],p[3],p[4],p[5],p[6],
                (a,b,c,d,e,f,g)=>a+b*2+c*3+d*4+e*5+f*6+g*7);
            case 8:return p[0].CombineLatest(p[1],p[2],p[3],p[4],p[5],p[6],p[7],
                (a,b,c,d,e,f,g,h)=>a+b*2+c*3+d*4+e*5+f*6+g*7+h*8);
            case 9:return p[0].CombineLatest(p[1],p[2],p[3],p[4],p[5],p[6],p[7],p[8],
                (a,b,c,d,e,f,g,h,i)=>a+b*2+c*3+d*4+e*5+f*6+g*7+h*8+i*9);
            case 10:return p[0].CombineLatest(p[1],p[2],p[3],p[4],p[5],p[6],p[7],p[8],p[9],
                (a,b,c,d,e,f,g,h,i,j)=>a+b*2+c*3+d*4+e*5+f*6+g*7+h*8+i*9+j*10);
            case 11:return p[0].CombineLatest(p[1],p[2],p[3],p[4],p[5],p[6],p[7],p[8],p[9],p[10],
                (a,b,c,d,e,f,g,h,i,j,k)=>a+b*2+c*3+d*4+e*5+f*6+g*7+h*8+i*9+j*10+k*11);
            case 12:return p[0].CombineLatest(p[1],p[2],p[3],p[4],p[5],p[6],p[7],p[8],p[9],p[10],p[11],
                (a,b,c,d,e,f,g,h,i,j,k,l)=>a+b*2+c*3+d*4+e*5+f*6+g*7+h*8+i*9+j*10+k*11+l*12);
            case 13:return p[0].CombineLatest(p[1],p[2],p[3],p[4],p[5],p[6],p[7],p[8],p[9],p[10],p[11],p[12],
                (a,b,c,d,e,f,g,h,i,j,k,l,m)=>a+b*2+c*3+d*4+e*5+f*6+g*7+h*8+i*9+j*10+k*11+l*12+m*13);
            case 14:return p[0].CombineLatest(p[1],p[2],p[3],p[4],p[5],p[6],p[7],p[8],p[9],p[10],p[11],p[12],p[13],
                (a,b,c,d,e,f,g,h,i,j,k,l,m,n)=>a+b*2+c*3+d*4+e*5+f*6+g*7+h*8+i*9+j*10+k*11+l*12+m*13+n*14);
            case 15:return p[0].CombineLatest(p[1],p[2],p[3],p[4],p[5],p[6],p[7],p[8],p[9],p[10],p[11],p[12],p[13],p[14],
                (a,b,c,d,e,f,g,h,i,j,k,l,m,n,o)=>a+b*2+c*3+d*4+e*5+f*6+g*7+h*8+i*9+j*10+k*11+l*12+m*13+n*14+o*15);
            default:throw new ArgumentOutOfRangeException();
        }
    }
    async UniTask Sample(int n){
        var sources=new AsyncReactiveProperty<int>[n];
        int total=0;
        for(int i=0;i<n;i++){
            sources[i]=new AsyncReactiveProperty<int>(i+1);
            total+=(i+1)*(i+1);
        }
        var stream=Score(sources);
        var first=stream.GetAsyncEnumerator();
        var second=stream.GetAsyncEnumerator();
        try{
            Check(await first.MoveNextAsync(),"initial first");
            Check(await second.MoveNextAsync(),"initial second");
            Check(first.Current==total&&second.Current==total,"weight");
            Record(n);Record(total);
            for(int j=0;j<3;j++){
                var read=first.MoveNextAsync();
                var other=second.MoveNextAsync();
                Check(read.Status==UniTaskStatus.Pending&&other.Status==UniTaskStatus.Pending,"pending");
                await UniTask.NextFrame();
                int k=j==0?n-1:j==1?0:n/2;
                int delta=(j+1)*7;
                sources[k].Value+=delta;
                total+=delta*(k+1);
                Check(await read&&await other,"delivery");
                Check(first.Current==total&&second.Current==total,"updated weight");
                Record(first.Current);Record(second.Current);
            }
        }finally{
            await first.DisposeAsync();await second.DisposeAsync();
            foreach(var source in sources)source.Dispose();
        }
    }
    async void Start(){
        try{
            for(int i=2;i<=15;i++)await Sample(i);
            Finish();
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
    }
}
