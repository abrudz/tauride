# Wait for the numbers in the status bar before clicking a field

Branch: `status-bar-test-waits`, from `main` at `7d9ed8bc`.

## Summary

The test "a click on the number of threads shows its pane and another one hides it" fails now and then with "no pane opened". The tests of `test/status-bar.js` that click a field wait until all numbers are there.

## Details

- The numbers come in separate replies of the interpreter. Each one makes its field wider and moves the fields to the left of it.
- A click takes two steps: the test finds the position of the field, and then sends the click. If a number comes in between, the click reaches the field on the right. The events of failed runs show a click on `⎕DQ` in place of the number of threads.
- `withNumbers` waits for the number of threads, `⎕DQ`, `⎕SI`, `⎕IO` and `⎕ML`. It is used by each test that clicks a field before it runs a line.
- Only the test is changed. Users see the numbers at the start of a session only.

## How it was tested

On Linux with Dyalog 21.0.

- With a pause of 400 ms added between finding the position and clicking, the test fails 5 times out of 6 on `main`, and 0 times out of 6 with this change.
- Without that pause, three browsers at a time on a busy computer: 36 runs of the three tests that click a pane's field, all passed.
- The whole file: 9 tests pass in the browser version and 9 in the desktop app. Lint: clean.
- The other suites were not run, as nothing else is changed.

Not run: Windows, macOS and Firefox.
