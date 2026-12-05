# LoopCue by BrainADZ Live: API, Control Hub, studio, phone app, pay page and web player in one
# container. Build from the repository root:
#   docker build -f loopcue/Dockerfile -t loopcue .
#   docker run -p 3100:3100 -v loopcue-data:/data loopcue
FROM node:22-slim

# ffmpeg/ffprobe: video conversion for each player tier.
# poppler-utils: PDF pages to images.
# Fonts used when designs are rendered: Inter, DejaVu Serif, FreeSans and Lohit Devanagari (Hindi).
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg poppler-utils fontconfig \
     fonts-inter fonts-dejavu-core fonts-freefont-ttf fonts-lohit-deva \
  && rm -rf /var/lib/apt/lists/* \
  && fc-cache -f

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY loopcue ./loopcue
RUN npm run loopcue:build && npm prune --omit=dev

ENV NODE_ENV=production \
    PORT=3100 \
    DATA_DIR=/data \
    TRUST_PROXY=1
VOLUME ["/data"]
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/auth/me').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "loopcue/server/index.js"]
