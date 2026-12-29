"""V4.8: public portal reuses the active anonymous live round and registration state."""
import os,tempfile,secrets
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(TEST_DB="sqlite:///"+tmp+"/test.sqlite",SESSION_SECRET=secrets.token_urlsafe(),
                      ADMIN_PASSWORD="test",PUBLIC_URL="http://testserver")
    from main import app
    slug="quality-school"
    audience="/api/audience/"+slug
    projector="/api/presentation/"+slug
    admin="/api/admin/presentation/"+slug
    studio="/api/admin/studio/"+slug
    with TestClient(app,headers={"X-Event":"1"}) as c:
        initial=c.get(audience)
        assert initial.status_code==200 and initial.headers["Cache-Control"]=="no-store"
        assert initial.json()["registration_open"] is True and initial.json()["run"] is None
        assert set(initial.json())=={"event","registration_open","run","qa_open","workshop","evaluation","resources_available","attendance_open"}
        assert initial.json()["workshop"] is None
        assert initial.json()["evaluation"] is None
        assert initial.json()["resources_available"] is False
        assert initial.json()["attendance_open"] is False
        assert initial.json()["qa_open"] is False
        assert "endpoint" not in initial.json()["event"]
        assert c.get("/api/audience/unknown").status_code==404
        assert c.get(projector+"/qr/join").content.startswith(b"\x89PNG")
        assert c.get(projector+"/qr/live").content.startswith(b"\x89PNG")
        assert c.get(projector+"/qr/register").content.startswith(b"\x89PNG")
        canonical=c.get(projector+"/qr/join").content
        assert c.get(projector+"/qr/live").content==canonical
        assert c.get(projector+"/qr/register").content==canonical
        assert c.get("/api/presentation/unknown/qr/join").status_code==404
        assert c.post(admin,json=dict(revision=0,mode="qr_join")).status_code==401
        assert c.post("/api/login",json={"password":"test"}).is_success
        assert c.get("/api/admin/qr/"+slug).content==canonical
        assert c.get("/api/admin/qr/"+slug+"?live=true").content==canonical
        assert c.post(admin,json=dict(revision=0,mode="qr_join")).is_success
        display=c.get(projector).json()
        assert display["mode"]=="qr_join" and display["content"]["url"]=="http://testserver/join/"+slug
        assert display["content"]["qr"]==projector+"/qr/join"
        def opened(title):
            design=dict(start="شروع",roleTitle="نقش",roles=[],end="پایان",submit="ثبت",intro=False,
                        questions=[dict(id="q",title=title,type="radio",options=["بله","خیر"])])
            r=c.post(studio+"/open?mode=live&qid=q",json=design)
            assert r.is_success,r.text
            return r.json()
        rid=opened("پرسش اول")
        live=c.get(audience).json()["run"]
        assert live==c.get("/api/path/"+slug+"/live").json()
        assert live["id"]==rid and live["config"]["roles"]==[] and not live["config"]["intro"]
        assert c.post(admin,json=dict(revision=1,mode="poll")).is_success
        assert c.get(projector).json()["content"]["url"]=="http://testserver/join/"+slug
        assert c.post("/api/respond/"+rid,json=dict(device=secrets.token_hex(16),answers={"q":"بله"})).is_success
        assert "answers" not in c.get(audience).json()
        evt=c.get("/api/admin/events").json()[0]
        evt["active"]=False
        assert c.post("/api/admin/events",json=evt).is_success
        closed=c.get(audience).json()
        assert closed["registration_open"] is False and closed["run"]["id"]==rid
        next_id=opened("پرسش دوم")
        assert next_id!=rid and c.get(audience).json()["run"]["id"]==next_id
        assert c.post(studio+"/close?mode=live").is_success
        assert c.get(audience).json()["run"] is None
        assert c.get("/api/path/"+slug+"/live").json() is None
        assert c.post(admin,json=dict(revision=2,mode="qr_register")).is_success
        assert c.get(projector).json()["content"]["url"]=="http://testserver/join/"+slug
        assert c.get(projector).json()["content"]["qr"]==projector+"/qr/join"
        assert c.post(admin,json=dict(revision=3,mode="qr_live")).is_success
        assert c.get(projector).json()["content"]==dict(url="http://testserver/join/"+slug,qr=projector+"/qr/join")
        assert c.post("/api/logout",json={}).is_success
        assert c.get(audience).status_code==200
print("AUDIENCE PASS: shared QR, active live round, independent registration, legacy links, no private data")
