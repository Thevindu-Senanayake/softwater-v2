#!/usr/bin/env bash
# Plain javac check of the contracts module: no classpath, JDK 21 API level.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
cd "$here"
# shellcheck disable=SC2046
javac --release 21 -Xlint:all,-serial -d "$out" $(find src -name '*.java')
echo "contracts: javac OK ($(find src -name '*.java' | wc -l) files)"
