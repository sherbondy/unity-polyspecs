// Work in the frame of the surface with y <= 0 below the waterline.
// Integrate area and first moments of the clipped boundary. Closing edges
// along y = 0 contribute nothing, so circles and capsule ends remain arcs.
namespace fluid {
struct Section {
    double area=0,x=0,y=0;
    void edge(b2Vec2 a,b2Vec2 b){
        if(a.y>=0&&b.y>=0)return;
        if(a.y>0)a={a.x+(b.x-a.x)*a.y/(a.y-b.y),0};
        if(b.y>0)b={b.x+(a.x-b.x)*b.y/(b.y-a.y),0};
        const double weight=double(a.x-b.x)/6.0;
        area+=weight*3.0*(a.y+b.y);
        x+=weight*(a.x*(2.0*a.y+b.y)+b.x*(2.0*b.y+a.y));
        y+=weight*(double(a.y)*a.y+double(a.y)*b.y+double(b.y)*b.y);
    }
    void arc(b2Vec2 c,double r,double lo,double hi){
        if(r<=0||c.y>=r)return;
        constexpr double pi=3.14159265358979323846;
        const double limit=c.y<=-r?pi/2:std::asin(-c.y/r);
        for(int turn=-1;turn<=1;++turn){
            const double a=std::max(lo,pi-limit+turn*2*pi),b=std::min(hi,2*pi+limit+turn*2*pi);
            if(b<=a)continue;
            const double sa=std::sin(a),sb=std::sin(b),ca=std::cos(a),cb=std::cos(b);
            const double s1=ca-cb,s2=(b-a+sa*ca-sb*cb)/2,s3=s1+(cb*cb*cb-ca*ca*ca)/3;
            const double part=r*(c.y*s1+r*s2);
            area+=part;
            x+=c.x*part+r*r*(c.y*(sb*sb-sa*sa)/2+r*(sb*sb*sb-sa*sa*sa)/3);
            y+=.5*r*(double(c.y)*c.y*s1+2*c.y*r*s2+r*r*s3);
        }
    }
    void capsule(b2Vec2 a,b2Vec2 b,float r){
        constexpr double pi=3.14159265358979323846;
        const b2Vec2 d=b2Sub(b,a);
        if(b2LengthSquared(d)<1e-16f){arc(a,r,0,2*pi);return;}
        // The player weights a disc at each capsule endpoint by one half.
        // A pair of clipped semicircles displaces a different centroid on
        // tilted capsules, even in the case where both areas agree.
        b2Vec2 offset=b2MulSV(r,b2RightPerp(b2Normalize(d)));
        edge(b2Add(a,offset),b2Add(b,offset));
        edge(b2Add(b,offset),b2Sub(b,offset));
        edge(b2Sub(b,offset),b2Sub(a,offset));
        edge(b2Sub(a,offset),b2Add(a,offset));
        Section ends;ends.arc(a,r,0,2*pi);ends.arc(b,r,0,2*pi);
        area+=ends.area*.5;x+=ends.x*.5;y+=ends.y*.5;
    }
};

struct Surface {
    b2Vec2 point,normal,flow;
    float density,linear,angular,delta;
    void apply(b2ShapeId shape,b2BodyId body) const {
        const auto center=b2Body_GetWorldCenter(body);
        const auto tangent=b2RightPerp(normal);
        const auto local=[&](b2Vec2 p){
            const auto at=b2Body_GetWorldPoint(body,p);
            return b2Vec2{b2Dot(tangent,b2Sub(at,center)),b2Dot(normal,b2Sub(at,point))};
        };
        Section part;
        switch(b2Shape_GetType(shape)){
            case b2_circleShape:{
                const auto a=b2Shape_GetCircle(shape);
                auto c=local(a.center);
                part.capsule(c,c,a.radius);break;
            }
            case b2_capsuleShape:{
                const auto a=b2Shape_GetCapsule(shape);
                part.capsule(local(a.center1),local(a.center2),a.radius);break;
            }
            case b2_polygonShape:{
                const auto a=b2Shape_GetPolygon(shape);
                // Use the same rounded-vertex convention as b2ComputePolygonMass.
                auto vertex=[&](int i){
                    b2Vec2 p=a.vertices[i];
                    if(a.radius>0){
                        auto n=b2Normalize(b2Add(a.normals[i],a.normals[(i+a.count-1)%a.count]));
                        p=b2MulAdd(p,1.412f*a.radius,n);
                    }
                    return local(p);
                };
                auto last=vertex(a.count-1);
                for(int i=0;i<a.count;++i){
                    auto p=vertex(i);part.edge(last,p);last=p;
                }
                break;
            }
            default:return;
        }
        if(!(part.area>1e-10))return;
        const float area=static_cast<float>(part.area);
        const float offset=static_cast<float>(part.y/part.area)-b2Dot(normal,b2Sub(center,point));
        auto centroid=b2MulAdd(b2MulAdd(center,static_cast<float>(part.x/part.area),tangent),offset,normal);
        const auto gravity=b2World_GetGravity(b2Body_GetWorld(body));
        const auto lift=b2MulSub(flow,density*b2Body_GetGravityScale(body),gravity);
        const auto drift=b2Sub(flow,b2Body_GetLinearVelocity(body));
        const auto force=b2MulSV(area,lift);
        const auto damp=b2MulSV(std::min(area*linear,b2Body_GetMass(body)/delta),drift);
        const auto torque=-std::min(area*angular,b2Body_GetRotationalInertia(body)/delta)*b2Body_GetAngularVelocity(body);
        if(!b2IsValidVec2(force)||!b2IsValidVec2(damp)||!std::isfinite(torque))return;
        b2Body_ApplyForce(body,force,centroid,true);
        b2Body_ApplyForceToCenter(body,damp,true);
        b2Body_ApplyTorque(body,torque,true);
    }
};

int run(Op op,Input& r,const Slots& live){
    const auto mask=r.wide();
    const bool triggers=r.flag();
    Surface water{};
    b2Vec2 wind{};
    float drag=0,lift=0;
    if(op==Op::WindShapes){
        wind=r.point();drag=r.real(0);lift=r.real(0);
    }else{
        water.point=r.point();
        water.normal=b2Normalize(r.point());
        water.flow=r.point();
        water.density=r.positive();water.linear=r.real(0);water.angular=r.real(0);
        water.delta=r.positive();
        if(b2LengthSquared(water.normal)<.99f)return invalid;
    }
    const auto count=r.word();
    if(!r.good||count>1048576)return invalid;
    Input ids=r;
    for(uint32_t i=0;i<count;++i){
        const auto shape=b2LoadShapeId(r.wide());
        if(!r.good||shape.index1<1||shape.world0>=live.size()||!live[shape.world0]||!b2Shape_IsValid(shape))return stale;
    }
    if(!r.done())return malformed;
    for(uint32_t i=0;i<count;++i){
        const auto shape=b2LoadShapeId(ids.wide());
        if((b2Shape_GetFilter(shape).categoryBits&mask)==0||(!triggers&&b2Shape_IsSensor(shape)))continue;
        const auto body=b2Shape_GetBody(shape);
        if(b2Body_GetType(body)!=b2_dynamicBody||!b2Body_IsEnabled(body))continue;
        if(op==Op::WindShapes)b2Shape_ApplyWind(shape,wind,drag,lift,true);
        else water.apply(shape,body);
    }
    return 0;
}
}
