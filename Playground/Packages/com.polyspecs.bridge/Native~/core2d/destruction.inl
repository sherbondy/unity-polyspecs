// Work in the target frame. Cut cells are convex, but the input may have
// multiple contours and holes. Use the same island and hull construction as
// PhysicsComposer after every Boolean operation.
namespace composition {
using Grid=std::vector<PointD>;
Grid envelope(const Paths64& paths){
    auto bounds=GetBounds(paths);
    const double l=double(bounds.left)-2,r=double(bounds.right)+2;
    const double t=double(bounds.top)-2,b=double(bounds.bottom)+2;
    return {{l,t},{r,t},{r,b},{l,b}};
}
bool booleanOp(const Paths64& a,const Paths64& b,ClipType op,Paths64& result){
    Clipper64 clip;
    clip.AddSubject(a);
    if(!b.empty())clip.AddClip(b);
    return clip.Execute(op,FillRule::NonZero,result);
}
bool cellGeometry(const Paths64& source,const Grid& cell,Sections& out){
    if(cell.size()<3||source.empty())return true;
    Path64 path;
    for(const auto& p:cell){
        Point64 pt(std::llround(p.x),std::llround(p.y));
        if(path.empty()||path.back()!=pt)path.push_back(pt);
    }
    if(path.size()<3)return true;
    Paths64 clipped;
    if(!booleanOp(source,{std::move(path)},ClipType::Intersection,clipped))return false;
    return partition(clipped,out);
}
void halfPlane(Grid& vertices,Grid& scratch,PointD origin,PointD normal){
    if(vertices.empty())return;
    auto side=[&](PointD v){return (v.x-origin.x)*normal.x+(v.y-origin.y)*normal.y;};
    auto a=vertices.back();
    double sa=side(a);
    scratch.clear();
    for(auto b:vertices){
        double sb=side(b);
        if((sa<0)!=(sb<0)){
            double t=sa/(sa-sb);
            scratch.emplace_back(a.x+t*(b.x-a.x),a.y+t*(b.y-a.y));
        }
        if(sb>=0)scratch.push_back(b);
        a=b;sa=sb;
    }
    vertices.swap(scratch);
}
bool includes(const Paths64& region,const Point64& p){
    bool inside=false;
    for(const auto& loop:region){
        const auto test=PointInPolygon(p,loop);
        if(test==PointInPolygonResult::IsOn)return true;
        if(test==PointInPolygonResult::IsInside)inside=!inside;
    }
    return inside;
}
double squared(double x){return x*x;}
double distance2(PointD a,PointD b){return squared(a.x-b.x)+squared(a.y-b.y);}

// A site outside twice the current cell radius cannot change its Voronoi
// region. Visit the nearer half first, then prune distant subtrees. Collinear
// sites and a single surviving point need no triangulation special cases.
class Bisectors {
    Grid sites;
    static void split(Grid& points,size_t lo,size_t hi,bool y){
        if(hi-lo<2)return;
        size_t mid=lo+(hi-lo)/2;
        std::nth_element(points.begin()+lo,points.begin()+mid,points.begin()+hi,
            [=](PointD a,PointD b){return y?a.y<b.y:a.x<b.x;});
        split(points,lo,mid,!y);split(points,mid+1,hi,!y);
    }
    void trim(Grid& cell,Grid& scratch,PointD p,size_t lo,size_t hi,bool y)const{
        if(hi<=lo||cell.empty())return;
        const size_t mid=lo+(hi-lo)/2;
        const auto q=sites[mid];
        const double axis=y?p.y-q.y:p.x-q.x;
        const bool left=axis<0;
        trim(cell,scratch,p,left?lo:mid+1,left?mid:hi,!y);
        double bound=0;
        for(auto v:cell)bound=std::max(bound,4*distance2(p,v));
        if(squared(axis)>bound)return;
        if(p!=q&&distance2(p,q)<=bound)
            halfPlane(cell,scratch,{(q.x+p.x)*.5,(q.y+p.y)*.5},{p.x-q.x,p.y-q.y});
        trim(cell,scratch,p,left?mid+1:lo,left?hi:mid,!y);
    }
public:
    explicit Bisectors(const Grid& points):sites(points){split(sites,0,sites.size(),false);}
    void trim(Grid& cell,Grid& scratch,PointD p)const{trim(cell,scratch,p,0,sites.size(),false);}
};
bool cells(Paths64& target,Grid& points,Sections& broken){
    std::sort(points.begin(),points.end(),[](PointD a,PointD b){return a.y==b.y?a.x<b.x:a.y<b.y;});
    points.erase(std::unique(points.begin(),points.end()),points.end());
    if(target.empty()||points.size()<2)return partition(target,broken);
    const auto bounds=envelope(target);
    const Bisectors tree(points);
    Grid cell,scratch;
    for(auto site:points){
        cell=bounds;
        tree.trim(cell,scratch,site);
        if(!cellGeometry(target,cell,broken))return false;
    }
    return true;
}
int destroy(Op op,Input& r,Output& w){
    Paths64 original,target,mask;
    unsigned budget=maxInput;
    if(!inputPaths(r,original,budget)||!booleanOp(original,{},ClipType::Union,target))return invalid;
    Sections first,second;
    if(op==Op::Slice){
        const auto p=r.point(),v=r.point();
        if(!r.done()||(v.x==0&&v.y==0))return invalid;
        if(!target.empty()){
            PointD origin(p.x*units,p.y*units);
            Grid range=envelope(target),left=range,scratch;
            halfPlane(left,scratch,origin,{-v.y,v.x});
            halfPlane(range,scratch,origin,{v.y,-v.x});
            if(!cellGeometry(target,left,first)||!cellGeometry(target,range,second))return invalid;
        }
    }else{
        bool masked=op==Op::FragmentMasked;
        if(masked&&!inputPaths(r,mask,budget))return invalid;
        const unsigned count=r.word();
        if(!r.good||count>maxInput||r.data.size()!=size_t(count)*8)return invalid;
        Paths64 region;
        if(count>0&&masked){
            Paths64 outside;
            if(!booleanOp(target,mask,ClipType::Difference,outside)||!partition(outside,first)||
               !booleanOp(target,mask,ClipType::Intersection,region))return invalid;
        }else if(count>0)region=std::move(target);
        Grid sites;
        for(unsigned i=0;i<count;++i){
            auto p=r.point();
            if(!r.good)return invalid;
            Point64 site(std::llround(p.x*units),std::llround(p.y*units));
            if(includes(region,site))sites.emplace_back(double(site.x),double(site.y));
        }
        if(!r.done())return malformed;
        if(!masked&&sites.empty()){
            if(!partition(region,first))return invalid;
        }else if(!cells(region,sites,second))return invalid;
    }
    first.send(w);return second.send(w);
}
}
