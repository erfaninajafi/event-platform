"""Panel Q&A integration test in an isolated SQLite database."""
import os,tempfile,secrets
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(TEST_DB="sqlite:///"+tmp+"/test.sqlite",SESSION_SECRET=secrets.token_urlsafe(),
                      ADMIN_PASSWORD="test",PUBLIC_URL="http://testserver")
    from main import app
    slug="quality-school"
    audience="/api/audience/"+slug
    submit="/api/qa/"+slug
    admin="/api/admin/qa/"+slug
    presentation="/api/admin/presentation/"+slug
    public="/api/presentation/"+slug
    token=secrets.token_hex(16)
    def body(text,device=token):
        return dict(text=text,device=device,request_id=secrets.token_hex(16))
    with TestClient(app,headers={"X-Event":"1"}) as c:
        assert c.get(audience).json()["qa_open"] is False
        first=body("سؤال آزمایشی محرمانه")
        assert c.post(submit,json=first).status_code==409
        assert c.get(admin).status_code==401
        assert c.post(admin+"/settings",json=dict(revision=0,open=True)).status_code==401
        assert c.post("/api/login",json={"password":"test"}).is_success
        assert c.post(admin+"/settings",json=dict(revision=0,open=True)).is_success
        assert c.post(admin+"/settings",json=dict(revision=0,open=False)).status_code==409
        assert c.get(audience).json()["qa_open"] is True
        assert c.post(submit,json=first).json()=={"accepted":True}
        assert c.post(submit,json=first).json()=={"accepted":True}
        assert c.post(submit,json={**first,"text":"تغییر سؤال"}).status_code==409
        assert c.post(submit,json=body("   ")).status_code==422
        queue=c.get(admin).json()
        assert queue["counts"]["pending"]==1 and queue["total"]==1
        q=queue["questions"][0];qid=q["id"]
        assert "device" not in q and "request_id" not in q
        assert first["text"] not in c.get(audience).text and first["text"] not in c.get(public).text
        def display(rev,uid,expected):
            r=c.post(presentation,json=dict(revision=rev,mode="panel_question",question_id=uid))
            assert r.status_code==expected,r.text
        display(0,qid,422)
        def moderate(uid,rev,action,expected=200):
            r=c.post(admin+"/question/"+uid,json=dict(revision=rev,action=action))
            assert r.status_code==expected,r.text
        moderate(qid,0,"answer",422)
        moderate(qid,0,"prioritize")
        moderate(qid,0,"approve",409)
        moderate(qid,1,"approve")
        assert first["text"] not in c.get(public).text
        display(0,qid,200)
        data=c.get(public).json()
        assert data["mode"]=="panel_question" and data["content"]["panel_question"]=={"text":first["text"]}
        assert qid not in str(data) and token not in str(data)
        assert c.get(admin+"?status=approved").json()["questions"][0]["history"][-1]["action"]=="publish"
        moderate(qid,3,"answer")
        assert c.get(public).json()["content"]["panel_question"] is None
        answered=c.get(admin+"?status=answered").json()["questions"][0]
        assert answered["answered_at"] and answered["status"]=="answered"
        assert c.get(admin+"?status=answered&search=محرمانه").json()["total"]==1
        moderate(qid,4,"reopen")
        assert c.get(public).json()["content"]["panel_question"] is None
        moderate(qid,5,"reject")
        assert c.get(admin+"?status=rejected").json()["total"]==1
        moderate(qid,6,"reopen")
        moderate(qid,7,"approve")
        assert c.get(public).json()["content"]["panel_question"] is None
        assert c.get(admin+"?status=approved").json()["display"]["question_id"]==""
        # Same browser: one accepted above plus two more, then rate limited.
        assert c.post(submit,json=body("پرسش دوم")).is_success
        assert c.post(submit,json=body("پرسش سوم")).is_success
        assert c.post(submit,json=body("پرسش چهارم")).status_code==429
        # Other event cannot access or publish this event's question.
        assert c.post("/api/admin/events",json={"slug":"other-event","title":"Other"}).is_success
        assert c.post("/api/admin/qa/other-event/question/"+qid,json=dict(revision=6,action="reopen")).status_code==404
        assert c.post("/api/admin/presentation/other-event",json=dict(revision=0,mode="panel_question",question_id=qid)).status_code==422
        # Closing intake has no effect on existing live polls or registration.
        design=dict(start="شروع",roleTitle="نقش",roles=[],end="پایان",submit="ثبت",intro=False,
                    questions=[dict(id="q",title="پرسش زنده",type="radio",options=["بله","خیر"])])
        r=c.post("/api/admin/studio/"+slug+"/open?mode=live&qid=q",json=design)
        assert r.is_success,r.text
        assert c.post(admin+"/settings",json=dict(revision=1,open=False)).is_success
        state=c.get(audience).json()
        assert state["qa_open"] is False and state["registration_open"] is True and state["run"]["id"]==r.json()
        assert c.post(submit,json=body("پرسش جدید",secrets.token_hex(16))).status_code==409
        assert c.post(submit,json=first).json()=={"accepted":True}
        assert c.post(presentation,json=dict(revision=2,mode="qr_join")).is_success
        assert c.get(public).json()["mode"]=="qr_join"
        assert c.post("/api/logout",json={}).is_success
        assert c.get(admin).status_code==401
        assert c.post(admin+"/question/"+qid,json=dict(revision=6,action="reopen")).status_code==401
print("PANEL Q&A PASS: closed default, moderation, revision guards, explicit publication, privacy, retries, rate limit, event isolation")
