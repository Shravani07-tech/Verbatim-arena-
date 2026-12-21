# Hugging Face Spaces (Docker SDK) image for the VerbatimAI API.
# Spaces run the container as user 1000 and only /tmp is writable on the free tier.
FROM python:3.12-slim
RUN useradd -m -u 1000 user
WORKDIR /home/user/app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DATABASE_PATH=/tmp/verbatim.db
COPY api/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=user api/app ./app
USER user
EXPOSE 7860
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860"]
