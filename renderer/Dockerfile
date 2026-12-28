# The official Manim image already carries manim, cairo, pango and a TeX Live
# with the packages MathTex needs (amsmath, amssymb, dvisvgm, ...). Building that
# stack from python:slim takes ~20 minutes and 2 GB; this takes seconds.
FROM manimcommunity/manim:v0.21.0

USER root

# Manim encodes through PyAV, so the base image has no ffmpeg CLI -- but we
# still need it to join scenes and grab key frames.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY main.py sandbox.py tracebacks.py motionkit.py picturekit.py atlas.py diagrams.py /app/
COPY art /app/art
COPY fonts /app/fonts

# Renders happen in a throwaway dir under /tmp; outputs live until the TTL.
ENV OUTPUT_DIR=/tmp/slate-outputs \
    RENDER_TIMEOUT=180 \
    JOB_TIMEOUT=900 \
    PYTHONUNBUFFERED=1

RUN mkdir -p /tmp/slate-outputs /tmp/slate-scene-cache && chown -R manimuser:manimuser /app /tmp/slate-outputs /tmp/slate-scene-cache

# Never render as root.
USER manimuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD python -c "import urllib.request,os;urllib.request.urlopen('http://127.0.0.1:'+os.environ.get('PORT','8000')+'/health')" || exit 1

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
