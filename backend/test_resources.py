"""V5.2 isolated resource publishing, downloads, quotas and privacy test."""
import os,tempfile,secrets
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(TEST_DB="sqlite:///"+tmp+"/test.sqlite",SESSION_SECRET=secrets.token_urlsafe(),
                      ADMIN_PASSWORD="test",PUBLIC_URL="http://testserver")
    from main import app
    import resources
    slug="quality-school"
    admin="/api/admin/resources/"+slug
    public="/api/resources/"+slug
    join="/api/audience/"+slug
    pdf=b"%PDF-1.4\n% test fixture\n%%EOF\n"
    with TestClient(app,headers={"X-Event":"1"}) as c:
        assert c.get(public).json()=={"items":[]}
        assert c.get(join).json()["resources_available"] is False
        assert c.get(admin).status_code==401
        assert c.post(admin+"/link",json=dict(title="private",url="https://example.org")).status_code==401
        assert c.post("/api/login",json={"password":"test"}).is_success
        for bad in ["http://example.org","javascript:alert(1)","https://user:pass@example.org","https://example.org:8080","https://a.com\\@b.com"]:
            assert c.post(admin+"/link",json=dict(title="bad",url=bad)).status_code==422
        def upload(blob=pdf,name="guide.pdf"):
            return c.post(admin+"/upload",data=dict(title="PRIVATE PDF",category="learning",order="20"),
                files={"file":(name,blob,"application/pdf")})
        assert upload(b"not pdf").status_code==422
        assert upload(pdf,"guide.exe").status_code==422
        old=resources.MAX_FILE;resources.MAX_FILE=4
        try:assert upload().status_code==413
        finally:resources.MAX_FILE=old
        r=upload();assert r.is_success,r.text
        doc=r.json();uid=doc["id"];a=admin+"/"+uid;p=public+"/"+uid
        assert doc["published"] is False and doc["size"]==len(pdf)
        assert c.get(p+"/download").status_code==404
        assert c.get(a+"/download").content==pdf
        assert "PRIVATE" not in c.get(public).text and c.get(join).json()["resources_available"] is False
        link=c.post(admin+"/link",json=dict(title="PRIVATE link",url="https://example.org/guide",order=10))
        assert link.is_success,link.text
        lid=link.json()["id"];la=admin+"/"+lid
        old=resources.MAX_ITEMS;resources.MAX_ITEMS=2
        try:assert c.post(admin+"/link",json=dict(title="quota",url="https://example.org")).status_code==409
        finally:resources.MAX_ITEMS=old
        assert c.post(a+"/action",json=dict(action="publish",revision=0)).is_success
        assert c.post(a+"/action",json=dict(action="hide",revision=0)).status_code==409
        assert c.get(join).json()["resources_available"] is True
        resp=c.get(p+"/download");assert resp.content==pdf and "attachment" in resp.headers["content-disposition"]
        assert resp.headers["content-type"]=="application/octet-stream"
        assert "revision" not in c.get(public).json()["items"][0]
        assert c.post(la+"/action",json=dict(action="publish",revision=0)).is_success
        assert [x["id"] for x in c.get(public).json()["items"]]==[lid,uid]
        assert c.post(a+"/action",json=dict(action="delete",revision=1)).status_code==409
        assert c.post(a+"/edit",json=dict(revision=1,title="Updated PDF",category="reports",order=30)).is_success
        assert c.post(a+"/action",json=dict(action="hide",revision=2)).is_success
        assert c.get(p+"/download").status_code==404
        assert c.post(a+"/action",json=dict(action="delete",revision=3)).is_success
        assert c.get(a+"/download").status_code==404
        assert c.post("/api/admin/events",json={"slug":"other-event","title":"Other"}).is_success
        assert c.get("/api/resources/other-event").json()=={"items":[]}
        assert c.post("/api/admin/resources/other-event/"+lid+"/action",json=dict(action="hide",revision=1)).status_code==404
        assert c.post(la+"/action",json=dict(action="hide",revision=1)).is_success
        assert not c.get(join).json()["resources_available"]
        assert c.post("/api/logout",json={}).is_success
        assert c.get(admin).status_code==401
        assert c.get(public).json()=={"items":[]}
print("RESOURCES PASS: PDF and HTTPS validation, limits, drafts, publishing, download authorization, ordering, revision, deletion, event isolation")
