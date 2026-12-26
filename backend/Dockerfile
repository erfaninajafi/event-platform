FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
RUN chmod a+r /app/*.py
USER 65534
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8000"]
