FROM node:22-slim

WORKDIR /app

RUN npm i -g bun

# Bake base tools into image
COPY tools/ ./tools/
RUN cd tools && bun install

# Bake skills (SKILL.md files) — agent reads these at runtime via bash/read
COPY skills/ ./skills/

COPY sandbox/executor.ts ./executor.ts
RUN bun build executor.ts --outfile executor.js

CMD ["bun", "run", "executor.js"]
