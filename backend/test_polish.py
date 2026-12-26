"""Regression tests in an isolated temporary database. No production data."""
import os, tempfile, secrets
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(TEST_DB='sqlite:///'+tmp+'/test.sqlite', SESSION_SECRET=secrets.token_urlsafe(),
                      ADMIN_PASSWORD='test', PUBLIC_URL='http://testserver')
    from main import app, engine, runs, answers
    from sqlalchemy import update
    with TestClient(app,headers={'X-Event':'1'}) as c:
        assert c.post('/api/login',json={'password':'wrong'}).status_code==401
        assert c.post('/api/login',json={'password':'test'}).is_success
        assert c.get('/api/event/unknown').status_code==404
        prefix='/api/admin/studio/quality-school/'
        base=dict(start='شروع',roleTitle='نقش',roles=[],end='پایان',submit='ثبت',intro=False)
        cases=[('text','پاسخ', ['bad']),('long','متن بلند',['bad']),('radio','الف','خارج'),
              ('check',['الف','ب'],['الف','الف']),('select','ب','خارج'),('score','۵','۶'),('yes','بله','شاید')]
        for kind, good, bad in cases:
            q=dict(id='q',type=kind,title='سؤال آزمون',options=['الف','ب'])
            design=dict(base,questions=[q])
            response=c.post(prefix+'open?mode=live&qid=q',json=design)
            assert response.is_success,response.text
            uid=response.json()
            body=dict(device=secrets.token_hex(16),answers={'q':bad})
            assert c.post('/api/respond/'+uid,json=body).status_code==422
            body['answers']={'q':good}
            assert c.post('/api/respond/'+uid,json=dict(body,role='استاد')).status_code==422
            assert c.post('/api/respond/'+uid,json=body).is_success
            assert c.post('/api/respond/'+uid,json=body).status_code==409
            data=c.get('/api/admin/results/'+uid).json()
            assert data['rows'][0]['answers']['q']==good and data['rows'][0]['role']==''
        # Simulate a legacy live record with a previously configured role.
        legacy=dict(base,roles=['استاد'],intro=True,questions=[dict(q,role='استاد',required=True)])
        with engine.begin() as conn:
            conn.execute(update(runs).where(runs.c.id==uid).values(config=legacy))
            conn.execute(update(answers).where(answers.c.run==uid).values(role='استاد'))
        public=c.get('/api/path/quality-school/live').json()['config']
        assert public['roles']==[] and not public['intro'] and public['questions'][0]['role']==''
        assert c.get('/api/admin/results/'+uid).json()['rows'][0]['role']==''
        assert c.post('/api/respond/'+uid,json=dict(device=secrets.token_hex(16),answers={'q':'بله'})).is_success
        assert c.post(prefix+'close?mode=live',json={}).is_success
        assert c.get('/api/path/quality-school/live').json() is None
        assert c.get('/api/admin/results/'+uid).json()['rows'][0]['role']==''
        c.post('/api/logout',json={})
        assert c.get('/api/admin/results/'+uid).status_code==401
print('POLISH PASS: 7 question types, anonymous legacy compatibility, authentication, closed round')
