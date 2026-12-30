from main import engine,events,records,cols,select,update,env,httpx,time,urlsplit
import logging
def send_one():
    with engine.connect() as c:
        row=c.execute(select(*cols,events.c.endpoint).join(events,events.c.slug==records.c.event).where(events.c.endpoint!='',records.c.delivery=='pending',records.c.due<=time.time()).order_by(records.c.due).limit(1)).first()
    if not row:return False
    headers={'Idempotency-Key':row.id}
    if env.get('EXACD_TOKEN'):headers['Authorization']='Bearer '+env['EXACD_TOKEN']
    ok=False
    try:
        u=urlsplit(row.endpoint)
        if not u.hostname or u.hostname!=env.get('EXACD_HOST') or u.scheme!='https' or u.port not in (443,None):raise ValueError()
        payload={k:getattr(row,k) for k in ['id','code','created','event','role','data']}
        # Phase 1: the existing ExAcd intake is not yet validated for national IDs.
        payload['data']={k:v for k,v in row.data.items() if k!='national_id'}
        result=httpx.post(row.endpoint,json=payload,headers=headers,timeout=12,follow_redirects=False)
        status=str(result.status_code)
        ok=result.is_success
    except (httpx.HTTPError,ValueError) as err:status=type(err).__name__
    tries=row.tries+1
    with engine.begin() as c:
        c.execute(update(records).where(records.c.id==row.id).values(tries=tries,due=int(time.time())+30*2**tries,logs=(row.logs+[{'time':int(time.time()),'result':status}])[-40:],delivery='sent' if ok else 'failed' if tries>=5 else 'pending'))
    return True
if __name__=='__main__':
    while True:
        try:
            if not send_one():time.sleep(4)
        except Exception:
            logging.warning('Delivery unavailable')
            time.sleep(10)
