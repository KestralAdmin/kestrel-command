#!/bin/sh
# Bundle the front-end sources (web-src/*.js, in numeric order) into web/app.js.
set -e
cd "$(dirname "$0")"
{ echo '(function () {'; for f in $(ls web-src/*.js | sort -V); do cat "$f"; echo; done; echo '})();'; } > web/app.js
node --check web/app.js && echo "web/app.js built ($(wc -c < web/app.js) bytes)"
