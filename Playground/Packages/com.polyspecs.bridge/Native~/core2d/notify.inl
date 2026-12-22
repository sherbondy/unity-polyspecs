// Synchronize managed filter / pre-solve decisions with this exact pair
// before the solver advances. No callbacks cross a thread or a step.
struct ContactDelivery {
    ContactSink* sink;
    bool fault=false;
    std::array<uint8_t,48*4> packet{};
    Output start(unsigned kind,b2ShapeId a,b2ShapeId b){
        Output out{packet};out.word(kind);out.shape(a);out.shape(b);
        return out;
    }
    int notify(){
        if(fault)return -1;
        const int status=sink->invoke(sink->context,packet);
        if(status<0)fault=true;
        return status;
    }
    static bool filter(b2ShapeId a,b2ShapeId b,void* data){
        auto& d=*static_cast<ContactDelivery*>(data);
        d.start(0,a,b);
        return d.notify()!=0;
    }
    static bool continuous(b2ShapeId a,b2ShapeId b,b2Pos point,b2Vec2 normal,void* data){
        auto& d=*static_cast<ContactDelivery*>(data);
        auto out=d.start(2,a,b);
        out.point(b2ToVec2(point));out.point(normal);
        return d.notify()!=0;
    }
    static void solve(b2ShapeId a,b2ShapeId b,b2Manifold* manifold,void* data){
        auto& d=*static_cast<ContactDelivery*>(data);
        auto out=d.start(1,a,b);
        emitManifold(out,a,b,*manifold);
        auto status=d.notify();
        if(status<0)return;
        if(status==0){manifold->pointCount=0;return;}
        // Validate the complete edited manifold before applying any field.
        // An untouched point keeps its exact solver-relative anchors.
        Input r{std::span<const uint8_t>(d.packet).subspan(20)};
        auto changed=*manifold;
        auto normal=r.point();r.real();
        unsigned n=r.word();
        if(n>2||!r.good||(n&&std::abs(b2LengthSquared(normal)-1.f)>.001f)){d.fault=true;return;}
        changed.normal=normal;changed.pointCount=int(n);
        auto offsetA=b2SubPos(b2Body_GetWorldCenter(b2Shape_GetBody(a)),b2Body_GetPosition(b2Shape_GetBody(a)));
        auto offsetB=b2SubPos(b2Body_GetWorldCenter(b2Shape_GetBody(b)),b2Body_GetPosition(b2Shape_GetBody(b)));
        for(unsigned i=0;i<n;++i){
            auto& p=changed.points[i];
            auto x=r.point(),y=r.point();
            r.point();r.point();
            auto sep=r.real(),imp=r.real(),side=r.real();
            r.real();r.real();r.real();
            auto id=r.word();r.flag();
            if(!r.good||id>65535){d.fault=true;return;}
            // Reordering two points also moves the internal warm-start data.
            for(int k=0;k<manifold->pointCount;k++)if(manifold->points[k].id==id)p=manifold->points[k];
            auto update=[](b2Vec2 local,b2Vec2 offset,b2Vec2 original,b2BodyId body){
                auto recorded=b2SubPos(b2OffsetPos(b2Body_GetWorldCenter(body),original),b2Body_GetPosition(body));
                return local.x==recorded.x&&local.y==recorded.y?original:b2Sub(local,offset);
            };
            p.anchorA=update(x,offsetA,p.anchorA,b2Shape_GetBody(a));
            p.anchorB=update(y,offsetB,p.anchorB,b2Shape_GetBody(b));
            p.separation=sep;p.normalImpulse=imp;p.tangentImpulse=side;p.id=uint16_t(id);
        }
        *manifold=changed;
    }
};

// The callback may read a live shape and its body. Disallow mutating
// commands, recursion and traversal of broadphase data being updated.
bool duringSolve(Op op){
    if(op>=Op::MathAtan2&&op<=Op::TransformInverseMultiplyTransform)return true;
    if(op>=Op::GeometryMass&&op<=Op::TimeOfImpact)return true;
    switch(op){
        case Op::WorldLimit:case Op::BodyPose:case Op::BodyMass:case Op::BodyInfo:
        case Op::ReadForces:case Op::WorldVector:case Op::LocalVector:
        case Op::LocalPoint:case Op::WorldPoint:case Op::LocalVelocity:case Op::WorldVelocity:
        case Op::ShapeInfo:case Op::ShapeMass:case Op::ShapeGeometry:case Op::ShapeMeasures:
        case Op::ShapeProjection:case Op::TestPoint:case Op::ClosestPoint:
        case Op::PolygonHull:case Op::CheckedHull:return true;
        default:return false;
    }
}
