FROM node:22.24.0-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production HOST=0.0.0.0 PORT=4178

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server.mjs arcade.mjs analytics.mjs chess-engine.mjs checkers-engine.mjs tic-tac-toe-engine.mjs backgammon-engine.mjs uno-engine.mjs sea-battle-engine.mjs carcassonne-engine.mjs catalog.json ./
COPY public/ ./public/
COPY cards.mjs ./
COPY table-sports.mjs ./
COPY party.mjs leaderboard.mjs ./
RUN mkdir -p /app/data && chown node:node /app/data
ENV LEADERBOARD_FILE=/app/data/leaderboard.ndjson
COPY billiards.mjs ./
COPY chess/ ./chess/
COPY checkers/ ./checkers/
COPY tic-tac-toe/ ./tic-tac-toe/

USER node
EXPOSE 4178
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/healthz').then(r => { if (!r.ok) process.exitCode = 1 }).catch(() => { process.exitCode = 1 })"]
ENTRYPOINT ["node", "server.mjs"]

FROM runtime AS test
COPY server.test.mjs ./
RUN npm test

FROM runtime AS app
