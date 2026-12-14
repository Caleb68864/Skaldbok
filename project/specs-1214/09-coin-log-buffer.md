# Spec 09: coin log buffer (W7)

Depends: none
Verify: src/features/session/useSessionLogCoinBuffer.test.tsx
Requires: src/features/session/useSessionLogCoinBuffer.test.tsx

## Problem and fix

`useSessionLog.ts:436-448` resets the coin buffer after `await logToSession(...)`. The resource buffer (`:333-335`, `flushResourceBuffer`) clears first. A coin change made while the write is in flight lands in the old buffer, which is then wiped,
so it is never logged. Deterministic case with fake timers: `logCoinChange('Eira','gold',-5)` then `logCoinChange('Jace','gold',20)` within 3 s, the flush starts at ~`:481` without waiting.
Fix: copy the buffer and clear it (and its timer) before the write, exactly as the resource buffer does.

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/features/session/useSessionLog.ts`
- `src/features/session/useSessionLogCoinBuffer.test.tsx` (new; copy the existing useSessionLog test setup)
- `project/specs-1214/reports/09.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. Fake timers: log Eira -5 gold, advance past the debounce so the flush starts (make the first write slow with a deferred promise), log Jace +20 gold during the write, resolve; a log entry mentioning Jace exists after the second flush.
2. Two changes inside one debounce window still produce one combined entry.
3. A failing write does not lose the buffered changes silently (read what the resource buffer does on failure and match it).
4. Resource-buffer behaviour unchanged (existing tests green).

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
