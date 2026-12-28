"""Isolated API tests for explicit stage presentation sharing and protected files."""
import os,tempfile,secrets,io
from PIL import Image
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(TEST_DB="sqlite:///"+tmp+"/test.sqlite",SESSION_SECRET=secrets.token_urlsafe(),
                      ADMIN_PASSWORD="test",PUBLIC_URL="http://testserver",STAGE_MEDIA_DIR=tmp+"/media")
    from main import app
    import stage_media
    slug="quality-school"
    ctl="/api/admin/control/"+slug+"/"
    adm="/api/admin/stage-media/"+slug
    pres="/api/presentation/"+slug
    display="/api/admin/presentation/"+slug
    video=b"\x00\x00\x00\x18ftypisom"+b"test payload"*8
    out=io.BytesIO()
    Image.new("RGB",(595,842),"white").save(out,format="PDF",save_all=True,append_images=[Image.new("RGB",(1280,720),"white")])
    pdf=out.getvalue()
    with TestClient(app,headers={"X-Event":"1"}) as c:
        def upload(stage,name,blob):return c.post(adm+"/"+stage+"/upload",files={"file":(name,blob)})
        assert c.get(adm).status_code==401
        assert c.get(adm+"/b/preview/pdf-info").status_code==401
        assert upload("a","video.mp4",video).status_code==401
        assert c.post(adm+"/a/share",json={}).status_code==401
        assert c.post("/api/login",json={"password":"test"}).is_success
        assert upload("a","video.mp4",video).status_code==404
        stages=[dict(id="a",title="Opening",planned="09:00",minutes=10,owner="PRIVATE_OWNER",note="PRIVATE_NOTE",resource="/PRIVATE",public_speaker="Public speaker"),
                dict(id="b",title="Presentation",planned="09:10",minutes=20,public_summary="Public summary")]
        assert c.post(ctl+"save",json=dict(revision=0,stages=stages)).is_success
        assert upload("a","bad.mp4",b"bad").status_code==422
        assert upload("a","file.zip",video).status_code==422
        cap=stage_media.VIDEO_MAX;stage_media.VIDEO_MAX=32
        try:assert upload("a","video.mp4",video).status_code==413
        finally:stage_media.VIDEO_MAX=cap
        assert upload("a","video.mp4",video).is_success
        assert upload("b","slides.pdf",pdf).is_success
        # Dict order is not guaranteed by SQL, so use explicit keys.
        assets={r["stage_id"]:r for r in c.get(adm).json()["items"]};a=assets["a"];b=assets["b"]
        url=pres+"/stage-media/"+a["id"]
        hidden_pdf=pres+"/stage-media/"+b["id"]
        assert c.get(hidden_pdf+"/pdf-info").status_code==404
        assert c.get(hidden_pdf+"/pdf-page/1").status_code==404
        assert c.get(adm+"/b/preview/pdf-info").json()=={"pages":2}
        assert c.get(adm+"/b/preview/pdf-page/1").content.startswith(b"\x89PNG")
        assert c.get(url).status_code==404
        assert c.get(adm+"/a/preview").content==video
        assert c.post(ctl+"save",json=dict(revision=1,stages=[stages[0]])).status_code==409
        assert c.post(ctl+"start",json=dict(revision=1,stage_id="a")).is_success
        frame=c.get(pres).json();assert frame["mode"]=="stage" and frame["content"]["has_media"] is True
        assert frame["content"]["media"] is None and c.get(url).status_code==404
        assert c.post(adm+"/b/share",json={}).status_code==409
        assert c.post(adm+"/a/share",json={}).is_success
        assert c.get(adm).json()["shared_media_id"]==a["id"]
        frame=c.get(pres).json();assert frame["content"]["media"]["url"]==url
        assert c.head(url).status_code==200
        assert c.post(adm+"/a/share",json={}).is_success
        assert frame["content"]["stage"]["public_speaker"]=="Public speaker" and "PRIVATE" not in str(frame)
        part=c.get(url,headers={"Range":"bytes=0-7"});assert part.status_code==206 and part.content==video[:8]
        assert c.get(url).headers["content-type"]=="video/mp4"
        assert upload("a","video.mp4",video).status_code==409
        assert c.post(adm+"/a/remove",json={}).status_code==409
        assert c.post(adm+"/a/hide",json={}).is_success
        assert c.get(url).status_code==404 and c.get(pres).json()["content"]["has_media"] is True
        assert c.get(pres).json()["content"]["media"] is None
        assert c.post(adm+"/a/share",json={}).is_success
        assert c.post(display,json=dict(revision=4,mode="blank")).is_success
        assert c.post(adm+"/a/hide",json={}).is_success
        assert c.get(pres).json()["mode"]=="blank"
        assert c.get(url).status_code==404
        assert c.post(ctl+"start",json=dict(revision=2,stage_id="b")).is_success
        frame=c.get(pres).json();assert frame["mode"]=="stage" and frame["content"]["stage"]["public_summary"]=="Public summary"
        assert frame["content"]["has_media"] and frame["content"]["media"] is None
        assert c.get(adm).json()["shared_media_id"] is None
        assert c.post(adm+"/b/share",json={}).is_success
        pdf_url=c.get(pres).json()["content"]["media"]["url"]
        assert c.head(pdf_url).status_code==200
        assert c.get(pdf_url+"/pdf-info").json()=={"pages":2}
        for n in (1,2):
            r=c.get(pdf_url+"/pdf-page/"+str(n))
            assert r.is_success and r.headers["content-type"]=="image/png"
            image=Image.open(io.BytesIO(r.content))
            assert max(image.size)<=2401 and (image.width<image.height if n==1 else image.width>image.height)
        assert c.get(pdf_url+"/pdf-page/3").status_code==404
        assert c.get(pdf_url+"/pdf-page/0").status_code==404
        assert c.get(pdf_url).content==pdf and c.get(pdf_url).headers["content-type"]=="application/pdf"
        assert c.get(url).status_code==404
        assert c.post(ctl+"finish",json=dict(revision=3)).is_success
        assert c.get(pdf_url).status_code==404
        assert c.get(pdf_url+"/pdf-page/1").status_code==404
        assert c.get(pres).json()["content"]["stage"] is None
        assert c.post(adm+"/a/remove",json={}).is_success
        assert c.get(adm+"/a/preview").status_code==404
        assert c.post("/api/logout",json={}).is_success
        assert c.get(adm+"/b/preview").status_code==401
print("STAGE MEDIA PASS: explicit share/hide, private assets, upload limits, PDF/video range, manual override, stage switching, cleanup")
