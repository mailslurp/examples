#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${MAILSLURP_API_KEY:?Set MAILSLURP_API_KEY for the QA workspace}"
workdir="$(mktemp -d)"
trap 'rm -f "$workdir/classpath"; rmdir "$workdir"' EXIT
classpath="$workdir/classpath"
mvn -q -f smoke/pom.xml org.apache.maven.plugins:maven-dependency-plugin:3.8.1:build-classpath "-Dmdep.outputFile=$classpath"
java -cp "$(cat "$classpath"):$PWD/Keywords" groovy.ui.GroovyMain smoke/run.groovy "$@"
