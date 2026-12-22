// Mover contacts are separate from solver contacts. Gather a new set of
// world-relative planes for each slide and retain hits in iteration order.
extern "C" b2CastOutput psCore2DMoverCast(b2ShapeId,b2Vec2,const b2ShapeCastInput*);
extern "C" b2PlaneResult psCore2DMoverOverlap(b2ShapeId,b2Vec2,const b2Capsule*);
namespace mover {
struct Filter {
    b2QueryFilter query=b2DefaultQueryFilter();
    unsigned ignore{};
    void read(Input& r){query.categoryBits=r.wide();query.maskBits=r.wide();ignore=r.word();}
    bool accepts(b2ShapeId id) const {
        if(!ignore)return true;
        static constexpr unsigned kinds[]={32u,64u,256u,128u,512u};
        const auto type=b2Shape_GetType(id);
        const auto body=b2Body_GetType(b2Shape_GetBody(id));
        return type<b2_shapeTypeCount&&!(ignore&(kinds[type]|(1u<<body)|(b2Shape_IsSensor(id)?8u:16u)));
    }
};
struct Sweep {
    b2ShapeId shape{};
    b2Vec2 point{},normal{};
    bool collect=false;
    b2Vec2 origin{};
    b2ShapeCastInput input{};
    Filter filter{};
    static bool visit(b2ShapeId id,void* data){
        auto& s=*static_cast<Sweep*>(data);
        if(!s.filter.accepts(id))return true;
        const auto hit=psCore2DMoverCast(id,s.origin,&s.input);
        if(hit.hit&&hit.fraction>0&&hit.fraction<=s.input.maxFraction){
            s.input.maxFraction=hit.fraction;s.shape=id;
            s.point=b2Add(s.origin,hit.point);s.normal=hit.normal;
        }
        return true;
    }
    float advance(b2WorldId id,const b2Capsule& capsule,b2Vec2 delta){
        shape={};
        if(b2LengthSquared(delta)==0)return 1;
        if(!collect&&!filter.ignore)return b2World_CastMover(id,origin,&capsule,delta,filter.query);
        b2Vec2 ends[]={capsule.center1,capsule.center2};
        input={b2MakeProxy(ends,2,capsule.radius),delta,1,true};
        const auto lo=b2Min(ends[0],ends[1]),hi=b2Max(ends[0],ends[1]);
        const b2Vec2 pad={capsule.radius,capsule.radius};
        const b2AABB bounds={b2Sub(b2Min(lo,b2Add(lo,delta)),pad),b2Add(b2Max(hi,b2Add(hi,delta)),pad)};
        b2World_OverlapAABB(id,origin,bounds,filter.query,visit,this);
        return input.maxFraction;
    }
};
struct Collision {b2ShapeId id;b2Vec2 point,normal;};
struct Solver {
    Filter filter;
    std::vector<b2CollisionPlane> planes;
    std::vector<Collision> contacts;
    b2Vec2 origin{};
    bool collect=false,exhausted=false;
    const b2Capsule* capsule=nullptr;
    static bool visit(b2ShapeId id,void* context){
        auto& x=*static_cast<Solver*>(context);
        if(!x.filter.accepts(id))return true;
        const auto plane=psCore2DMoverOverlap(id,x.origin,x.capsule);
        if(!plane.hit)return true;
        if(x.planes.size()>=16384||x.contacts.size()>=65536){x.exhausted=true;return false;}
        if(b2LengthSquared(plane.plane.normal)>.99f)x.planes.push_back({plane.plane,FLT_MAX,0,true});
        if(x.collect)x.contacts.push_back({id,plane.point,plane.plane.normal});
        return true;
    }
};
int move(b2WorldId id,Input& r,Output& w){
    const auto frame=r.frame();
    const b2Capsule mover{b2RotateVector(frame.q,r.point()),b2RotateVector(frame.q,r.point()),r.real(0)};
    const auto target=r.point();
    auto velocity=r.point();
    Solver solver;
    Sweep sweep;
    solver.filter.read(r);
    sweep.filter.read(r);
    const auto count=r.word();
    const auto tolerance=r.real(0);
    solver.collect=r.flag();
    if(!r.done()||count>1024||mover.radius<=.01f*b2GetLengthUnitsPerMeter())return invalid;
    solver.capsule=&mover;
    sweep.collect=solver.collect;
    const b2Vec2 pad={mover.radius,mover.radius};
    const b2AABB query={b2Sub(b2Min(mover.center1,mover.center2),pad),b2Add(b2Max(mover.center1,mover.center2),pad)};
    auto position=frame.p;
    for(unsigned i=0;i<count;++i){
        solver.origin=sweep.origin=position;
        solver.planes.clear();
        b2World_OverlapAABB(id,position,query,solver.filter.query,Solver::visit,&solver);
        if(solver.exhausted)return capacity;
        const int n=static_cast<int>(solver.planes.size());
        const auto correction=b2SolvePlanes(b2Sub(target,position),solver.planes.data(),n);
        velocity=b2ClipVector(velocity,solver.planes.data(),n);
        const auto travel=b2MulSV(sweep.advance(id,mover,correction.delta),correction.delta);
        if(sweep.collect&&B2_IS_NON_NULL(sweep.shape))solver.contacts.push_back({sweep.shape,sweep.point,sweep.normal});
        position=b2Add(position,travel);
        if(b2LengthSquared(travel)<=tolerance*tolerance)break;
    }
    w.point(position);w.point(velocity);
    for(const auto& c:solver.contacts){w.shape(c.id);w.point(c.point);w.point(c.normal);}
    return w.count;
}
}
