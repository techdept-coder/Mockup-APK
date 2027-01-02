# Request: a voice token for talking to Stella (ElevenLabs)

Hi team. The app has a voice call screen for Stella that's ready to go. Right now it plays a scripted preview. To make it
a real call we're using an ElevenLabs Agent, and we need one small route from you so the ElevenLabs key stays on the
server.

## 1. `POST /api/v1/stella/voice-token` (needed)

Signed-in owners only, with the same bearer auth as `/stella/ask`.

**Request**

```json
{ "branchId": "…" }
```

**What the server does**

1. Check the user can see the branch.
2. Check the salon still has voice minutes left this month (see section 3). If it doesn't, answer `429` with
   `{ "code": "VOICE_LIMIT", "message": "…" }`.
3. Ask ElevenLabs for a short-lived conversation token:

   ```
   GET https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=$ELEVENLABS_AGENT_ID
   xi-api-key: $ELEVENLABS_API_KEY
   ```

4. Return it:

```json
{
  "token": "…",
  "expiresAt": "2027-01-02T06:32:00Z",
  "agentId": "…",
  "minutesLeft": 112
}
```

**Env vars:** `ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID`. Never send the API key to the app or write it in logs.

**Errors:** `401` when not signed in, `403` for a branch they can't see, `429` when out of minutes, and `502` when
ElevenLabs fails. Send a plain `message` with each one, so the app can show it on the call screen.

## 2. How answers work (no new route)

The ElevenLabs agent doesn't make up numbers. It has a client tool, `ask_stella`, that runs in the app: the phone sends
the spoken question to the existing `POST /stella/ask` with the owner's login, the same `conversationId`, and the page,
dates and comparison on screen. So voice and chat give the same answers, and voice turns appear in
`/stella/conversations` like any other chat.

Two small, optional additions to `/stella/ask` would help:

- Accept `"channel": "VOICE"`, so voice turns can be told apart in History and in usage reports.
- Return `"spoken"` next to `answer`: the same answer in plain speakable text, with no markdown, and amounts, percentage
  points and date ranges written out ("fourteen thousand seven hundred dollars", "down one point one points", "the
  twenty-eighth of December to the first of January"). If you'd rather not, the app will convert it itself.

## 3. Minute limit per salon (needed, can be simple)

ElevenLabs bills by the minute, so each salon needs a monthly cap, for example 120 minutes to start.

- The simplest option: an ElevenLabs post-call webhook (`ELEVENLABS_WEBHOOK_SECRET`) that records the conversation ID,
  branch, user and call length in a `stella_voice_call` table. The token route adds up this month's minutes for the
  salon.
- Pass the branch and user to ElevenLabs as the conversation's dynamic variables or metadata when minting the token,
  so the webhook can match the call to them.

## 4. Decisions we need from you or product

- The default monthly minutes per salon, and whether Spark staff accounts are exempt.
- Whether ElevenLabs keeps call audio. Our suggestion is transcripts only, with audio retention turned off on the
  agent.
- Which ElevenLabs account and workspace the key comes from, and who owns the agent's settings (voice, prompt, tool).

## On the app side (we'll do this)

- Use `@elevenlabs/client` behind the existing call screen, with a WebRTC connection started from the token.
- Android microphone permission, asked the first time someone starts a call.
- A clear message when the token route fails or the salon runs out of minutes. The scripted preview stays for sample
  mode.

## Still open from the dates request

`/stylists/rankings` still answers 400 for `from`, `to` and `compareTo`. See
[`api-request-compare.md`](./api-request-compare.md).
