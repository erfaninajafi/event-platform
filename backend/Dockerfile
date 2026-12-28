FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
RUN chmod a+r /app/*.py && mkdir -p /var/lib/event-platform/stage-media && chown 65534:65534 /var/lib/event-platform/stage-media && chmod 700 /var/lib/event-platform/stage-media
USER 65534
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8000"]
