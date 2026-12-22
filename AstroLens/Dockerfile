FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY index.html styles.css bodies.js app.js server.py generate_ephemeris.py ./
COPY assets/ ./assets/

EXPOSE 8000

CMD ["python", "server.py"]