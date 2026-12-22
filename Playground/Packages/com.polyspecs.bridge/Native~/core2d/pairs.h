// PolySpecs per-world Unity.U2D.Physics contact filters. Included in
// the generated solver, after its own pair predicate. Game user data lives
// in the managed handle tables, never behind a borrowed JS pointer.
static inline bool psPairAllowed(const void* rule,b2Filter a,b2Filter b)
{
    if(!rule)return b2ShouldShapesCollide(a,b);
    const unsigned mode=*(const unsigned*)rule;
    if((mode & 2u)!=0){
        if(a.groupIndex!=b.groupIndex)return false;
    }else if(a.groupIndex!=0&&a.groupIndex==b.groupIndex){
        return a.groupIndex>0;
    }
    const bool ab=(a.maskBits&b.categoryBits)!=0;
    const bool ba=(b.maskBits&a.categoryBits)!=0;
    return (mode&1u)?(ab||ba):(ab&&ba);
}
