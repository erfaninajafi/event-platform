"""Isolated SQLite acceptance test for V5.1."""
import os,tempfile,secrets
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(TEST_DB="sqlite:///"+tmp+"/test.sqlite",SESSION_SECRET=secrets.token_urlsafe(),
                      ADMIN_PASSWORD="test",PUBLIC_URL="http://testserver")
    from main import app
    slug="quality-school"
    admin="/api/admin/evaluation/"+slug
    public="/api/evaluation/"+slug
    join="/api/audience/"+slug
    with TestClient(app,headers={"X-Event":"1"}) as c:
        assert c.get(public).json()["run"] is None
        assert c.get(join).json()["evaluation"] is None
        assert c.get(admin).status_code==401
        assert c.post(admin,json=dict(action="open",revision=0)).status_code==401
        assert c.post("/api/login",json={"password":"test"}).is_success
        assert c.post(admin,json=dict(action="open",revision=0)).is_success
        assert c.post(admin,json=dict(action="open",revision=0)).status_code==409
        run=c.get(public).json()["run"]
        uid=run["id"];path=public+"/"+uid+"/submit";res=admin+"/run/"+uid
        assert c.get(join).json()["evaluation"]["id"]==uid
        assert "ratings" not in str(c.get(join).json())
        ratings={k:4 for k in run["config"]["metrics"]}
        body=dict(device=secrets.token_hex(16),role="individual",ratings=ratings,benefit="=PRIVATE",improvement="test")
        assert c.post(path,json={**body,"ratings":{}}).status_code==422
        assert c.post(path,json={**body,"ratings":{**ratings,"scientific":6}}).status_code==422
        assert c.post(path,json={**body,"ratings":{**ratings,"scientific":True}}).status_code==422
        assert c.post(path,json={**body,"mobile":"123"}).status_code==422
        assert c.post(path,json=body).is_success
        assert c.post(path,json=body).is_success
        assert c.post(path,json={**body,"benefit":"changed"}).status_code==409
        other=dict(device=secrets.token_hex(16),ratings={k:2 for k in ratings})
        assert c.post(path,json=other).is_success
        result=c.get(res).json();assert result["total"]==2
        assert result["stats"]["scientific"]==dict(distribution=[0,1,0,1,0],average=3.0)
        assert all("device" not in r for r in result["rows"])
        assert c.get(res+"?role=individual").json()["total"]==1
        assert "'=PRIVATE" in c.get(res+"/csv").text
        assert "PRIVATE" not in c.get(public).text and "PRIVATE" not in c.get(join).text
        assert "PRIVATE" not in c.get("/api/presentation/"+slug).text
        assert c.post(admin,json=dict(action="close",revision=1)).is_success
        assert c.get(public).json()["run"] is None and c.get(join).json()["evaluation"] is None
        assert c.post(path,json=body).is_success
        assert c.post(path,json={**body,"device":secrets.token_hex(16)}).status_code==409
        assert c.post(admin,json=dict(action="open",revision=2)).is_success
        assert c.get(public).json()["run"]["id"]!=uid
        assert c.get(res).json()["total"]==2
        assert c.post("/api/admin/events",json={"slug":"other-event","title":"Other"}).is_success
        assert c.get("/api/admin/evaluation/other-event/run/"+uid).status_code==404
        assert c.post("/api/evaluation/other-event/"+uid+"/submit",json=body).status_code==404
        assert c.post("/api/logout",json={}).is_success
        assert c.get(res).status_code==401 and c.get(res+"/csv").status_code==401
print("EVALUATION PASS: independent rounds, strict ratings, anonymous responses, aggregate metrics, filters, CSV, privacy, history, isolation")
