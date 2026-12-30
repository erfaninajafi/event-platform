import os,tempfile,secrets
from unittest.mock import patch
from fastapi.testclient import TestClient
os.environ.update(TEST_DB='sqlite:///'+tempfile.mktemp(),SESSION_SECRET=secrets.token_urlsafe(),ADMIN_PASSWORD='test',PUBLIC_URL='http://testserver',EXACD_HOST='example.org')
from main import app
from worker import send_one
import json
with TestClient(app,headers={'X-Event':'1'}) as c:
    assert c.get('/api/admin/records').status_code==401
    assert c.get('/api/event/quality-school').json()['active']
    assert c.post('/api/login',json={'password':'test'}).status_code==200
    assert c.get('/api/admin/qr/quality-school').content.startswith(b'\x89PNG')
    for role in ['individual','teacher','organization','institute']:
        d=dict(id=secrets.token_hex(16),event='quality-school',role=role,consent=True,data=dict(name='تست',national_id='0012345679',mobile='۰۹۱۲۳۴۵۶۷۸۹',kind='سؤال',company='شرکت',position='مدیر',area='صنعت',cooperation='آموزش',expertise='کیفیت'))
        payload={'payload':json.dumps(d)}
        r=c.post('/api/register',data=payload,files={'cv':('a.pdf',b'%PDF-test')} if role=='teacher' else None)
        assert r.status_code==200,r.text
        assert c.post('/api/register',data=payload).json()==r.json()
    assert not send_one()
    ev=c.get('/api/admin/events').json()[0]
    assert c.post('/api/admin/events',json={**ev,'endpoint':'https://example.net'}).status_code==422
    assert c.post('/api/admin/events',json={**ev,'endpoint':'https://example.org/api'}).is_success
    assert 'endpoint' not in c.get('/api/event/quality-school').json()
    with patch('worker.httpx.post') as mock:
        mock.return_value.is_success=True
        mock.return_value.status_code=201
        assert send_one()
    rows=c.get('/api/admin/records').json()
    assert len(rows)==4 and sum(x['delivery']=='sent' for x in rows)==1
    assert c.get('/api/admin/cv/'+next(x['id'] for x in rows if x['resume'])).content==b'%PDF-test'
    assert c.post('/api/admin/export',json={'ids':[d['id']]}).content.startswith(b'PK')
    assert c.post('/api/admin/export',json={'ids':[d['id']],'csv':True}).content.startswith(b'\xef\xbb\xbf')
    assert c.post('/api/admin/record/'+d['id'],json=dict(state='بسته‌شده',note='test')).is_success
    assert c.post('/api/admin/events',json={**ev,'active':False}).is_success
    assert c.post('/api/register',data=payload).status_code==422
    c.post('/api/logout')
    assert c.get('/api/admin/events').status_code==401
print('PASS')
