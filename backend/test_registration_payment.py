"""Phase 1: individual validation and an unpaid registration request."""
import os,tempfile,secrets,json,io
from unittest.mock import patch
from fastapi.testclient import TestClient
import openpyxl
os.environ.update(TEST_DB='sqlite:///'+tempfile.mktemp(),SESSION_SECRET=secrets.token_urlsafe(),
                  ADMIN_PASSWORD='test',PUBLIC_URL='http://testserver',EXACD_HOST='example.org')
from main import app, REGISTRATION_KIND, PAYMENT_PENDING, engine, records, insert
from worker import send_one

def request(**changes):
    data=dict(name='آزمون',mobile='۰۹۱۲۳۴۵۶۷۸۹',company='سازمان آزمایشی',
              national_id='۰۰۱۲۳۴۵۶۷۹',kind='طرح سؤال')
    data.update(changes)
    return dict(id=secrets.token_hex(16),event='quality-school',role='individual',consent=True,data=data)

with TestClient(app,headers={'X-Event':'1'}) as c:
    def register(d):return c.post('/api/register',data={'payload':json.dumps(d)})
    for invalid in ['', '123', '0012345678', '0000000000', '1111111111','001234567x']:
        assert register(request(national_id=invalid)).status_code==422
    for company in ['', '  ']:
        assert register(request(company=company)).status_code==422
    assert register(request(kind=REGISTRATION_KIND)).status_code==422
    assert c.get('/api/admin/records').status_code==401
    normal=request()
    assert isinstance(register(normal).json(),str)
    arabic=request(national_id='٠٠١٢٣٤٥٦٧٩')
    assert register(arabic).is_success
    assert c.post('/api/login',json={'password':'test'}).is_success
    ev=c.get('/api/admin/events').json()[0]
    for invalid in [0,-1,12.5,'100',True,1000000001]:
        assert c.post('/api/admin/events',json={**ev,'registration_fee_toman':invalid}).status_code==422
    assert c.post('/api/admin/events',json={**ev,'registration_fee_toman':500000,'endpoint':'https://example.org/api'}).is_success
    assert c.get('/api/event/quality-school').json()['registration_fee_toman']==500000
    payment=request(kind=REGISTRATION_KIND,payment_amount_toman='1',payment_status='paid')
    assert register(payment).status_code==422  # Gateway is intentionally disabled even with a fee.
    with patch('main.ONLINE_REGISTRATION_ENABLED',True):
        result=register(payment)
    assert result.is_success,result.text
    receipt=result.json()
    assert receipt==dict(code=receipt['code'],amount_toman=500000,payment_status=PAYMENT_PENDING)
    assert c.post('/api/admin/events',json={**ev,'registration_fee_toman':600000,'endpoint':'https://example.org/api'}).is_success
    assert register(payment).json()==receipt
    second=request(kind=REGISTRATION_KIND)
    with patch('main.ONLINE_REGISTRATION_ENABLED',True):
        assert register(second).json()['amount_toman']==600000
    assert register({**request(kind=REGISTRATION_KIND),'role':'teacher'}).status_code==422
    rows=c.get('/api/admin/records').json()
    assert len(rows)==4
    first=next(r for r in rows if r['id']==payment['id'])
    assert first['delivery']=='payment_pending'
    assert first['data']['national_id']=='0012345679'
    assert first['data']['payment_status']==PAYMENT_PENDING
    assert first['data']['payment_amount_toman']=='500000'
    assert all(r['data']['national_id']=='0012345679' for r in rows)
    # The old asynchronous intake must not receive payment-pending registrations or national ID.
    with patch('worker.httpx.post') as mock:
        mock.return_value.is_success=True
        mock.return_value.status_code=201
        assert send_one() and send_one()
        assert not send_one()
        assert mock.call_count==2
        for call in mock.call_args_list:
            payload=call.kwargs['json']
            assert payload['data']['kind']!='درخواست ثبت‌نام'
            assert 'national_id' not in payload['data']
    # Preserve legacy requests with no new JSON properties and Excel leading zeros.
    with engine.begin() as conn:
        conn.execute(insert(records).values(id=secrets.token_hex(16),code='QS-LEGACY',event='quality-school',role='individual',created='2026-01-01',data={'name':'قدیمی'},state='جدید',note='',delivery='sent',tries=0,due=0,logs=[]))
    rows=c.get('/api/admin/records').json()
    assert any(r['code']=='QS-LEGACY' and 'national_id' not in r['data'] for r in rows)
    export=c.post('/api/admin/export',json={'ids':[payment['id']]})
    sheet=openpyxl.load_workbook(io.BytesIO(export.content)).active
    table=list(sheet.values)
    assert table[1][table[0].index('کد ملی')]=='0012345679'
    assert table[1][table[0].index('مبلغ ثبت‌نام (تومان)')]=='500000'
    assert c.post('/api/admin/events',json={**ev,'registration_fee_toman':None}).is_success
    assert register(request(kind=REGISTRATION_KIND)).status_code==422
    assert register(payment).json()==receipt
print('REGISTRATION PAYMENT PHASE 1 PASS')
