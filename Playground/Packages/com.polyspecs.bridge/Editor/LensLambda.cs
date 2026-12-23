using System;
using System.Collections.Generic;
using System.Linq.Expressions;
using System.Reflection;

namespace PolySpecs.Editor
{
    // The compiler links this small evaluator into the player when a game
    // calls Compile. Its input is Mono's validated expression objects. Every
    // reflected access uses the same retained member table as ordinary C#.
    internal sealed partial class LensLambda
    {
        readonly Dictionary<ParameterExpression,object> locals=new Dictionary<ParameterExpression,object>();
        readonly LensLambda parent;
        readonly LambdaExpression lambda;

        LensLambda(LensLambda parent,LambdaExpression lambda)
        {
            this.parent=parent;
            this.lambda=lambda;
        }

        // Replaced during export by a delegate over Invoke. No emitted IL,
        // source parsing, operating-system code loader or native call address.
        static Delegate Bind(LensLambda closure,Type type)=>throw new PlatformNotSupportedException();

        public static Delegate Compile(LambdaExpression lambda)
        {
            return Bind(new LensLambda(null,lambda),lambda.Type);
        }

        public static string FieldName(LambdaExpression lambda)
        {
            Expression body=lambda.Body;
            if(body.NodeType==ExpressionType.Convert)body=((UnaryExpression)body).Operand;
            if(body is MemberExpression field&&field.Member is FieldInfo)return field.Member.Name;
            throw new ArgumentException("Expected a field access or a conversion of a field");
        }

        sealed class Jump:Exception
        {
            public LabelTarget label;
            public object value;
        }

        public static bool Rule(Expression body,IList<ParameterExpression> variables,object[] values,LabelTarget target,out object result)
        {
            var frame=new LensLambda(null,null);
            for(int i=0;i<values.Length;i++)frame.locals.Add(variables[i],values[i]);
            try{frame.Eval(body);}
            catch(Jump exit){
                if(exit.label==target){result=exit.value;return true;}
                if(exit.label!=System.Runtime.CompilerServices.CallSiteBinder.UpdateLabel)throw;
            }
            finally{
                for(int i=0;i<values.Length;i++)if(variables[i].IsByRef)values[i]=frame.locals[variables[i]];
            }
            result=null;
            return false;
        }

        public object Invoke(object[] args)
        {
            if(args.Length!=lambda.Parameters.Count)throw new TargetParameterCountException();
            var frame=new LensLambda(parent,null);
            for(int i=0;i<args.Length;i++)frame.locals.Add(lambda.Parameters[i],args[i]);
            try{return frame.Eval(lambda.Body);}
            finally{
                for(int i=0;i<args.Length;i++)
                    if(lambda.Parameters[i].IsByRef)args[i]=frame.locals[lambda.Parameters[i]];
            }
        }

        LensLambda Owner(ParameterExpression p)
        {
            for(var scope=this;scope!=null;scope=scope.parent)
                if(scope.locals.ContainsKey(p))return scope;
            throw new InvalidOperationException("Unbound expression parameter "+p.Name);
        }

        static object Default(Type t)=>t==typeof(void)||!t.IsValueType?null:Activator.CreateInstance(t);

        object[] Arguments(IList<Expression> source)
        {
            var values=new object[source.Count];
            for(int i=0;i<values.Length;i++)values[i]=Eval(source[i]);
            return values;
        }

        static object Unwrap(MethodInfo code,object owner,object[] values)
        {
            if(!code.IsStatic&&owner==null)throw new NullReferenceException();
            try{return code.Invoke(owner,values);}
            catch(TargetInvocationException e){throw e.InnerException??e;}
        }

        // Capture the target before the right operand. C# evaluates an
        // index expression, receiver or ref argument exactly once, even if
        // reading the call's return value has side effects.
        sealed class Location
        {
            internal LensLambda frame;
            internal ParameterExpression variable;
            internal MemberInfo member;
            internal object target;
            internal object[] keys;
            internal int[] indices;
            internal Location parent;
            internal object ReadValue()
            {
                if(variable!=null)return frame.locals[variable];
                if(indices!=null)return ((Array)target).GetValue(indices);
                if(keys==null)return Read(member,target);
                return Unwrap(((PropertyInfo)member).GetGetMethod(true),target,keys);
            }
            internal void WriteValue(object value)
            {
                if(variable!=null)frame.locals[variable]=value;
                else if(indices!=null)((Array)target).SetValue(value,indices);
                else if(keys==null)Write(member,target,value);
                else{
                    var input=new object[keys.Length+1];
                    for(int i=0;i<keys.Length;i++)input[i]=keys[i];
                    input[keys.Length]=value;
                    Unwrap(((PropertyInfo)member).GetSetMethod(true),target,input);
                }
                if(parent!=null)parent.WriteValue(target);
            }
        }

        static bool Writable(Expression e)=>e is ParameterExpression||e is MemberExpression||e is IndexExpression||
            e?.NodeType==ExpressionType.ArrayIndex;
        Location Capture(Expression destination)
        {
            var slot=new Location();
            if(destination is ParameterExpression p){
                slot.variable=p;slot.frame=Owner(p);
                return slot;
            }
            if(destination is MemberExpression member){
                slot.member=member.Member;
                var receiver=member.Expression;
                if(receiver!=null&&receiver.Type.IsValueType&&Writable(receiver)){
                    slot.parent=Capture(receiver);
                    slot.target=slot.parent.ReadValue();
                }else slot.target=Eval(receiver);
                return slot;
            }
            if(destination is IndexExpression index){
                slot.target=Eval(index.Object);
                if(index.Indexer!=null){
                    slot.member=index.Indexer;slot.keys=Arguments(index.Arguments);
                }else{
                    slot.indices=new int[index.Arguments.Count];
                    for(int i=0;i<slot.indices.Length;i++)slot.indices[i]=(int)Eval(index.Arguments[i]);
                }
                return slot;
            }
            if(destination is BinaryExpression binary&&binary.NodeType==ExpressionType.ArrayIndex){
                slot.target=Eval(binary.Left);
                slot.indices=new[]{(int)Eval(binary.Right)};
                return slot;
            }
            throw new NotSupportedException("Expression is not a writable location: "+destination.NodeType);
        }

        object InvokeTarget(MethodInfo code,object receiver,IList<Expression> source,Delegate fn)
        {
            var parameters=code.GetParameters();
            var arguments=new object[source.Count];
            Location[] refs=null;
            for(int i=0;i<arguments.Length;i++){
                if(parameters[i].ParameterType.IsByRef&&Writable(source[i])){
                    refs??=new Location[arguments.Length];
                    var slot=refs[i]=Capture(source[i]);
                    arguments[i]=parameters[i].IsOut?null:slot.ReadValue();
                }else arguments[i]=Eval(source[i]);
            }
            try{
                if(fn==null)return Unwrap(code,receiver,arguments);
                try{return fn.DynamicInvoke(arguments);}
                catch(TargetInvocationException e){throw e.InnerException??e;}
            }
            finally{
                if(refs!=null)for(int i=0;i<arguments.Length;i++)
                    if(refs[i]!=null)refs[i].WriteValue(arguments[i]);
            }
        }
        object Call(MethodCallExpression call)=>InvokeTarget(call.Method,Eval(call.Object),call.Arguments,null);

        object Invocation(InvocationExpression call)
        {
            var target=Eval(call.Expression);
            if(target==null)throw new NullReferenceException();
            var fn=target is LambdaExpression tree?Bind(new LensLambda(this,tree),tree.Type):(Delegate)target;
            return InvokeTarget(fn.GetType().GetMethod("Invoke"),null,call.Arguments,fn);
        }

        static object Read(MemberInfo member,object target)
        {
            if(member is FieldInfo field){
                if(!field.IsStatic&&target==null)throw new NullReferenceException();
                return field.GetValue(target);
            }
            return Unwrap(((PropertyInfo)member).GetGetMethod(true),target,new object[0]);
        }
        static void Write(MemberInfo member,object target,object value)
        {
            if(member is FieldInfo field){
                if(!field.IsStatic&&target==null)throw new NullReferenceException();
                field.SetValue(target,value);
            }
            else Unwrap(((PropertyInfo)member).GetSetMethod(true),target,new[]{value});
        }

        Exception caught;

        object Block(BlockExpression block)
        {
            var frame=new LensLambda(this,null);
            foreach(var variable in block.Variables)frame.locals.Add(variable,Default(variable.Type));
            object value=null;
            var statements=block.Expressions;
            for(int line=0;line<statements.Count;line++){
                try{value=frame.Eval(statements[line]);}
                catch(Jump jump){
                    int i=0;
                    while(i<statements.Count&&(!(statements[i] is LabelExpression label)||label.Target!=jump.label))i++;
                    if(i==statements.Count)throw;
                    value=jump.value;line=i;
                }
            }
            return block.Type==typeof(void)?null:value;
        }
        object Loop(LoopExpression loop)
        {
            for(;;){
                try{Eval(loop.Body);}
                catch(Jump jump){
                    if(jump.label==loop.BreakLabel)return jump.value;
                    if(jump.label!=loop.ContinueLabel)throw;
                }
            }
        }
        object Cases(SwitchExpression statement)
        {
            var input=Eval(statement.SwitchValue);
            foreach(var branch in statement.Cases)
                foreach(var test in branch.TestValues){
                    var match=Eval(test);
                    bool same=statement.Comparison!=null?
                        (bool)Unwrap(statement.Comparison,null,new[]{input,match}):
                        statement.SwitchValue.Type.IsValueType?Equals(input,match):ReferenceEquals(input,match);
                    if(same)return Eval(branch.Body);
                }
            return Eval(statement.DefaultBody);
        }

        object Guard(TryExpression guard)
        {
            try{return Eval(guard.Body);}
            catch(Jump){throw;}
            catch(Exception error){
                foreach(var handler in guard.Handlers){
                    if(!handler.Test.IsInstanceOfType(error))continue;
                    var frame=new LensLambda(this,null){caught=error};
                    if(handler.Variable!=null)frame.locals.Add(handler.Variable,error);
                    if(handler.Filter!=null){
                        try{if(!(bool)frame.Eval(handler.Filter))continue;}
                        catch(Exception){continue;}
                    }
                    return frame.Eval(handler.Body);
                }
                Eval(guard.Fault);
                throw;
            }
            finally{Eval(guard.Finally);}
        }

        object Eval(Expression x)
        {
            if(x==null)return null;
            switch(x.NodeType){
                case ExpressionType.Constant:return ((ConstantExpression)x).Value;
                case ExpressionType.Parameter:{
                    var v=(ParameterExpression)x;
                    return Owner(v).locals[v];
                }
                case ExpressionType.Default:return Default(x.Type);
                case ExpressionType.MemberAccess:{
                    var m=(MemberExpression)x;
                    return Read(m.Member,Eval(m.Expression));
                }
                case ExpressionType.Call:return Call((MethodCallExpression)x);
                case ExpressionType.Conditional:{
                    var c=(ConditionalExpression)x;
                    return Eval((bool)Eval(c.Test)?c.IfTrue:c.IfFalse);
                }
                case ExpressionType.TypeIs:case ExpressionType.TypeEqual:{
                    var t=(TypeBinaryExpression)x;
                    object o=Eval(t.Expression);
                    return x.NodeType==ExpressionType.TypeIs?t.TypeOperand.IsInstanceOfType(o):o!=null&&o.GetType()==t.TypeOperand;
                }
                case ExpressionType.New:{
                    var n=(NewExpression)x;
                    if(n.Constructor==null)return Default(n.Type);
                    try{return n.Constructor.Invoke(Arguments(n.Arguments));}
                    catch(TargetInvocationException e){throw e.InnerException??e;}
                }
                case ExpressionType.NewArrayInit:case ExpressionType.NewArrayBounds:{
                    var array=(NewArrayExpression)x;
                    var list=array.Expressions;
                    if(x.NodeType==ExpressionType.NewArrayBounds){
                        int[] sizes=new int[list.Count];
                        for(int i=0;i<sizes.Length;i++)sizes[i]=Convert.ToInt32(Eval(list[i]));
                        return Array.CreateInstance(array.Type.GetElementType(),sizes);
                    }
                    var result=Array.CreateInstance(array.Type.GetElementType(),list.Count);
                    for(int i=0;i<list.Count;i++)result.SetValue(Eval(list[i]),i);
                    return result;
                }
                case ExpressionType.Block:return Block((BlockExpression)x);
                case ExpressionType.Loop:return Loop((LoopExpression)x);
                case ExpressionType.Switch:return Cases((SwitchExpression)x);
                case ExpressionType.Try:return Guard((TryExpression)x);
                case ExpressionType.Index:return Capture(x).ReadValue();
                case ExpressionType.Invoke:return Invocation((InvocationExpression)x);
                case ExpressionType.DebugInfo:return null;
                case ExpressionType.Goto:{
                    var jump=(GotoExpression)x;
                    throw new Jump{label=jump.Target,value=Eval(jump.Value)};
                }
                case ExpressionType.Label:return Eval(((LabelExpression)x).DefaultValue);
                case ExpressionType.Lambda:return Bind(new LensLambda(this,(LambdaExpression)x),x.Type);
                case ExpressionType.Assign:{
                    var assign=(BinaryExpression)x;
                    var slot=Capture(assign.Left);
                    var value=Eval(assign.Right);
                    slot.WriteValue(value);
                    return value;
                }
            }
            // Mono supplies the lowering for compound assignments, object
            // initializers, list initializers and reducible extension nodes.
            if(x.CanReduce)return Eval(x.ReduceAndCheck());
            if(x is BinaryExpression b1)return Binary(b1);
            if(x is UnaryExpression u)return Unary(u);
            throw new NotSupportedException("Unsupported expression node "+x.NodeType);
        }

        object Binary(BinaryExpression x)
        {
            var op=x.NodeType;
            var a=Eval(x.Left);
            if(op==ExpressionType.Coalesce&&a!=null){
                if(x.Conversion==null)return a;
                return new LensLambda(this,x.Conversion).Invoke(new[]{a});
            }
            if(op==ExpressionType.AndAlso&&a is bool andValue&&!andValue)return false;
            if(op==ExpressionType.OrElse&&a is bool orValue&&orValue)return true;
            var b=Eval(x.Right);
            if(op==ExpressionType.Coalesce)return b;
            if(op==ExpressionType.ArrayIndex)return ((Array)a).GetValue((int)b);
            if(x.Method!=null&&(!x.IsLifted||a!=null&&b!=null))
                return Unwrap(x.Method,null,new[]{a,b});
            if((op==ExpressionType.Equal||op==ExpressionType.NotEqual)&&
               (a==null||b==null||!x.Left.Type.IsValueType)&&!(x.IsLiftedToNull&&(a==null||b==null)))
                return ReferenceEquals(a,b)==(op==ExpressionType.Equal);
            if(x.IsLifted&&(a==null||b==null)){
                if(op==ExpressionType.And||op==ExpressionType.AndAlso){
                    if(a is bool av&&!av||b is bool bv&&!bv)return false;
                }
                if(op==ExpressionType.Or||op==ExpressionType.OrElse){
                    if(a is bool av&&av||b is bool bv&&bv)return true;
                }
                if(!x.IsLiftedToNull&&x.Type==typeof(bool))return false;
                return null;
            }
            return Operate(op,a,b);
        }

        object Unary(UnaryExpression x)
        {
            if(x.NodeType==ExpressionType.Quote)return x.Operand;
            var a=Eval(x.Operand);
            if(x.NodeType==ExpressionType.Throw){
                if(x.Operand==null){
                    for(var scope=this;scope!=null;scope=scope.parent)if(scope.caught!=null)throw scope.caught;
                    throw new InvalidOperationException("Rethrow requires a catch expression");
                }
                throw (Exception)a;
            }
            if(x.NodeType==ExpressionType.ArrayLength)return ((Array)a).Length;
            if(x.NodeType==ExpressionType.TypeAs)return x.Type.IsInstanceOfType(a)?a:null;
            if(x.IsLifted&&a==null){
                if(!x.IsLiftedToNull&&x.Type.IsValueType)throw new InvalidOperationException("Nullable object must have a value.");
                return null;
            }
            if(x.Method!=null)return Unwrap(x.Method,null,new[]{a});
            if(x.NodeType==ExpressionType.Convert||x.NodeType==ExpressionType.ConvertChecked||x.NodeType==ExpressionType.Unbox)
                return Cast(a,x.Operand.Type,x.Type,x.NodeType==ExpressionType.ConvertChecked);
            return Operate(x.NodeType,a,null);
        }
    }
}
