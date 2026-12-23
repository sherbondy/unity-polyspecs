using System;
using System.Linq.Expressions;

namespace PolySpecs.Editor
{
    internal sealed partial class LensLambda
    {
        static object Operate(ExpressionType op,object left,object right)
        {
            if(left is bool flag){
                switch(op){
                    case ExpressionType.IsTrue:return flag;
                    case ExpressionType.Not:case ExpressionType.IsFalse:return !flag;
                    case ExpressionType.And:case ExpressionType.AndAlso:return flag&(bool)right;
                    case ExpressionType.Or:case ExpressionType.OrElse:return flag|(bool)right;
                    case ExpressionType.ExclusiveOr:return flag^(bool)right;
                    case ExpressionType.Equal:return flag==(bool)right;
                    case ExpressionType.NotEqual:return flag!=(bool)right;
                }
            }
            if(left is int aint){
                var a=aint; var b=right is int?(int)right:default;
                switch(op){
                    case ExpressionType.Add: return a+b;
                    case ExpressionType.AddChecked: return checked(a+b);
                    case ExpressionType.Subtract: return a-b;
                    case ExpressionType.SubtractChecked: return checked(a-b);
                    case ExpressionType.Multiply: return a*b;
                    case ExpressionType.MultiplyChecked: return checked(a*b);
                    case ExpressionType.Divide: return a/b;
                    case ExpressionType.Modulo: return a%b;
                    case ExpressionType.Equal: return a==b;
                    case ExpressionType.NotEqual: return a!=b;
                    case ExpressionType.GreaterThan: return a>b;
                    case ExpressionType.GreaterThanOrEqual: return a>=b;
                    case ExpressionType.LessThan: return a<b;
                    case ExpressionType.LessThanOrEqual: return a<=b;
                    case ExpressionType.And: return a&b;
                    case ExpressionType.Or: return a|b;
                    case ExpressionType.ExclusiveOr: return a^b;
                    case ExpressionType.LeftShift: return (a<<(int)right);
                    case ExpressionType.RightShift: return (a>>(int)right);
                    case ExpressionType.Not: return (~a);
                    case ExpressionType.OnesComplement: return (~a);
                    case ExpressionType.Negate: return (-a);
                    case ExpressionType.NegateChecked: return checked((-a));
                    case ExpressionType.Increment: return (a+1);
                    case ExpressionType.Decrement: return (a-1);
                    case ExpressionType.UnaryPlus: return a;
                }
            }
            if(left is uint auint){
                var a=auint; var b=right is uint?(uint)right:default;
                switch(op){
                    case ExpressionType.Add: return a+b;
                    case ExpressionType.AddChecked: return checked(a+b);
                    case ExpressionType.Subtract: return a-b;
                    case ExpressionType.SubtractChecked: return checked(a-b);
                    case ExpressionType.Multiply: return a*b;
                    case ExpressionType.MultiplyChecked: return checked(a*b);
                    case ExpressionType.Divide: return a/b;
                    case ExpressionType.Modulo: return a%b;
                    case ExpressionType.Equal: return a==b;
                    case ExpressionType.NotEqual: return a!=b;
                    case ExpressionType.GreaterThan: return a>b;
                    case ExpressionType.GreaterThanOrEqual: return a>=b;
                    case ExpressionType.LessThan: return a<b;
                    case ExpressionType.LessThanOrEqual: return a<=b;
                    case ExpressionType.And: return a&b;
                    case ExpressionType.Or: return a|b;
                    case ExpressionType.ExclusiveOr: return a^b;
                    case ExpressionType.LeftShift: return (a<<(int)right);
                    case ExpressionType.RightShift: return (a>>(int)right);
                    case ExpressionType.Not: return (~a);
                    case ExpressionType.OnesComplement: return (~a);
                    case ExpressionType.Increment: return (a+1);
                    case ExpressionType.Decrement: return (a-1);
                    case ExpressionType.UnaryPlus: return a;
                }
            }
            if(left is long along){
                var a=along; var b=right is long?(long)right:default;
                switch(op){
                    case ExpressionType.Add: return a+b;
                    case ExpressionType.AddChecked: return checked(a+b);
                    case ExpressionType.Subtract: return a-b;
                    case ExpressionType.SubtractChecked: return checked(a-b);
                    case ExpressionType.Multiply: return a*b;
                    case ExpressionType.MultiplyChecked: return checked(a*b);
                    case ExpressionType.Divide: return a/b;
                    case ExpressionType.Modulo: return a%b;
                    case ExpressionType.Equal: return a==b;
                    case ExpressionType.NotEqual: return a!=b;
                    case ExpressionType.GreaterThan: return a>b;
                    case ExpressionType.GreaterThanOrEqual: return a>=b;
                    case ExpressionType.LessThan: return a<b;
                    case ExpressionType.LessThanOrEqual: return a<=b;
                    case ExpressionType.And: return a&b;
                    case ExpressionType.Or: return a|b;
                    case ExpressionType.ExclusiveOr: return a^b;
                    case ExpressionType.LeftShift: return (a<<(int)right);
                    case ExpressionType.RightShift: return (a>>(int)right);
                    case ExpressionType.Not: return (~a);
                    case ExpressionType.OnesComplement: return (~a);
                    case ExpressionType.Negate: return (-a);
                    case ExpressionType.NegateChecked: return checked((-a));
                    case ExpressionType.Increment: return (a+1);
                    case ExpressionType.Decrement: return (a-1);
                    case ExpressionType.UnaryPlus: return a;
                }
            }
            if(left is ulong aulong){
                var a=aulong; var b=right is ulong?(ulong)right:default;
                switch(op){
                    case ExpressionType.Add: return a+b;
                    case ExpressionType.AddChecked: return checked(a+b);
                    case ExpressionType.Subtract: return a-b;
                    case ExpressionType.SubtractChecked: return checked(a-b);
                    case ExpressionType.Multiply: return a*b;
                    case ExpressionType.MultiplyChecked: return checked(a*b);
                    case ExpressionType.Divide: return a/b;
                    case ExpressionType.Modulo: return a%b;
                    case ExpressionType.Equal: return a==b;
                    case ExpressionType.NotEqual: return a!=b;
                    case ExpressionType.GreaterThan: return a>b;
                    case ExpressionType.GreaterThanOrEqual: return a>=b;
                    case ExpressionType.LessThan: return a<b;
                    case ExpressionType.LessThanOrEqual: return a<=b;
                    case ExpressionType.And: return a&b;
                    case ExpressionType.Or: return a|b;
                    case ExpressionType.ExclusiveOr: return a^b;
                    case ExpressionType.LeftShift: return (a<<(int)right);
                    case ExpressionType.RightShift: return (a>>(int)right);
                    case ExpressionType.Not: return (~a);
                    case ExpressionType.OnesComplement: return (~a);
                    case ExpressionType.Increment: return (a+1);
                    case ExpressionType.Decrement: return (a-1);
                    case ExpressionType.UnaryPlus: return a;
                }
            }
            if(left is float afloat){
                var a=afloat; var b=right is float?(float)right:default;
                switch(op){
                    case ExpressionType.Add: return a+b;
                    case ExpressionType.AddChecked: return a+b;
                    case ExpressionType.Subtract: return a-b;
                    case ExpressionType.SubtractChecked: return a-b;
                    case ExpressionType.Multiply: return a*b;
                    case ExpressionType.MultiplyChecked: return a*b;
                    case ExpressionType.Divide: return a/b;
                    case ExpressionType.Modulo: return a%b;
                    case ExpressionType.Equal: return a==b;
                    case ExpressionType.NotEqual: return a!=b;
                    case ExpressionType.GreaterThan: return a>b;
                    case ExpressionType.GreaterThanOrEqual: return a>=b;
                    case ExpressionType.LessThan: return a<b;
                    case ExpressionType.LessThanOrEqual: return a<=b;
                    case ExpressionType.Negate: return (-a);
                    case ExpressionType.NegateChecked: return checked((-a));
                    case ExpressionType.Increment: return (a+1);
                    case ExpressionType.Decrement: return (a-1);
                    case ExpressionType.UnaryPlus: return a;
                }
            }
            if(left is double adouble){
                var a=adouble; var b=right is double?(double)right:default;
                switch(op){
                    case ExpressionType.Add: return a+b;
                    case ExpressionType.AddChecked: return a+b;
                    case ExpressionType.Subtract: return a-b;
                    case ExpressionType.SubtractChecked: return a-b;
                    case ExpressionType.Multiply: return a*b;
                    case ExpressionType.MultiplyChecked: return a*b;
                    case ExpressionType.Divide: return a/b;
                    case ExpressionType.Modulo: return a%b;
                    case ExpressionType.Equal: return a==b;
                    case ExpressionType.NotEqual: return a!=b;
                    case ExpressionType.GreaterThan: return a>b;
                    case ExpressionType.GreaterThanOrEqual: return a>=b;
                    case ExpressionType.LessThan: return a<b;
                    case ExpressionType.LessThanOrEqual: return a<=b;
                    case ExpressionType.Negate: return (-a);
                    case ExpressionType.NegateChecked: return checked((-a));
                    case ExpressionType.Increment: return (a+1);
                    case ExpressionType.Decrement: return (a-1);
                    case ExpressionType.UnaryPlus: return a;
                }
            }
            if(left is short ashort){
                var a=ashort; var b=right is short?(short)right:default;
                switch(op){
                    case ExpressionType.Add: return (short)(a+b);
                    case ExpressionType.AddChecked: return checked((short)(a+b));
                    case ExpressionType.Subtract: return (short)(a-b);
                    case ExpressionType.SubtractChecked: return checked((short)(a-b));
                    case ExpressionType.Multiply: return (short)(a*b);
                    case ExpressionType.MultiplyChecked: return checked((short)(a*b));
                    case ExpressionType.Divide: return (short)(a/b);
                    case ExpressionType.Modulo: return (short)(a%b);
                    case ExpressionType.Equal: return a==b;
                    case ExpressionType.NotEqual: return a!=b;
                    case ExpressionType.GreaterThan: return a>b;
                    case ExpressionType.GreaterThanOrEqual: return a>=b;
                    case ExpressionType.LessThan: return a<b;
                    case ExpressionType.LessThanOrEqual: return a<=b;
                    case ExpressionType.And: return (short)(a&b);
                    case ExpressionType.Or: return (short)(a|b);
                    case ExpressionType.ExclusiveOr: return (short)(a^b);
                    case ExpressionType.LeftShift: return (short)(a<<(int)right);
                    case ExpressionType.RightShift: return (short)(a>>(int)right);
                    case ExpressionType.Not: return (short)(~a);
                    case ExpressionType.OnesComplement: return (short)(~a);
                    case ExpressionType.Negate: return (short)(-a);
                    case ExpressionType.NegateChecked: return checked((short)(-a));
                    case ExpressionType.Increment: return (short)(a+1);
                    case ExpressionType.Decrement: return (short)(a-1);
                    case ExpressionType.UnaryPlus: return a;
                }
            }
            if(left is ushort aushort){
                var a=aushort; var b=right is ushort?(ushort)right:default;
                switch(op){
                    case ExpressionType.Add: return (ushort)(a+b);
                    case ExpressionType.AddChecked: return checked((ushort)(a+b));
                    case ExpressionType.Subtract: return (ushort)(a-b);
                    case ExpressionType.SubtractChecked: return checked((ushort)(a-b));
                    case ExpressionType.Multiply: return (ushort)(a*b);
                    case ExpressionType.MultiplyChecked: return checked((ushort)(a*b));
                    case ExpressionType.Divide: return (ushort)(a/b);
                    case ExpressionType.Modulo: return (ushort)(a%b);
                    case ExpressionType.Equal: return a==b;
                    case ExpressionType.NotEqual: return a!=b;
                    case ExpressionType.GreaterThan: return a>b;
                    case ExpressionType.GreaterThanOrEqual: return a>=b;
                    case ExpressionType.LessThan: return a<b;
                    case ExpressionType.LessThanOrEqual: return a<=b;
                    case ExpressionType.And: return (ushort)(a&b);
                    case ExpressionType.Or: return (ushort)(a|b);
                    case ExpressionType.ExclusiveOr: return (ushort)(a^b);
                    case ExpressionType.LeftShift: return (ushort)(a<<(int)right);
                    case ExpressionType.RightShift: return (ushort)(a>>(int)right);
                    case ExpressionType.Not: return (ushort)(~a);
                    case ExpressionType.OnesComplement: return (ushort)(~a);
                    case ExpressionType.Increment: return (ushort)(a+1);
                    case ExpressionType.Decrement: return (ushort)(a-1);
                    case ExpressionType.UnaryPlus: return a;
                }
            }
            if(left is byte abyte){
                var a=abyte; var b=right is byte?(byte)right:default;
                switch(op){
                    case ExpressionType.Add: return (byte)(a+b);
                    case ExpressionType.AddChecked: return checked((byte)(a+b));
                    case ExpressionType.Subtract: return (byte)(a-b);
                    case ExpressionType.SubtractChecked: return checked((byte)(a-b));
                    case ExpressionType.Multiply: return (byte)(a*b);
                    case ExpressionType.MultiplyChecked: return checked((byte)(a*b));
                    case ExpressionType.Divide: return (byte)(a/b);
                    case ExpressionType.Modulo: return (byte)(a%b);
                    case ExpressionType.Equal: return a==b;
                    case ExpressionType.NotEqual: return a!=b;
                    case ExpressionType.GreaterThan: return a>b;
                    case ExpressionType.GreaterThanOrEqual: return a>=b;
                    case ExpressionType.LessThan: return a<b;
                    case ExpressionType.LessThanOrEqual: return a<=b;
                    case ExpressionType.And: return (byte)(a&b);
                    case ExpressionType.Or: return (byte)(a|b);
                    case ExpressionType.ExclusiveOr: return (byte)(a^b);
                    case ExpressionType.LeftShift: return (byte)(a<<(int)right);
                    case ExpressionType.RightShift: return (byte)(a>>(int)right);
                    case ExpressionType.Not: return (byte)(~a);
                    case ExpressionType.OnesComplement: return (byte)(~a);
                    case ExpressionType.Increment: return (byte)(a+1);
                    case ExpressionType.Decrement: return (byte)(a-1);
                    case ExpressionType.UnaryPlus: return a;
                }
            }
            if(left is sbyte asbyte){
                var a=asbyte; var b=right is sbyte?(sbyte)right:default;
                switch(op){
                    case ExpressionType.Add: return (sbyte)(a+b);
                    case ExpressionType.AddChecked: return checked((sbyte)(a+b));
                    case ExpressionType.Subtract: return (sbyte)(a-b);
                    case ExpressionType.SubtractChecked: return checked((sbyte)(a-b));
                    case ExpressionType.Multiply: return (sbyte)(a*b);
                    case ExpressionType.MultiplyChecked: return checked((sbyte)(a*b));
                    case ExpressionType.Divide: return (sbyte)(a/b);
                    case ExpressionType.Modulo: return (sbyte)(a%b);
                    case ExpressionType.Equal: return a==b;
                    case ExpressionType.NotEqual: return a!=b;
                    case ExpressionType.GreaterThan: return a>b;
                    case ExpressionType.GreaterThanOrEqual: return a>=b;
                    case ExpressionType.LessThan: return a<b;
                    case ExpressionType.LessThanOrEqual: return a<=b;
                    case ExpressionType.And: return (sbyte)(a&b);
                    case ExpressionType.Or: return (sbyte)(a|b);
                    case ExpressionType.ExclusiveOr: return (sbyte)(a^b);
                    case ExpressionType.LeftShift: return (sbyte)(a<<(int)right);
                    case ExpressionType.RightShift: return (sbyte)(a>>(int)right);
                    case ExpressionType.Not: return (sbyte)(~a);
                    case ExpressionType.OnesComplement: return (sbyte)(~a);
                    case ExpressionType.Negate: return (sbyte)(-a);
                    case ExpressionType.NegateChecked: return checked((sbyte)(-a));
                    case ExpressionType.Increment: return (sbyte)(a+1);
                    case ExpressionType.Decrement: return (sbyte)(a-1);
                    case ExpressionType.UnaryPlus: return a;
                }
            }
            if(left is char achar){
                var a=achar; var b=right is char?(char)right:default;
                switch(op){
                    case ExpressionType.Add: return (char)(a+b);
                    case ExpressionType.AddChecked: return checked((char)(a+b));
                    case ExpressionType.Subtract: return (char)(a-b);
                    case ExpressionType.SubtractChecked: return checked((char)(a-b));
                    case ExpressionType.Multiply: return (char)(a*b);
                    case ExpressionType.MultiplyChecked: return checked((char)(a*b));
                    case ExpressionType.Divide: return (char)(a/b);
                    case ExpressionType.Modulo: return (char)(a%b);
                    case ExpressionType.Equal: return a==b;
                    case ExpressionType.NotEqual: return a!=b;
                    case ExpressionType.GreaterThan: return a>b;
                    case ExpressionType.GreaterThanOrEqual: return a>=b;
                    case ExpressionType.LessThan: return a<b;
                    case ExpressionType.LessThanOrEqual: return a<=b;
                    case ExpressionType.And: return (char)(a&b);
                    case ExpressionType.Or: return (char)(a|b);
                    case ExpressionType.ExclusiveOr: return (char)(a^b);
                    case ExpressionType.LeftShift: return (char)(a<<(int)right);
                    case ExpressionType.RightShift: return (char)(a>>(int)right);
                    case ExpressionType.Not: return (char)(~a);
                    case ExpressionType.OnesComplement: return (char)(~a);
                    case ExpressionType.Increment: return (char)(a+1);
                    case ExpressionType.Decrement: return (char)(a-1);
                    case ExpressionType.UnaryPlus: return a;
                }
            }
            if(op==ExpressionType.Equal||op==ExpressionType.NotEqual)
                return Equals(left,right)==(op==ExpressionType.Equal);
            throw new NotSupportedException("Expression operator "+op);
        }

        static object Cast(object value,Type from,Type target,bool check)
        {
            var source=Nullable.GetUnderlyingType(from)??from;
            var to=Nullable.GetUnderlyingType(target)??target;
            if(value==null){
                if(to==target&&to.IsValueType)throw new NullReferenceException();
                return null;
            }
            if(to==source||to.IsInstanceOfType(value))return value;
            if(!source.IsValueType||!to.IsValueType)throw new InvalidCastException();
            if(source.IsEnum){
                source=Enum.GetUnderlyingType(source);
                value=Convert.ChangeType(value,source);
            }
            if(to.IsEnum)return Enum.ToObject(to,Cast(value,source,Enum.GetUnderlyingType(to),check));
            if(source==typeof(float)){value=(double)(float)value;source=typeof(double);}
            if(source==typeof(short)||source==typeof(sbyte)||source==typeof(ushort)||source==typeof(byte)||source==typeof(char)){
                value=Convert.ToInt32(value);source=typeof(int);
            }
            if(to==source)return value;
            if(source==typeof(int)){
                var valint=(int)value;
                if(to==typeof(uint))return check?checked((uint)valint):unchecked((uint)valint);
                if(to==typeof(long))return check?checked((long)valint):unchecked((long)valint);
                if(to==typeof(ulong))return check?checked((ulong)valint):unchecked((ulong)valint);
                if(to==typeof(float))return (float)valint;
                if(to==typeof(double))return (double)valint;
                if(to==typeof(short))return check?checked((short)valint):unchecked((short)valint);
                if(to==typeof(ushort))return check?checked((ushort)valint):unchecked((ushort)valint);
                if(to==typeof(byte))return check?checked((byte)valint):unchecked((byte)valint);
                if(to==typeof(sbyte))return check?checked((sbyte)valint):unchecked((sbyte)valint);
                if(to==typeof(char))return check?checked((char)valint):unchecked((char)valint);
            }
            if(source==typeof(uint)){
                var valuint=(uint)value;
                if(to==typeof(int))return check?checked((int)valuint):unchecked((int)valuint);
                if(to==typeof(long))return check?checked((long)valuint):unchecked((long)valuint);
                if(to==typeof(ulong))return check?checked((ulong)valuint):unchecked((ulong)valuint);
                if(to==typeof(float))return (float)valuint;
                if(to==typeof(double))return (double)valuint;
                if(to==typeof(short))return check?checked((short)valuint):unchecked((short)valuint);
                if(to==typeof(ushort))return check?checked((ushort)valuint):unchecked((ushort)valuint);
                if(to==typeof(byte))return check?checked((byte)valuint):unchecked((byte)valuint);
                if(to==typeof(sbyte))return check?checked((sbyte)valuint):unchecked((sbyte)valuint);
                if(to==typeof(char))return check?checked((char)valuint):unchecked((char)valuint);
            }
            if(source==typeof(long)){
                var vallong=(long)value;
                if(to==typeof(int))return check?checked((int)vallong):unchecked((int)vallong);
                if(to==typeof(uint))return check?checked((uint)vallong):unchecked((uint)vallong);
                if(to==typeof(ulong))return check?checked((ulong)vallong):unchecked((ulong)vallong);
                if(to==typeof(float))return (float)vallong;
                if(to==typeof(double))return (double)vallong;
                if(to==typeof(short))return check?checked((short)vallong):unchecked((short)vallong);
                if(to==typeof(ushort))return check?checked((ushort)vallong):unchecked((ushort)vallong);
                if(to==typeof(byte))return check?checked((byte)vallong):unchecked((byte)vallong);
                if(to==typeof(sbyte))return check?checked((sbyte)vallong):unchecked((sbyte)vallong);
                if(to==typeof(char))return check?checked((char)vallong):unchecked((char)vallong);
            }
            if(source==typeof(ulong)){
                var valulong=(ulong)value;
                if(to==typeof(int))return check?checked((int)valulong):unchecked((int)valulong);
                if(to==typeof(uint))return check?checked((uint)valulong):unchecked((uint)valulong);
                if(to==typeof(long))return check?checked((long)valulong):unchecked((long)valulong);
                if(to==typeof(float))return (float)valulong;
                if(to==typeof(double))return (double)valulong;
                if(to==typeof(short))return check?checked((short)valulong):unchecked((short)valulong);
                if(to==typeof(ushort))return check?checked((ushort)valulong):unchecked((ushort)valulong);
                if(to==typeof(byte))return check?checked((byte)valulong):unchecked((byte)valulong);
                if(to==typeof(sbyte))return check?checked((sbyte)valulong):unchecked((sbyte)valulong);
                if(to==typeof(char))return check?checked((char)valulong):unchecked((char)valulong);
            }
            if(source==typeof(double)){
                var valdouble=(double)value;
                if(to==typeof(int))return check?checked((int)valdouble):unchecked((int)valdouble);
                if(to==typeof(uint))return check?checked((uint)valdouble):unchecked((uint)valdouble);
                if(to==typeof(long))return check?checked((long)valdouble):unchecked((long)valdouble);
                if(to==typeof(ulong))return check?checked((ulong)valdouble):unchecked((ulong)valdouble);
                if(to==typeof(float))return (float)valdouble;
                if(to==typeof(short))return check?checked((short)valdouble):unchecked((short)valdouble);
                if(to==typeof(ushort))return check?checked((ushort)valdouble):unchecked((ushort)valdouble);
                if(to==typeof(byte))return check?checked((byte)valdouble):unchecked((byte)valdouble);
                if(to==typeof(sbyte))return check?checked((sbyte)valdouble):unchecked((sbyte)valdouble);
                if(to==typeof(char))return check?checked((char)valdouble):unchecked((char)valdouble);
            }
            throw new InvalidCastException();
        }
    }
}
