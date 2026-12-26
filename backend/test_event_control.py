"""Isolated API regression for the run-of-show; never uses live MySQL."""
import os
import tempfile
import secrets
from fastapi.testclient import TestClient

with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(TEST_DB="sqlite:///"+tmp+"/test.sqlite", SESSION_SECRET=secrets.token_urlsafe(),
                      ADMIN_PASSWORD="test", PUBLIC_URL="http://testserver")
    from main import app
    base = "/api/admin/control/quality-school"
    with TestClient(app, headers={"X-Event":"1"}) as c:
        assert c.get(base).status_code == 401
        assert c.post(base+"/save", json={"revision":0,"stages":[]}).status_code == 401
        assert c.post("/api/login", json={"password":"test"}).is_success
        assert c.get("/api/admin/control/missing").status_code == 404
        assert c.get(base).json()["stages"] == []
        assert c.get(base).json()["revision"] == 0
        stages = [
            dict(id="opening",title="افتتاحیه",planned="09:00",minutes=7),
            dict(id="talk",title="ارائه",planned="09:07",minutes=15),
        ]
        def post(action, body, expected=200):
            r=c.post(base+"/"+action,json=body)
            assert r.status_code==expected,(r.status_code,r.text)
            return r.json()
        post("save",dict(revision=0,stages=[dict(stages[0],resource="javascript:alert(1)")]),422)
        post("save",dict(revision=0,stages=[stages[0],stages[0]]),422)
        saved=post("save",dict(revision=0,stages=stages))
        assert saved["revision"]==1 and len(saved["stages"])==2
        post("start",dict(revision=0,stage_id="opening"),409)
        post("start",dict(revision=1,stage_id="missing"),404)
        started=post("start",dict(revision=1,stage_id="opening"))
        assert started["active_id"]=="opening" and started["started_at"]>0
        post("save",dict(revision=2,stages=[stages[1]]),409)
        post("start",dict(revision=2,stage_id="opening"),409)
        next_stage=post("start",dict(revision=2,stage_id="talk"))
        assert next_stage["active_id"]=="talk" and next_stage["history"][0]["stage_id"]=="opening"
        assert c.get("/api/path/quality-school/live").json() is None
        ended=post("finish",dict(revision=3))
        assert ended["active_id"] is None and len(ended["history"])==2
        assert c.get(base).json()["history"]==ended["history"]
        post("finish",dict(revision=4),409)
        post("save",dict(revision=4,stages=[]),409)
        c.post("/api/logout",json={})
        assert c.get(base).status_code==401
print("CONTROL PASS: private schedule, version guard, switching, timing history, validation, independent live polls")
