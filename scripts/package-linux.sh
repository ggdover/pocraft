#!/bin/sh
set -eu
version=$(node -p "require('./package.json').version")
mkdir -p release
tar -czf "release/PoCraft-$version-linux.tar.gz" --transform="s,^,PoCraft/," run-linux.sh desktop/linux.py desktop/exchange.py dist DATA_SOURCES.md README.md
