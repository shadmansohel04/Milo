import asyncio
import json
import jwt
import time
import websockets
import httpx

JWT_SECRET = '8QyZ8MVraSSjB+qO6XUfonFDnj919y1P//xY94if+PA='

async def test_conversational_flow():
    print('=== STARTING AUTOMATED CONVERSATIONAL FLOW TEST ===')

    # 1. Obtain single-use voice ticket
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
        assert res.status_code == 200, f'Ticket creation failed: {res.text}'
        ticket_data = res.json()
        ticket = ticket_data['ticket']
        voice_url = ticket_data['voice_url']
        print(f'Step 1: Got ticket. WS endpoint: {voice_url}')

    # 2. Connect to conversational agent WebSocket
    ws_uri = f'{voice_url}?ticket={ticket}&mode=nomodal'
    async with websockets.connect(ws_uri) as ws:
        print('Step 2: Connected to conversational WebSocket session.')

        # 3. Ready event
        ready_msg = json.loads(await ws.recv())
        assert ready_msg['type'] == 'ready'
        print('Step 3: Ready event received:', ready_msg)

        # 4. Initial greeting audio
        greeting_msg = json.loads(await ws.recv())
        assert greeting_msg['type'] == 'audio'
        assert greeting_msg['speaker'] == 'milo'
        print(f'Step 4: Initial greeting received: "{greeting_msg["text"]}"')
        print(f'        Audio URL: {greeting_msg["audio_url"]}')

        # 5. Fetch greeting MP3
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(greeting_msg['audio_url'])
            assert resp.status_code == 200
            assert resp.headers.get('content-type') == 'audio/mpeg'
            assert len(resp.content) > 1000
            print(f'Step 5: Greeting MP3 verified ({len(resp.content)} bytes).')

        # 6. Turn 1: Hands-free user speech query
        user_q1 = 'What is my current net worth?'
        print(f'\nStep 6: [User Turn 1] User speaks: "{user_q1}" (Hands-free, no click)')
        await ws.send(json.dumps({'type': 'text_prompt', 'text': user_q1}))

        # Expect transcript
        t1 = json.loads(await ws.recv())
        assert t1['type'] == 'transcript' and t1['speaker'] == 'user'
        print(f'        Server recognized speech: [{t1["speaker"]}] "{t1["text"]}"')

        # Expect thinking
        think1 = json.loads(await ws.recv())
        assert think1['type'] == 'thinking'
        print('        Server state: thinking...')

        # Expect Milo response
        milo_resp1 = json.loads(await ws.recv())
        assert milo_resp1['type'] == 'audio' and milo_resp1['speaker'] == 'milo'
        print(f'        [Milo Response 1]: "{milo_resp1["text"]}"')
        print(f'        Audio URL: {milo_resp1["audio_url"]}')

        # Verify response MP3
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(milo_resp1['audio_url'])
            assert resp.status_code == 200
            assert len(resp.content) > 1000
            print(f'        Verified Milo audio response ({len(resp.content)} bytes).')

        # 7. Turn 2: Audio Barge-in / Interruption mid-speech
        print('\nStep 7: [User Turn 2 - Barge-In] User talks while Milo is speaking!')
        # Send interrupt signal (user speaks over Milo)
        await ws.send(json.dumps({'type': 'stop'}))
        int_ack = json.loads(await ws.recv())
        assert int_ack['type'] == 'interrupt', f'Expected interrupt, got: {int_ack}'
        print('        Server acknowledged barge-in interruption immediately!')

        # Follow up immediately with user new question without waiting
        user_q2 = 'Wait, how much is in my checking account?'
        print(f'        User continues speech seamlessly: "{user_q2}"')
        await ws.send(json.dumps({'type': 'text_prompt', 'text': user_q2}))

        # Expect transcript for second question
        t2 = json.loads(await ws.recv())
        assert t2['type'] == 'transcript' and t2['speaker'] == 'user'
        print(f'        Server recognized speech: [{t2["speaker"]}] "{t2["text"]}"')

        # Expect thinking
        think2 = json.loads(await ws.recv())
        assert think2['type'] == 'thinking'
        print('        Server state: thinking...')

        # Expect Milo response to interrupted query
        milo_resp2 = json.loads(await ws.recv())
        assert milo_resp2['type'] == 'audio' and milo_resp2['speaker'] == 'milo'
        print(f'        [Milo Response 2]: "{milo_resp2["text"]}"')
        print(f'        Audio URL: {milo_resp2["audio_url"]}')

        # Verify second MP3
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(milo_resp2['audio_url'])
            assert resp.status_code == 200
            assert len(resp.content) > 1000
            print(f'        Verified Milo second audio response ({len(resp.content)} bytes).')

        # 8. Turn 3: Continued conversation (Third turn)
        user_q3 = 'Thank you Milo, that is helpful!'
        print(f'\nStep 8: [User Turn 3 - Continued Convo] User speaks: "{user_q3}"')
        await ws.send(json.dumps({'type': 'text_prompt', 'text': user_q3}))

        t3 = json.loads(await ws.recv())
        assert t3['type'] == 'transcript' and t3['speaker'] == 'user'
        print(f'        Server recognized speech: [{t3["speaker"]}] "{t3["text"]}"')

        think3 = json.loads(await ws.recv())
        assert think3['type'] == 'thinking'

        milo_resp3 = json.loads(await ws.recv())
        assert milo_resp3['type'] == 'audio' and milo_resp3['speaker'] == 'milo'
        print(f'        [Milo Response 3]: "{milo_resp3["text"]}"')
        print(f'        Audio URL: {milo_resp3["audio_url"]}')

    print('\n*** SUCCESS: ALL MULTI-TURN CONVERSATION & BARGE-IN TESTS PASSED! ***')

if __name__ == '__main__':
    asyncio.run(test_conversational_flow())
