import asyncio
import json
import jwt
import time
import websockets
import httpx

async def test_full_flow():
    # 1. Generate auth token & get ticket from backend
    secret = '8QyZ8MVraSSjB+qO6XUfonFDnj919y1P//xY94if+PA='
    auth_token = jwt.encode(
        {'sub': '1', 'exp': int(time.time()) + 999999},
        secret,
        algorithm='HS256'
    )
    async with httpx.AsyncClient(timeout=15) as client:
        res = await client.post(
            'http://127.0.0.1:8000/voice/ticket',
            headers={'Authorization': f'Bearer {auth_token}'}
        )
        assert res.status_code == 200, f'Ticket creation failed: {res.text}'
        data = res.json()
        ticket = data['ticket']
        voice_url = data['voice_url']
        print(f'1. Got ticket successfully. WS URL: {voice_url}')

    # 2. Connect to conversational-agent WS
    ws_uri = f'{voice_url}?ticket={ticket}&mode=nomodal'
    async with websockets.connect(ws_uri) as ws:
        print('2. Connected to conversational-agent WebSocket')

        # 3. Expect ready event
        msg1 = json.loads(await ws.recv())
        assert msg1['type'] == 'ready', f'Expected ready, got {msg1}'
        print('3. Received ready event:', msg1)

        # 4. Expect greeting audio event
        msg2 = json.loads(await ws.recv())
        assert msg2['type'] == 'audio', f'Expected audio greeting, got {msg2}'
        greeting_url = msg2['audio_url']
        greeting_text = msg2['text']
        print(f'4. Received initial greeting: "{greeting_text}"')
        print(f'   Greeting Audio URL: {greeting_url}')

        # 5. Fetch and verify MP3
        async with httpx.AsyncClient(timeout=15) as client:
            audio_resp = await client.get(greeting_url)
            assert audio_resp.status_code == 200, f'Failed to fetch audio: {audio_resp.status_code}'
            assert audio_resp.headers.get('content-type') == 'audio/mpeg'
            assert len(audio_resp.content) > 1000, f'Audio file too small: {len(audio_resp.content)} bytes'
            print(f'5. Verified audio MP3 download: {len(audio_resp.content)} bytes, Content-Type: {audio_resp.headers.get("content-type")}')

        # 6. Send user voice query (simulate voice / text input to test tools)
        prompt = 'What is my current net worth?'
        print(f'6. Sending user query: "{prompt}"')
        await ws.send(json.dumps({'type': 'text_prompt', 'text': prompt}))

        # 7. Expect user transcript
        t_msg = json.loads(await ws.recv())
        assert t_msg['type'] == 'transcript' and t_msg['speaker'] == 'user', f'Unexpected transcript: {t_msg}'
        print(f'7. Received transcript: [{t_msg["speaker"]}] {t_msg["text"]}')

        # 8. Expect thinking state
        think_msg = json.loads(await ws.recv())
        assert think_msg['type'] == 'thinking', f'Unexpected msg: {think_msg}'
        print('8. Agent state: thinking...')

        # 9. Expect Milo response audio & transcript
        resp_msg = json.loads(await ws.recv())
        assert resp_msg['type'] == 'audio' and resp_msg['speaker'] == 'milo', f'Unexpected audio msg: {resp_msg}'
        print(f'9. Received Milo response: "{resp_msg["text"]}"')
        print(f'   Response Audio URL: {resp_msg["audio_url"]}')

        # 10. Fetch and verify response audio MP3
        async with httpx.AsyncClient(timeout=15) as client:
            resp_audio = await client.get(resp_msg['audio_url'])
            assert resp_audio.status_code == 200
            assert resp_audio.headers.get('content-type') == 'audio/mpeg'
            assert len(resp_audio.content) > 1000
            print(f'10. Verified response MP3: {len(resp_audio.content)} bytes')

        # 11. Test interrupt signal
        print('11. Testing interrupt signal...')
        await ws.send(json.dumps({'type': 'stop'}))
        int_msg = json.loads(await ws.recv())
        assert int_msg['type'] == 'interrupt', f'Expected interrupt, got {int_msg}'
        print('12. Received interrupt acknowledgment successfully!')

    print('\n*** ALL END-TO-END VOICE TESTS PASSED SUCCESSFULLY! ***')

if __name__ == '__main__':
    asyncio.run(test_full_flow())
