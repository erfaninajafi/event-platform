import os,tempfile,secrets
os.environ.update(TEST_DB='sqlite:///'+tempfile.mktemp(),SESSION_SECRET=secrets.token_urlsafe(),ADMIN_PASSWORD='test',PUBLIC_URL='http://testserver')
from main import app
from fastapi.testclient import TestClient
with TestClient(app,headers={'x-event':'1'}) as c:
    path='/api/admin/studio/quality-school/'
    pub='/api/path/quality-school/'
    assert c.get(pub+'form').json()==None
    assert c.post(path+'save',json={}).status_code==401
    c.post('/api/login',json={'password':'test'})
    def post(action,body):
        r=c.post(path+action,json=body)
        assert r.is_success,r.text
        return r.json()
    q=dict(id='a',type='radio',title='رنگ',options=['آبی','سبز'],role='مربی')
    design=dict(start='شروع',roleTitle='نقش',roles=['مربی','مدرس'],end='پایان',submit='ثبت',questions=[q,dict(id='b',title='متن',type='text')])
    post('save',design)
    assert c.get(pub+'form').json()==None
    uid=post('publish',design)
    assert c.get(pub+'form').json()['id']==uid
    d=dict(device=secrets.token_hex(16),role='مدرس',answers={'b':'تست'})
    assert c.post('/api/respond/'+uid,json=d).is_success
    assert c.post('/api/respond/'+uid,json=d).status_code==409
    original=c.get('/api/admin/studio/quality-school?mode=form').json()['draft']
    ev=c.get('/api/admin/events').json()[0]
    assert c.post('/api/admin/events',json={**ev,'active':False}).is_success
    assert c.get(pub+'form').json()==None
    assert c.post('/api/respond/'+uid,json={**d,'device':secrets.token_hex(16)}).status_code==409
    design_live={**design,'roles':[],'questions':[dict(id='a',type='radio',title='کیفیت همایش',options=['آبی','سبز'])]}
    post('save?mode=live',design_live)
    live=post('open?mode=live&qid=a',design_live)
    assert c.get('/api/admin/studio/quality-school?mode=form').json()['draft']==original
    assert c.get('/api/admin/studio/quality-school?mode=live').json()['draft']['roles']==[]
    assert all(x['mode']=='live' for x in c.get('/api/admin/studio/quality-school?mode=live').json()['history'])
    assert all(x['mode']=='form' for x in c.get('/api/admin/studio/quality-school?mode=form').json()['history'])
    assert c.post('/api/respond/'+live,json=dict(device=secrets.token_hex(16),role='مدرس',answers={'a':'آبی'})).status_code==422
    assert c.get(pub+'live').json()['config']['roles']==[]
    assert c.get('/api/admin/qr/quality-school?live=true').content.startswith(b'\x89PNG')
    endpoint='/api/respond/'+live
    assert c.post(endpoint,json=dict(device=d['device'],answers={'a':'سیاه'})).status_code==422
    for _ in range(3):assert c.post(endpoint,json=dict(device=secrets.token_hex(16),answers={'a':'آبی'})).is_success
    assert len(c.get('/api/admin/results/'+live).json()['rows'])==3
    post('close',{})
    assert c.get(pub+'live').json()==None
    assert c.post(endpoint,json=dict(device=d['device'],answers={'a':'سبز'})).status_code==409
    assert live!=post('open?mode=live&qid=a',design_live)
    post('reset',{})
    assert c.get(pub+'form').json()==None
    assert len(c.get('/api/admin/results/'+live).json()['rows'])==3
    c.post('/api/logout')
    assert c.get('/api/admin/results/'+live).status_code==401
print('LIVE PASS')
