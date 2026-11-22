import asyncio
import base64
import json
import jwt
import time
import websockets
import httpx

JWT_SECRET = '8QyZ8MVraSSjB+qO6XUfonFDnj919y1P//xY94if+PA='

async def test_audio_bytes_e2e():
    print('=== TESTING AUDIO BYTES TRANSMISSION & BARGE-IN ===')

    # 1. Get ticket
    auth_token = jwt.encode(
        {'sub': '1', 'exp': int(time.time()) + 999999},
        JWT_SECRET,
        algorithm='HS256'
    )
    async with httpx.AsyncClient(timeout=15) as client:
        res = await client.post(
            'http://127.0.0.1:8000/voice/ticket',
            headers={'Authorization': f'Bearer {auth_token}'}
        )
        assert res.status_code == 200
        ticket_data = res.json()
        ticket = ticket_data['ticket']
        voice_url = ticket_data['voice_url']

    ws_uri = f'{voice_url}?ticket={ticket}&mode=nomodal'
    async with websockets.connect(ws_uri) as ws:
        ready_msg = json.loads(await ws.recv())
        assert ready_msg['type'] == 'ready'

        # Initial greeting
        greeting_msg = json.loads(await ws.recv())
        assert greeting_msg['type'] == 'audio'
        print('Initial greeting received successfully.')

        # Fetch greeting audio to use as sample audio bytes to send back!
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(greeting_msg['audio_url'])
            sample_audio_bytes = resp.content

        # Send base64 audio (mimicking mobile app recorder output)
        b64_audio = base64.b64encode(sample_audio_bytes).decode('utf-8')
        print(f'Sending {len(sample_audio_bytes)} audio bytes as base64 message...')
        await ws.send(json.dumps({'type': 'audio', 'data': b64_audio}))

        # Expect possible interrupt acknowledgment if agent was speaking
        raw_msg = await ws.recv()
        first_msg = json.loads(raw_msg)
        if first_msg.get('type') == 'interrupt':
            print('Agent was speaking; server acknowledged interrupt!')
            t_msg = json.loads(await ws.recv())
        else:
            t_msg = first_msg

        assert t_msg['type'] == 'transcript'
        print(f'Transcribed audio from mic: "{t_msg["text"]}"')

        # Expect thinking
        think_msg = json.loads(await ws.recv())
        assert think_msg['type'] == 'thinking'
        print('Agent state: thinking...')

        # Expect Milo response
        milo_msg = json.loads(await ws.recv())
        assert milo_msg['type'] == 'audio'
        print(f'Milo responded: "{milo_msg["text"]}"')
        print(f'Audio URL: {milo_msg["audio_url"]}')

    print('=== AUDIO BYTES E2E TEST PASSED! ===')

if __name__ == '__main__':
    asyncio.run(test_audio_bytes_e2e())
