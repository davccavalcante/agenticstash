# Privacy Notice, Agentic Stash

This notice describes what data `@takk/agenticstash` processes when you install
and run it. `agenticstash` is an npm library and CLI that runs entirely inside
your own process and infrastructure. The author (David C Cavalcante) hosts no
service, sees no traffic, and collects no telemetry.

Last updated: **2026-06-19**.

---

## 1. What Agentic Stash is, and isn't

`agenticstash` is a library you install and run in your own environment. There
is **no Agentic Stash cloud**, no account, no sign-up. The author does not host
any endpoint that your installation talks to. Agentic Stash performs zero
network calls of its own: it records the values **you** route through it and
replays them, and nothing leaves your process unless **you** write a recording
somewhere or send it on.

---

## 2. Data Agentic Stash processes (in your process)

### 2.1 Recorded events

When you wrap a call with the stash, Agentic Stash captures that call's value or
input as a content-addressed event held in memory, and in the recording if you
persist it. Those values are whatever you pass through: model outputs, tool and
MCP responses, clock reads, random draws. **A recording can therefore contain
secrets or personal data if you record them.** Treat a recording as sensitive.

### 2.2 Redaction keeps secrets out

The `redact` hook transforms each value and input before it is stored, so you
can mask or strip secrets and PII at record time, and the exported `DROP`
sentinel stores only a marker, a metadata-only event. Use it to keep sensitive
content out of a recording entirely.

### 2.3 No persistence by the library

`createStash` holds events in memory. Serializing a recording (`stash.save()`)
and writing it to disk is **your** action, governed by your own retention
policy. The CLI reads only the files you point it at and writes only to the
paths you specify.

### 2.4 The integrity seal

A seal is a SHA-256 digest (a hash chain root) over a recording. It contains no
payload, only a hash, so the seal itself is safe to publish or notarize as an
integrity root even when the recording is sensitive.

### 2.5 The optional MCP bridge

The `@takk/agenticstash/mcp` bridge records and replays duck-typed tool calls in
your process. It imports no MCP SDK and sends nothing off-process.

---

## 3. Data Agentic Stash does NOT collect

- **No telemetry to the author.** Agentic Stash makes zero outbound network
  calls to the author's infrastructure. Nothing leaves your process unless you
  wire it to leave.
- **No analytics.** No usage statistics, no error reporting, no fingerprinting.
- **No third-party SDK that phones home.** Agentic Stash has zero required
  runtime dependencies; audit the tree with `npm ls --all`.

---

## 4. GDPR + LGPD posture

`agenticstash` itself is a record and replay engine; it processes only the data
**you** route through it. If your recordings capture personal data, that flow is
governed by your own privacy program, not by Agentic Stash.

For operators in scope of **GDPR** or **LGPD**:

- **Minimisation**: use the `redact` hook (or `DROP` for metadata-only) to keep
  personal data out of recordings; Agentic Stash logs neither inputs nor
  outputs on its own.
- **Right to erasure**: the library persists nothing; erasure is satisfied by
  deleting whatever recording **you** wrote to disk.
- **Portability**: a recording is a plain JSON object, portable by
  construction, and a seal lets a recipient verify it was not altered.

---

## 5. Security disclosure

See [`SECURITY.md`](./SECURITY.md) for vulnerability reports and the threat
model. The author can be reached at **davcavalcante@proton.me** (preferred) or
**say@takk.ag** (Takk relay) with the `[SECURITY]` prefix.

---

## 6. Children

`agenticstash` is developer infrastructure with no user-facing surface and no
features directed at children. It is not intended for direct use by children
under 13.

---

## 7. Changes to this notice

This file is versioned in git alongside the code. Material changes are announced
in [`CHANGELOG.md`](./CHANGELOG.md) and in the next release notes on GitHub.

---

## 8. Contact

- General (author): **davcavalcante@proton.me**
- Takk relay: **say@takk.ag**
- LinkedIn: <https://linkedin.com/in/hellodav>
- Security: **davcavalcante@proton.me** (or **say@takk.ag**) with the
  `[SECURITY]` prefix (see [`SECURITY.md`](./SECURITY.md)).
