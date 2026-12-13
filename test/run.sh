# Starts a fake oEmbed server and the app, then runs the smoke test.
set -m
node -e 'require("http").createServer((q,r)=>r.end(JSON.stringify({title:"Test track",thumbnail_url:""}))).listen(8790)' & S=$!
npx vite build >/dev/null && { npx wrangler dev --port 8787 --persist-to "$(mktemp -d)" --var OEMBED_URL:http://127.0.0.1:8790/oembed > /tmp/w.log 2>&1 & W=$!; sleep 12; timeout 60 node test/smoke.mjs; R=$?; kill -- -$W; }
kill $S; exit ${R:-1}
