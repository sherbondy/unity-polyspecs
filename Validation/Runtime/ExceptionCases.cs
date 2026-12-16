using System;
using System.Threading;
using System.Threading.Tasks;

// A filter must observe the throwing frame before its finally runs, even
// through another method. The trace records both search and unwind order.
public sealed class ExceptionCases
{
    public bool complete;
    public string failure;
    public int count,checks;
    public float[] samples=new float[256];
    int live;
    Exception original;

    void Mark(int code){samples[count++]=code;checks++;}
    bool Take(int code,bool accept,Exception e)
    {
        Mark(code);
        Mark(live);
        Mark(ReferenceEquals(e,original)?1:0);
        return accept;
    }
    void Leaf(bool replace=false)
    {
        try{
            live=1;
            throw original;
        }finally{
            Mark(11);live=2;
            if(replace)throw new FormatException("replacement");
        }
    }
    void Middle(bool replace=false)
    {
        try{Leaf(replace);}
        catch(ArgumentException e) when(Take(12,false,e)){Mark(-1);}
        finally{Mark(13);live=3;}
    }
    void Order(bool accept,bool replace)
    {
        live=0;
        original=new ArgumentOutOfRangeException("input");
        try{Middle(replace);}
        catch(NullReferenceException e) when(Take(-2,true,e)){Mark(-3);}
        catch(ArgumentOutOfRangeException e) when(Take(14,accept,e)){Mark(15);Mark(live);Mark(ReferenceEquals(original,e)?1:0);}
        catch(FormatException e) when(Take(16,true,e)){Mark(17);Mark(live);}
        catch(ArgumentException e){Mark(18);Mark(live);Mark(ReferenceEquals(e,original)?1:0);}
        finally{Mark(19);}
    }
    bool Faulting()
    {
        try{throw new InvalidOperationException("predicate");}
        catch(InvalidOperationException) when(Inner()){Mark(21);throw;}
        finally{Mark(22);}
    }
    bool Inner(){Mark(20);return true;}
    void Predicates()
    {
        int visits=40;
        live=0;
        original=new ArgumentException("outer");
        try{
            try{Leaf();}
            catch(Exception) when(++visits==41&&Faulting()){Mark(-4);}
            catch when(++visits==42&&Take(23,true,original)){Mark(24);Mark(visits);throw;}
            finally{Mark(25);live=4;}
        }
        catch(Exception ex) when(Take(26,true,ex)){
            Mark(27);
            Mark(live);
            Mark(ReferenceEquals(ex,original)?1:0);
        }
    }
    void Local()
    {
        int changed=0;
        original=new ArgumentException();
        try{
            try{live=0;throw original;}
            finally{Mark(103);live=1;}
        }
        catch(ArgumentException e) when(Take(101,++changed==5,e)){Mark(-7);}
        catch(Exception e) when(Take(102,++changed==2,e)){Mark(104);Mark(live);Mark(changed);}
    }
    void InnerMatch()
    {
        live=0;
        original=new ArgumentNullException();
        try{
            try{
                try{Leaf();}
                catch(ArgumentException){Mark(31);}
            }finally{Mark(32);}
        }
        catch(Exception e) when(Take(-5,true,e)){Mark(-6);}
        Mark(33);
    }
    void Recovery()
    {
        original=new ArgumentException("outer");
        live=0;
        try{
            try{throw original;}
            finally{
                Mark(41);
                try{throw new FormatException();}
                catch(Exception e) when(Take(42,true,e)){Mark(43);}
                finally{Mark(44);}
                live=5;
            }
        }
        catch(Exception e) when(Take(45,true,e)){
            Mark(46);Mark(live);Mark(ReferenceEquals(original,e)?1:0);
        }
    }
    int Depth(int n)
    {
        try{
            if(n==0)throw original;
            return Depth(n-1)+1;
        }
        catch(Exception e) when(Take(50+n,n==3,e)){Mark(60+n);return n;}
        finally{Mark(70+n);live++;}
    }
    void Repeat()
    {
        original=new ArgumentException();
        live=0;
        for(int i=0;i<4;i++){
            try{throw original;}
            catch(Exception e) when(Take(80+i,(i&1)==0,e)){Mark(84);continue;}
            catch{Mark(85);}
            finally{live++;Mark(86);}
            Mark(87);
        }
    }
    async Task Async(CancellationToken token)
    {
        try{
            await Task.Yield();
            token.ThrowIfCancellationRequested();
        }
        catch(OperationCanceledException) when(token.IsCancellationRequested){
            Mark(91);
            await Task.Yield();
            Mark(92);
        }
        finally{Mark(93);}
    }
    public async Task Run()
    {
        try{
            Order(true,false);
            Order(false,false);
            Order(true,true);
            Local();
            Predicates();
            InnerMatch();
            Recovery();
            original=new ArgumentException();live=0;
            Mark(Depth(5));
            Repeat();
            using(var source=new CancellationTokenSource()){
                source.Cancel();
                await Async(source.Token);
                await Async(default);
            }
            Mark(94);
            complete=true;
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;}
    }
}
