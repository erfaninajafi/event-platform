"""Bounded, one-page PDF renderer used only after stage-media authorization."""
import io
import math
import threading
from contextlib import contextmanager
import pypdfium2 as pdfium
from fastapi import HTTPException

# PDFium is not thread-safe, even across different documents in one process.
LOCK = threading.Lock()
MAX_EDGE = 2400
MAX_PAGES = 10000

@contextmanager
def document(path):
    if not LOCK.acquire(timeout=8):
        raise HTTPException(503, "نمایش PDF مشغول است؛ دوباره تلاش کنید")
    try:
        try:
            doc = pdfium.PdfDocument(path)
        except (pdfium.PdfiumError, OSError, ValueError):
            raise HTTPException(422, "PDF خراب است یا برای باز کردن آن رمز لازم است")
        try:
            count = len(doc)
            if not 1 <= count <= MAX_PAGES:
                raise HTTPException(422, "تعداد صفحات PDF قابل نمایش نیست")
            yield doc
        finally:
            doc.close()
    finally:
        LOCK.release()


def info(path):
    with document(path) as doc:
        return {"pages": len(doc)}


def render(path, number):
    with document(path) as doc:
        if not 1 <= number <= len(doc):
            raise HTTPException(404, "صفحه PDF یافت نشد")
        page = None
        bitmap = None
        try:
            page = doc[number - 1]
            width, height = page.get_size()
            if not all(math.isfinite(n) and n > 0 for n in (width, height)):
                raise HTTPException(422, "ابعاد صفحه PDF معتبر نیست")
            scale = MAX_EDGE / max(width, height)
            # Guard pathological documents and never allocate a huge bitmap.
            if not 0.00001 <= scale <= 20 or min(width,height)*scale < 1:
                raise HTTPException(422, "ابعاد صفحه PDF قابل نمایش نیست")
            bitmap = page.render(scale=scale, fill_color=(255,255,255,255), rev_byteorder=True)
            out = io.BytesIO()
            image = bitmap.to_pil()
            try:
                image.save(out, format="PNG", compress_level=3)
            finally:
                image.close()
            return out.getvalue()
        except (pdfium.PdfiumError, OSError, ValueError, OverflowError):
            raise HTTPException(422, "رندر صفحه PDF انجام نشد")
        finally:
            if bitmap is not None:
                bitmap.close()
            if page is not None:
                page.close()
