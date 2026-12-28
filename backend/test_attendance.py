"""Isolated reception and self-report acceptance tests."""
import os,tempfile,secrets
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(TEST_DB="sqlite:///"+tmp+"/test.sqlite",SESSION_SECRET=secrets.token_urlsafe(),
                      ADMIN_PASSWORD="test",PUBLIC_URL="http://testserver")
    from main import app
    slug="quality-school"
    admin="/api/admin/attendance/"+slug
    public="/api/attendance/"+slug
    join="/api/audience/"+slug
    person=dict(name="PRIVATE",mobile="۰۹۱۲۳۴۵۶۷۸۹",role="individual",organization="PRIVATE ORG",interest="individual")
    with TestClient(app,headers={"X-Event":"1"}) as c:
        assert c.get(public).json()=={"open":False}
        assert c.get(join).json()["attendance_open"] is False
        assert c.get(admin).status_code==401
        assert c.post(public+"/checkin",json={**person,"consent":True}).status_code==409
        assert c.post(admin+"/gate",json=dict(revision=0,open=True)).status_code==401
        assert c.post("/api/login",json={"password":"test"}).is_success
        assert c.post(admin+"/add",json={**person,"confirm":False}).is_success
        r=c.get(admin).json()["items"][0];uid=r["id"]
        assert r["mobile"]=="09123456789" and r["status"]=="invited"
        assert c.post(admin+"/add",json={**person,"mobile":"+989123456789"}).status_code==409
        assert c.post(admin+"/gate",json=dict(revision=0,open=True)).is_success
        assert c.post(admin+"/gate",json=dict(revision=0,open=False)).status_code==409
        assert c.get(join).json()["attendance_open"] is True
        assert c.post(public+"/checkin",json={**person,"consent":False}).status_code==422
        assert c.post(public+"/checkin",json={**person,"mobile":"123","consent":True}).status_code==422
        incoming={**person,"name":"FORGED","mobile":"00989123456789","consent":True}
        assert c.post(public+"/checkin",json=incoming).json()=={"accepted":True}
        assert c.post(public+"/checkin",json=incoming).json()=={"accepted":True}
        r=c.get(admin).json()["items"][0]
        assert r["name"]=="PRIVATE" and r["status"]=="reported" and r["revision"]==1
        assert "PRIVATE" not in c.get(public).text and "PRIVATE" not in c.get(join).text
        assert "PRIVATE" not in c.get("/api/presentation/"+slug).text
        assert c.post(admin+"/"+uid+"/action",json=dict(revision=0,action="confirm")).status_code==409
        assert c.post(admin+"/"+uid+"/action",json=dict(revision=1,action="confirm")).is_success
        d=c.get(admin).json()
        assert d["counts"]["confirmed"]==1 and d["confirmed_roles"]["individual"]==1
        assert c.post(admin+"/"+uid+"/action",json=dict(revision=2,action="delete")).status_code==409
        assert c.post(admin+"/"+uid+"/action",json=dict(revision=2,action="undo")).is_success
        assert c.get(admin).json()["items"][0]["status"]=="reported"
        text="name,mobile,role,organization,interest\n=CSV,09123456780,teacher,,teaching\nDuplicate,09123456789,individual,,unspecified\n"
        assert c.post(admin+"/import",json=dict(csv_text=text,preview=True)).json()==dict(preview=True,new=1,existing=1,total=2)
        assert len(c.get(admin).json()["items"])==1
        assert c.post(admin+"/import",json=dict(csv_text=text,preview=False)).json()["new"]==1
        assert c.post(admin+"/import",json=dict(csv_text=text,preview=False)).json()["new"]==0
        assert c.post(admin+"/import",json=dict(csv_text=text+"Bad,invalid,teacher,,other\n",preview=False)).status_code==422
        assert len(c.get(admin).json()["items"])==2
        assert "'=CSV" in c.get(admin+"/csv?state=invited").text
        assert "PRIVATE" not in c.get(admin+"/csv?state=invited").text
        assert c.post(admin+"/gate",json=dict(revision=1,open=False)).is_success
        assert c.get(join).json()["attendance_open"] is False
        assert c.post(public+"/checkin",json={**person,"consent":True}).status_code==409
        assert c.post("/api/admin/events",json={"slug":"other-event","title":"Other"}).is_success
        assert c.get("/api/admin/attendance/other-event").json()["items"]==[]
        assert c.post("/api/admin/attendance/other-event/"+uid+"/action",json=dict(revision=3,action="confirm")).status_code==404
        assert c.post(admin+"/"+uid+"/edit",json={**person,"name":"Updated","revision":3}).is_success
        assert c.post(admin+"/"+uid+"/action",json=dict(revision=4,action="delete")).is_success
        assert c.post("/api/logout",json={}).is_success
        assert c.get(admin+"/csv").status_code==401
        assert c.get(public).json()=={"open":False}
print("ATTENDANCE PASS: gate, consent, mobile normalization, deduplication, separate confirmation, CSV preview/import/export, private records, revision, isolation")
