// Compose all layers in one native call. A layer may contain multiple
// contours. Use fixed coordinates for boolean operations and the same
// solver hull validation as individually constructed polygon fixtures.
namespace composition {
using namespace Clipper2Lib;
constexpr double units=100000.0;
constexpr unsigned maxInput=262144;
using Side=std::array<int64_t,4>;
using Owner=std::pair<size_t,size_t>;

Side side(const Point64& a,const Point64& b){return {a.x,a.y,b.x,b.y};}
b2Vec2 toVec(const Point64& a){return {float(a.x/units),float(a.y/units)};}

bool convex(const Path64& path){
    for(size_t i=0,n=path.size();i<n;i++)
        if(CrossProductSign(path[i],path[(i+1)%n],path[(i+2)%n])<=0)return false;
    return true;
}
Path64 joined(const Path64& a,size_t i,const Path64& b,size_t j){
    Path64 out;
    out.reserve(a.size()+b.size()-2);
    for(size_t k=1;k<a.size();k++)out.push_back(a[(i+k)%a.size()]);
    for(size_t k=1;k<b.size();k++)out.push_back(b[(j+k)%b.size()]);
    // Remove redundant vertices only when they are between their neighbors.
    bool changed=true;
    while(changed&&out.size()>3){
        changed=false;
        for(size_t k=0,n=out.size();k<n;k++){
            const auto& p=out[(k+n-1)%n];
            const auto& q=out[k];
            const auto& r=out[(k+1)%n];
            if(IsCollinear(p,q,r)&&q.x>=std::min(p.x,r.x)&&q.x<=std::max(p.x,r.x)&&
                q.y>=std::min(p.y,r.y)&&q.y<=std::max(p.y,r.y)){
                out.erase(out.begin()+k);changed=true;break;
            }
        }
    }
    return out;
}

void coalesce(Paths64& parts,unsigned limit){
    if(limit==3)return;
    std::map<Side,Owner> edges;
    for(size_t i=0;i<parts.size();i++){
        auto& path=parts[i];
        if(!IsPositive(path))std::reverse(path.begin(),path.end());
        bool progress=true;
        while(progress){
            progress=false;
            for(size_t p=0;p<path.size();p++){
                auto match=edges.find(side(path[(p+1)%path.size()],path[p]));
                if(match==edges.end())continue;
                auto [parent,q]=match->second;
                auto& previous=parts[parent];
                auto merged=joined(path,p,previous,q);
                if(merged.size()>limit||!convex(merged))continue;
                b2Vec2 vertices[B2_MAX_POLYGON_VERTICES]{};
                for(size_t k=0;k<merged.size();k++)vertices[k]=toVec(merged[k]);
                auto h=b2ComputeHull(vertices,int(merged.size()));
                if(h.count!=int(merged.size())||!b2ValidateHull(&h))continue;
                for(size_t k=0;k<previous.size();k++)
                    edges.erase(side(previous[k],previous[(k+1)%previous.size()]));
                previous.clear();
                path=std::move(merged);
                progress=true;break;
            }
        }
        for(size_t k=0;k<path.size();k++)
            edges[side(path[k],path[(k+1)%path.size()])]={i,k};
    }
}
// The general hull builder intentionally welds nearly collinear points.
// A shallow circular arc can therefore lose area even with zero rejected
// triangles. Split only these cells at an interior point. The children
// partition their parent exactly while preserving its external edges.
bool appendCell(const Path64& path,std::vector<b2Polygon>& cells,float radius){
    const int n=int(path.size());
    b2Vec2 p[B2_MAX_POLYGON_VERTICES]{};
    for(int k=0;k<n;k++)p[k]=toVec(path[k]);
    auto hull=b2ComputeHull(p,n);
    if(hull.count==n&&b2ValidateHull(&hull)){
        cells.push_back(b2MakePolygon(&hull,radius));return true;
    }
    if(n<=3)return false;
    b2Vec2 center{};
    for(int k=0;k<n;k++)center=b2Add(center,p[k]);
    center=b2MulSV(1.0f/n,center);
    const auto start=cells.size();
    for(int k=0;k<n;k++){
        b2Vec2 tri[]{center,p[k],p[(k+1)%n]};
        auto h=b2ComputeHull(tri,3);
        if(h.count!=3||!b2ValidateHull(&h)){
            cells.resize(start);return false;
        }
        cells.push_back(b2MakePolygon(&h,radius));
    }
    return true;
}

void convexFan(const Path64& ring,Paths64& parts){
    // Avoid thin ears at the boundary of an already convex outline.
    long double sx=0,sy=0;
    for(const auto& p:ring){sx+=p.x;sy+=p.y;}
    Point64 center(std::llround(sx/ring.size()),std::llround(sy/ring.size()));
    for(size_t i=0;i<ring.size();i++)parts.push_back({center,ring[i],ring[(i+1)%ring.size()]});
}
bool inputPaths(Input& r,Paths64& paths,unsigned& budget){
    auto total=r.word();
    if(!r.good||total>budget/3)return false;
    paths.reserve(total);
    for(unsigned i=0;i<total;i++){
        const auto count=r.word();
        if(!r.good||count<3||count>budget)return false;
        budget-=count;
        Path64 path;
        path.reserve(count);
        for(unsigned j=0;j<count;j++){
            auto v=r.point();
            if(!r.good)return false;
            path.emplace_back(std::llround(units*v.x),std::llround(units*v.y));
        }
        paths.push_back(std::move(path));
    }
    return true;
}
struct Sections {
    unsigned rejected=0;
    std::vector<std::vector<b2Polygon>> islands;
    int send(Output& w)const{
        w.word(rejected);w.word(islands.size());
        for(const auto& group:islands){
            w.word(group.size());
            for(const auto& p:group)emitPolygon(w,p);
        }
        return w.count;
    }
};
bool partition(const Paths64& previous,Sections& out,unsigned limit=B2_MAX_POLYGON_VERTICES,bool delaunay=true,float radius=0){
    if(previous.empty())return true;
    PolyTree64 tree;
    Clipper64 clip;
    clip.AddSubject(previous);
    if(!clip.Execute(ClipType::Union,FillRule::NonZero,tree))return false;
    std::vector<const PolyPath64*> todo;
    for(size_t i=0;i<tree.Count();i++)todo.push_back(tree.Child(i));
    for(size_t i=0;i<todo.size();i++){
        const auto* outer=todo[i];
        Paths64 region{outer->Polygon()},parts;
        for(size_t k=0;k<outer->Count();k++){
            const auto* hole=outer->Child(k);
            region.push_back(hole->Polygon());
            for(size_t inner=0;inner<hole->Count();inner++)todo.push_back(hole->Child(inner));
        }
        if(region.size()==1&&convex(region[0])){
            if(region[0].size()<=limit)parts=std::move(region);
            else{
                convexFan(region[0],parts);
                coalesce(parts,limit);
            }
        }
        else{
            if(Triangulate(region,parts,delaunay)!=TriangulateResult::success){++out.rejected;continue;}
            coalesce(parts,limit);
        }
        std::vector<b2Polygon> cells;
        for(const auto& path:parts){
            if(path.empty())continue;
            if(path.size()<3||path.size()>limit){++out.rejected;continue;}
            if(!appendCell(path,cells,radius))++out.rejected;
        }
        if(!cells.empty())out.islands.push_back(std::move(cells));
    }
    return true;
}

int run(Input& r,Output& w){
    const bool chains=r.flag(),delaunay=r.flag();
    const auto limit=r.word();
    const auto radius=r.real(0,1e5f);
    auto layers=r.word();
    if(!r.good||limit<3||limit>B2_MAX_POLYGON_VERTICES||layers>16384)return invalid;
    unsigned left=maxInput;
    Paths64 previous,group;
    unsigned last=0;
    auto evaluate=[&](){
        if(group.empty())return true;
        Clipper64 clip;
        if(last==0){
            clip.AddSubject(previous);clip.AddSubject(group);
        }else{
            clip.AddSubject(previous);clip.AddClip(group);
        }
        group.clear();
        const ClipType modes[]={ClipType::Union,ClipType::Intersection,ClipType::Difference,ClipType::Xor};
        return clip.Execute(modes[last],FillRule::NonZero,previous);
    };
    for(unsigned i=0;i<layers;i++){
        auto op=r.word();
        if(!r.good||op>3)return invalid;
        // Keep successive union contours together to preserve holes
        // expressed by opposite winding. Other operations are ordered.
        if(i&&(op||last)&&!evaluate())return invalid;
        last=op;
        if(!inputPaths(r,group,left))return invalid;
    }
    if(!r.done()||!evaluate())return invalid;
    if(chains){
        w.word(0);w.word(previous.size());
        for(const auto& path:previous){
            w.word(path.size());
            for(const auto& v:path)w.point(toVec(v));
        }
        return w.count;
    }
    Sections result;
    if(!partition(previous,result,limit,delaunay,radius))return invalid;
    return result.send(w);
}
}
