#!/usr/bin/python3
"""Local stdio stand-ins. Verify that each provider gets ordered PNG bytes."""
import base64
import json
import os
from pathlib import Path
import sys

root = Path(__file__).parent
args = sys.argv[1:]
agent = Path(__file__).name
expected = [(root / f'{n}.png').read_bytes() for n in range(1,6)]

def send(**packet):
    print(json.dumps(packet,ensure_ascii=False),flush=True)

def check(blocks):
    assert len(blocks) == 6 and blocks[0]['type'] == 'text'
    assert '采纳这些建议' in blocks[0]['text'] and str(root) not in blocks[0]['text']
    for block,original in zip(blocks[1:],expected):
        assert block['type']=='image'
        src=block.get('source',block)
        if agent=='codebuddy':
            assert src['type']=='base64' and src['media_type']=='image/png'
        else:
            assert src['mimeType']=='image/png'
        assert base64.b64decode(src['data'],validate=True)==original

if agent=='codebuddy':
    assert args[args.index('--tools')+1]=='' and '--no-session-persistence' in args
    event=json.loads(input())
    assert event['type']=='user' and event['message']['role']=='user'
    check(event['message']['content'])
    send(type='result',subtype='success',result='收到五张')
elif agent=='codex':
    assert [Path(args[i+1]).read_bytes() for i,x in enumerate(args) if x=='--image']==expected
    assert '采纳这些建议' in sys.stdin.read()
    Path(args[args.index('--output-last-message')+1]).write_text('收到五张')
elif 'acp' not in args:
    assert json.loads(input())['message']['content']=='仅文字'
    send(event='result',result=dict(status='SUCCESS',response='收到文字'))
else:
    assert '--sandbox' in args and '--include-default-customizations=false' in args
    settings=json.loads(args[args.index('--settings')+1])
    assert not settings['useG1Credits'] and 'read_file(*)' in settings['permissions']['deny']
    mode=(root/'mode').read_text()
    def request(name):
        req=json.loads(input())
        assert req['method']==name
        return req['id'],req['params']
    def result(i,**data):
        send(jsonrpc='2.0',id=i,result=data)
    i,_=request('initialize')
    result(i,protocolVersion=1,agentCapabilities={'promptCapabilities':{'image':mode!='unsupported'}})
    if mode=='unsupported':
        if sys.stdin.read(): (root/'unexpected').touch()
        sys.exit()
    i,params=request('session/new')
    assert Path(params['cwd']).samefile(os.getcwd()) and params['mcpServers']==[]
    result(i,sessionId='synthetic',models={'currentModelId':'default'})
    if mode=='selected':
        i,params=request('session/set_model')
        assert params['modelId']=='gemini-4-neon-high'
        result(i)
    i,params=request('session/set_mode')
    assert params['modeId']=='plan'
    result(i)
    i,params=request('session/prompt')
    check(params['prompt'])
    send(jsonrpc='2.0',id=i,method='session/request_permission',params={})
    assert json.loads(input())['result']['outcome']['outcome']=='cancelled'
    for session,kind,part in [('other','agent_message_chunk','错误'),('synthetic','agent_thought_chunk','忽略'),
                              ('synthetic','agent_message_chunk','收到'),('synthetic','agent_message_chunk','五张')]:
        update=dict(sessionUpdate=kind,content=dict(type='text',text=part))
        send(jsonrpc='2.0',method='session/update',params=dict(sessionId=session,update=update))
    result(i,stopReason='cancelled' if mode=='partial' else 'end_turn')
