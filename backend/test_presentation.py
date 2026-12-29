"""Isolated test: no actual MySQL data is used."""
import os,tempfile,secrets
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(TEST_DB="sqlite:///"+tmp+"/test.sqlite",SESSION_SECRET=secrets.token_urlsafe(),
                      ADMIN_PASSWORD="test",PUBLIC_URL="http://testserver")
    from main import app
    slug="quality-school"
    admin="/api/admin/presentation/"+slug
    public="/api/presentation/"+slug
    with TestClient(app,headers={"X-Event":"1"}) as c:
        assert c.get(admin).status_code==401
        assert c.post(admin,json=dict(revision=0,mode="blank")).status_code==401
        assert c.get(public).json()["mode"]=="welcome"
        assert c.get(public+"/qr/live").content.startswith(b"\x89PNG")
        assert c.get("/api/presentation/unknown").status_code==404
        assert c.post("/api/login",json={"password":"test"}).is_success
        control="/api/admin/control/"+slug+"/"
        r=c.post(control+"save",json=dict(revision=0,stages=[dict(id="demo",title="عنوان عمومی",planned="09:00",minutes=10,owner="PRIVATE_OWNER",note="PRIVATE_NOTE",resource="/PRIVATE_RESOURCE")]))
        assert r.is_success,r.text
        assert c.post(control+"start",json=dict(revision=1,stage_id="demo")).is_success
        def display(rev,mode,run_id="",status=200):
            r=c.post(admin,json=dict(revision=rev,mode=mode,run_id=run_id)); assert r.status_code==status,r.text
        assert c.get(public).json()["mode"]=="stage"
        display(1,"timer")
        body=c.get(public).json();assert body["content"]["stage"]["title"]=="عنوان عمومی" and "PRIVATE" not in str(body)
        display(0,"agenda",status=409)
        display(2,"agenda");assert "PRIVATE" not in c.get(public).text
        def run(q):
            design=dict(start="شروع",roleTitle="نقش",roles=[],end="پایان",submit="ثبت",intro=False,questions=[q])
            r=c.post("/api/admin/studio/"+slug+"/open?mode=live&qid=q",json=design)
            assert r.is_success,r.text
            return r.json()
        free=run(dict(id="q",title="متن",type="long"))
        assert c.post("/api/respond/"+free,json=dict(device=secrets.token_hex(16),answers={"q":"SECRET_RESPONSE"})).is_success
        display(3,"results",free,422)
        rid=run(dict(id="q",title="رنگ",type="radio",options=["آبی","سبز"]))
        for value in ["آبی","آبی","سبز"]:
            assert c.post("/api/respond/"+rid,json=dict(device=secrets.token_hex(16),answers={"q":value})).is_success
        display(3,"poll");body=c.get(public).json();assert body["content"]["question"]["title"]=="رنگ" and "results" not in body["content"]
        display(4,"results",rid);body=c.get(public).json()
        assert body["content"]["total"]==3 and body["content"]["results"]==[dict(label="آبی",count=2),dict(label="سبز",count=1)]
        assert "SECRET_RESPONSE" not in str(body) and "device" not in str(body)
        display(5,"qr_register");assert c.get(public).json()["content"]["url"]=="http://testserver/join/quality-school"
        display(6,"blank");assert c.get(public).json()["content"]=={}
        c.post("/api/logout",json={})
        assert c.get(admin).status_code==401
        assert c.get(public).json()["mode"]=="blank"
print("PRESENTATION PASS: authenticated controls, independent public display, aggregate results, private fields excluded, QR")
