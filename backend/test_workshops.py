"""V5.0 isolated workshop state, snapshot, submission, consent and projector tests."""
import os,tempfile,secrets
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(TEST_DB="sqlite:///"+tmp+"/test.sqlite",SESSION_SECRET=secrets.token_urlsafe(),
                      ADMIN_PASSWORD="test",PUBLIC_URL="http://testserver")
    from main import app
    slug="quality-school"
    admin="/api/admin/workshop/"+slug
    public="/api/workshop/"+slug
    audience="/api/audience/"+slug
    project="/api/presentation/"+slug
    with TestClient(app,headers={"X-Event":"1"}) as c:
        assert c.get(public).json()["run"] is None
        assert c.get(audience).json()["workshop"] is None
        assert c.get(admin).status_code==401
        assert c.post(admin,json=dict(revision=0,action="open")).status_code==401
        assert c.post("/api/login",json={"password":"test"}).is_success
        initial=c.get(admin).json()
        draft=initial["draft"]
        assert len(draft["forms"])==3 and all(len(f["questions"])==5 for f in draft["forms"])
        assert draft["duration_minutes"]==8 and initial["active"] is None
        bad=dict(draft,forms=[draft["forms"][0]]*3)
        assert c.post(admin,json=dict(revision=0,action="save",draft=bad)).status_code==422
        assert c.post(admin,json=dict(revision=0,action="save",draft=draft)).is_success
        assert c.post(admin,json=dict(revision=0,action="open")).status_code==409
        r=c.post(admin,json=dict(revision=1,action="open"));assert r.is_success,r.text
        uid=r.json()["active"]["id"]
        assert c.post(admin,json=dict(revision=2,action="open")).status_code==409
        live=c.get(public).json()["run"]
        assert live["id"]==uid and live["config"]==draft
        assert c.get(audience).json()["workshop"]["id"]==uid
        assert c.get(audience).json()["registration_open"] is True
        def submission(role,consent=False):
            f=next(f for f in draft["forms"] if f["role"]==role)
            answers={q["id"]:q["options"][0] if q["type"]=="radio" else "=PRIVATE_ANSWER" for q in f["questions"]}
            return dict(device=secrets.token_hex(16),role=role,answers=answers,consent=consent,
                        name="PRIVATE_NAME" if consent else "",mobile="۰۹۱۲۳۴۵۶۷۸۹" if consent else "")
        path=public+"/"+uid+"/submit"
        s=submission("individual")
        assert c.post(path,json={**s,"answers":{}}).status_code==422
        assert c.post(path,json={**s,"answers":{**s["answers"],"foreign":"invalid"}}).status_code==422
        assert c.post(path,json={**s,"name":"no consent"}).status_code==422
        assert c.post(path,json=s).is_success
        assert c.post(path,json=s).is_success
        mismatch={**s,"answers":{**s["answers"],"current-role":"changed"}}
        assert c.post(path,json=mismatch).status_code==409
        b=submission("organization",True)
        assert c.post(path,json={**b,"mobile":"bad"}).status_code==422
        assert c.post(path,json=b).is_success
        assert c.post(path,json=submission("teacher")).is_success
        results=c.get(admin+"/run/"+uid).json()
        assert results["total"]==3 and results["counts"]["follow_up"]==1
        assert results["counts"]["roles"]=={"individual":1,"organization":1,"teacher":1}
        assert all("device" not in row for row in results["rows"])
        follow=c.get(admin+"/run/"+uid+"?role=organization&follow=yes").json()
        assert follow["total"]==1 and follow["rows"][0]["contact"]["mobile"]=="09123456789"
        csv_data=c.get(admin+"/run/"+uid+"/csv?follow=no")
        assert csv_data.status_code==200 and "'=PRIVATE_ANSWER" in csv_data.text and "PRIVATE_NAME" not in csv_data.text
        display=c.post("/api/admin/presentation/"+slug,json=dict(revision=0,mode="workshop"))
        assert display.is_success,display.text
        shown=c.get(project).json()
        assert shown["content"]["counts"]=={"individual":1,"organization":1,"teacher":1}
        assert "PRIVATE" not in str(shown) and "PRIVATE" not in c.get(public).text and "PRIVATE" not in c.get(audience).text
        # Draft changes must not affect active or historical questions.
        draft["forms"][0]["questions"][0]["title"]="عنوان جدید برای نوبت بعد"
        assert c.post(admin,json=dict(revision=2,action="save",draft=draft)).is_success
        assert c.get(public).json()["run"]["config"]["forms"][0]["questions"][0]["title"]!="عنوان جدید برای نوبت بعد"
        assert c.post(admin,json=dict(revision=3,action="close")).is_success
        assert c.get(public).json()["run"] is None and c.get(audience).json()["workshop"] is None
        assert c.get(project).json()["content"]["workshop"] is None
        assert c.post(path,json=s).is_success  # idempotent retry even when closed
        assert c.post(path,json=submission("individual")).status_code==409
        n=c.post(admin,json=dict(revision=4,action="open"));assert n.is_success,n.text
        assert n.json()["active"]["id"]!=uid
        assert c.get(public).json()["run"]["config"]["forms"][0]["questions"][0]["title"]=="عنوان جدید برای نوبت بعد"
        assert c.get(admin+"/run/"+uid).json()["total"]==3
        assert c.post("/api/admin/events",json={"slug":"other-event","title":"Other"}).is_success
        assert c.get("/api/admin/workshop/other-event/run/"+uid).status_code==404
        assert c.post("/api/workshop/other-event/"+uid+"/submit",json=s).status_code==404
        assert c.post("/api/logout",json={}).is_success
        assert c.get(admin+"/run/"+uid).status_code==401
        assert c.get(admin+"/run/"+uid+"/csv").status_code==401
print("WORKSHOP PASS: three templates, editing snapshots, independent runs, validation, consent, retry, private CSV, aggregate projector, isolation")
