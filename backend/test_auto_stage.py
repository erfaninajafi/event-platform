"""Isolated deadline, pause/resume and projector-mode regression."""
import os,tempfile,secrets,time
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(TEST_DB="sqlite:///"+tmp+"/test.sqlite",SESSION_SECRET=secrets.token_urlsafe(),
                      ADMIN_PASSWORD="test",PUBLIC_URL="http://testserver",STAGE_MEDIA_DIR=tmp+"/media")
    from main import app,engine,meta,events
    from event_control import advance_due
    import event_control
    slug="quality-school"
    base="/api/admin/control/"+slug
    public="/api/presentation/"+slug
    admin="/api/admin/presentation/"+slug
    original=event_control.now_seconds
    clock=[int(time.time())]
    event_control.now_seconds=lambda:clock[0]
    try:
        with TestClient(app,headers={"X-Event":"1"}) as c:
            assert c.post("/api/login",json={"password":"test"}).is_success
            stages=[dict(id="a",title="First",planned="09:00",minutes=1),dict(id="b",title="Second",planned="09:01",minutes=1)]
            def post(action,**body):
                current=c.get(base).json()
                r=c.post(base+"/"+action,json=dict(revision=current["revision"],**body))
                assert r.is_success,r.text
                return r.json()
            def state():return c.get(base).json()
            def screen():return c.get(public).json()
            post("save",stages=stages);first=post("start",stage_id="a")
            assert screen()["content"]["stage"]["title"]=="First"
            clock[0]+=20
            paused=post("break")
            assert paused["break_started_at"]==clock[0]
            assert screen()["mode"]=="break"
            display=c.get(admin).json()["state"]
            assert c.post(admin,json=dict(revision=display["revision"],mode="qr_register")).is_success
            assert screen()["mode"]=="qr_register"
            clock[0]+=400
            assert advance_due(engine,meta,events)==0
            assert state()["active_id"]=="a"
            assert screen()["mode"]=="qr_register"
            resumed=post("resume")
            assert resumed["paused_seconds"]==400 and resumed["break_started_at"] is None
            assert screen()["mode"]=="stage" and screen()["content"]["paused_seconds"]==400
            clock[0]+=39
            assert advance_due(engine,meta,events)==0
            clock[0]+=1
            # The life-cycle task may already have advanced the row. Either path must advance exactly once.
            deadline=time.monotonic()+5
            while state()["active_id"]=="a" and time.monotonic()<deadline:time.sleep(.1)
            assert state()["active_id"]=="b"
            assert screen()["content"]["stage"]["title"]=="Second" and screen()["content"]["media"] is None
            history=state()["history"]
            assert len(history)==1 and history[0]["paused_seconds"]==400
            assert history[0]["ended_at"]-history[0]["started_at"]-history[0]["paused_seconds"]==60
            assert advance_due(engine,meta,events)==0
            clock[0]+=60
            deadline=time.monotonic()+5
            while state()["active_id"] is not None and time.monotonic()<deadline:time.sleep(.1)
            assert state()["active_id"] is None and len(state()["history"])==2
            assert screen()["content"]["stage"] is None
            assert advance_due(engine,meta,events)==0
            post("break");assert screen()["mode"]=="break"
            post("resume");assert screen()["mode"]=="stage"
    finally:
        event_control.now_seconds=original
print("AUTO STAGE PASS: scheduler, pause time excluded, manual display during break, resume, auto-next, last-stage stop")
