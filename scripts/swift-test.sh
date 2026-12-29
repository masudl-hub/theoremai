#!/bin/bash
# Runs the built Swift tests. When they take longer than the given number of seconds, it prints
# what each of their threads is doing, stops them and fails, so a hang on CI says where it is.
#
#   scripts/swift-test.sh 900
set -u
limit=${1:?give the most seconds the tests may take}
cd "$(dirname "$0")/../swift" || exit 1

# The processes that process $1 started, and theirs.
started_by() {
  local child
  for child in $(ps -axo pid=,ppid= | awk -v parent="$1" '$2 == parent { print $1 }'); do
    echo "$child"
    started_by "$child"
  done
}

swift test --skip-build &
tests=$!
SECONDS=0
while kill -0 "$tests" 2>/dev/null; do
  if [ "$SECONDS" -ge "$limit" ]; then
    echo "::error::The Swift tests still ran after $limit seconds. What each thread does is below."
    running="$tests $(started_by "$tests")"
    for process in $running; do
      echo "== $(ps -o pid=,command= -p "$process" | cut -c1-300)"
      # A test process of Apple's toolchain can be read only by root, as a CI runner lets it be.
      sudo -n sample "$process" 3 -mayDie -file /dev/stdout 2>&1 ||
        sample "$process" 3 -mayDie -file /dev/stdout 2>&1
    done
    for process in $running; do kill -9 "$process" 2>/dev/null; done
    exit 1
  fi
  sleep 1
done
wait "$tests"
