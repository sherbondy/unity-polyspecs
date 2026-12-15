namespace MonoClients
{
    public sealed class Bonus : Rule, IRule
    {
        public int amount=3;
        public override string Describe(int level)=>"level "+level;
        public override string Describe(string text)=>"Mode "+text;
        public override int Award(int n)=>base.Award(n)*amount;
        string IRule.Label=>"points";
        int IRule.Score(int n)=>n*amount;
    }
}
