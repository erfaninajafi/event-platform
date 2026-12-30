"""Conference request menus: reserve without payment and organization requests."""
import os,tempfile,secrets,json
from fastapi.testclient import TestClient
os.environ.update(TEST_DB='sqlite:///'+tempfile.mktemp(),SESSION_SECRET=secrets.token_urlsafe(),
                  ADMIN_PASSWORD='test',PUBLIC_URL='http://testserver',EXACD_HOST='example.org')
from main import app,REGISTRATION_KIND,RESERVATION_KIND,ORG_DEPLOYMENT_KIND,ORG_TRAINING_KIND,LEGACY_ORG_TRAINING_KIND

def request(role, kind, message=''):
    return dict(id=secrets.token_hex(16),event='quality-school',role=role,consent=True,
                data=dict(name='آزمون',mobile='۰۹۱۲۳۴۵۶۷۸۹',company='سازمان آزمایشی',
                          national_id='۰۰۱۲۳۴۵۶۷۹',area='صنعت',position='مدیر',
                          cooperation='آموزش',expertise='کیفیت',kind=kind,message=message))

with TestClient(app,headers={'X-Event':'1'}) as c:
    def post(d):return c.post('/api/register',data={'payload':json.dumps(d)})
    assert ORG_TRAINING_KIND=='ثبت‌نام کارکنان در مدرسه عالی کیفیت'
    assert c.post('/api/login',json={'password':'test'}).is_success
    ev=c.get('/api/admin/events').json()[0]
    assert c.post('/api/admin/events',json={**ev,'registration_fee_toman':500000}).is_success
    # Hidden paid path is blocked at the API, independent of the configured fee.
    assert post(request('individual',REGISTRATION_KIND)).status_code==422
    for role,kind in [('organization',RESERVATION_KIND),('teacher',RESERVATION_KIND),
                      ('individual',ORG_DEPLOYMENT_KIND),('institute',ORG_TRAINING_KIND),
                      ('individual',ORG_TRAINING_KIND)]:
        assert post(request(role,kind,'۱۰ نفر')).status_code==422
    for message in ['', '  ']:
        assert post(request('organization',ORG_TRAINING_KIND,message)).status_code==422
    assert post(request('organization',LEGACY_ORG_TRAINING_KIND,'')).status_code==422
    assert post(request('individual',LEGACY_ORG_TRAINING_KIND,'۱۰ نفر')).status_code==422
    valid=[request('individual',RESERVATION_KIND),request('organization',ORG_DEPLOYMENT_KIND),
           request('organization',ORG_TRAINING_KIND,'تعداد فراگیران: ۲۰ نفر'),request('teacher','طرح سؤال')]
    for d in valid:
        res=post(d)
        assert res.is_success,res.text
        assert isinstance(res.json(),str)
        assert post(d).json()==res.json()
    rows=c.get('/api/admin/records').json()
    assert len(rows)==len(valid)
    for row in rows:
        assert row['delivery']=='pending'
        assert 'payment_status' not in row['data'] and 'payment_amount_toman' not in row['data']
    assert any(r['data']['kind']==RESERVATION_KIND for r in rows)
    assert any(r['data']['kind']==ORG_DEPLOYMENT_KIND for r in rows)
    assert any(r['data']['kind']==ORG_TRAINING_KIND and r['data']['message']=='تعداد فراگیران: ۲۰ نفر' for r in rows)
print('REQUEST KINDS PASS: free reservation, organization options, training description, payment disabled')
