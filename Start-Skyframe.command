#!/bin/zsh
# Open the app from Finder. Closing this terminal stops the local server.
cd -- "${0:A:h}" || exit 1
node_bin="$(command -v node)"
if [[ -z "$node_bin" && -x /Applications/ChatGPT.app/Contents/Resources/node ]]; then
  node_bin=/Applications/ChatGPT.app/Contents/Resources/node
fi
if [[ -z "$node_bin" ]] || ! "$node_bin" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)'; then
  print "Install Node.js 20 or later from https://nodejs.org/ to use live radar."
  open "Open-Demo.html"
  read "reply?Press Return to close."
  exit 1
fi
# Let the OS pick an available port.
PORT=0 SKYFRAME_OPEN=1 "$node_bin" server.mjs
