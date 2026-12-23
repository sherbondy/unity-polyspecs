using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Linq.Expressions;
using System.Runtime.CompilerServices;

namespace PolySpecs.Editor
{
    // Custom binders see real parameter and label objects. Keep per-site
    // rules with their restrictions. A fall-through or update guard asks
    // the binder for the next rule using the current values.
    internal sealed class LensSite<T> where T:class
    {
        readonly List<Expression> rules=new List<Expression>();
        readonly CallSiteBinder binder;
        readonly ReadOnlyCollection<ParameterExpression> variables;
        readonly LabelTarget target;
        readonly CallSite<T> site;

        static CallSite<T> Allocate(LensSite<T> state,CallSiteBinder binder)=>throw new PlatformNotSupportedException();

        LensSite(CallSiteBinder binder)
        {
            if(binder==null)throw new ArgumentNullException(nameof(binder));
            if(!typeof(Delegate).IsAssignableFrom(typeof(T)))throw new ArgumentException("T must be a delegate.");
            var invoke=typeof(T).GetMethod("Invoke");
            var args=invoke.GetParameters();
            if(args.Length==0||args[0].ParameterType!=typeof(CallSite))
                throw new ArgumentException("A call site delegate must accept CallSite as its first argument.");
            var parameters=new ParameterExpression[args.Length-1];
            for(int i=1;i<args.Length;i++)
                parameters[i-1]=Expression.Parameter(args[i].ParameterType,"$arg"+(i-1));
            variables=new ReadOnlyCollection<ParameterExpression>(parameters);
            target=Expression.Label(invoke.ReturnType,"CallSite.ReturnLabel");
            this.binder=binder;
            site=Allocate(this,binder);
        }

        public static CallSite<T> Create(CallSiteBinder binder)=>new LensSite<T>(binder).site;

        public object Invoke(object[] input)
        {
            var values=new object[variables.Count];
            Array.Copy(input,1,values,0,values.Length);
            try{
                for(int i=0;i<rules.Count;i++){
                    var rule=rules[i];
                    if(LensLambda.Rule(rule,variables,values,target,out var previous)){
                        if(i>0){rules.RemoveAt(i);rules.Insert(0,rule);}
                        return previous;
                    }
                }
                for(int tries=0;tries<32;tries++){
                    var provided=binder.BindDelegate(site,values);
                    if(provided!=null){
                        site.Target=provided;
                        return InvokeBound(provided,input);
                    }
                    var expression=binder.Bind(values,variables,target);
                    if(expression==null)throw new InvalidOperationException("Call site binder returned null.");
                    if(LensLambda.Rule(expression,variables,values,target,out var current)){
                        if(rules.Count==10)rules.RemoveAt(9);
                        rules.Insert(0,expression);
                        return current;
                    }
                }
                throw new InvalidOperationException("Call site binder produced 32 nonmatching rules.");
            }
            finally{
                for(int i=0;i<values.Length;i++)if(variables[i].IsByRef)input[i+1]=values[i];
            }
        }

        static object InvokeBound(T fn,object[] input)=>throw new PlatformNotSupportedException();
    }
}
