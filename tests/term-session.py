#!/usr/bin/python3
from pathlib import Path
import sys,json,uuid
root=Path(__file__).resolve().parent
args=sys.argv[1:]
op=' '.join(args[:2])
mode=(root/'mode').read_text()
record=root/'session'
sid=record.read_text() if record.exists() else ''
def arg(key):return args[args.index(key)+1]
def count(event):
    with (root/event).open('a') as f:f.write('1')
def fail(code):
    print(json.dumps(dict(error=dict(code=code,data=dict(effectsApplied=False)))))
    sys.exit(1)
assert arg('--environment')=='local'
ws=dict(path=str(root),id='fixture',repoId='repo',worktreeId='fixture',isMainWorktree=True,projectId='mock',repo='Fixture',address=dict(environment='local',worktree='identity:mock'))
if op=='worktree ps':result=dict(worktrees=[ws],truncated=False)
elif op=='worktree show':result=dict(worktree=ws)
elif op=='agent installed':result=dict(agents=[dict(id='codex')])
elif op=='agent launch':
    assert arg('--worktree')=='identity:mock' and arg('--agent')=='codex'
    count('launches')
    sid=str(uuid.uuid4())
    record.write_text(sid)
    result=dict(outcome=dict(kind='structured',sessionId=sid),worktreeId='fixture')
elif op=='agent show':
    assert args[2]=='orca_session_id:'+sid
    if mode=='unknown':fail('agent_unknown')
    if mode=='disconnected':fail('runtime_unavailable')
    place=dict(agent='codex',worktreeId='fixture',state='done')
    if mode=='moved':place['worktreeId']='other'
    if mode=='other-agent':place['agent']='codebuddy'
    if mode in ('working','blocked'):place['state']=mode
    result=dict(orcaSessionId=sid,kind='chat',places=[] if mode in ('closed','normal') else [place])
    if mode=='malformed':del result['places']
    if mode=='wrong-id':result.update(places=[],orcaSessionId='wrong')
elif op=='agent send':
    count('sends')
    text=arg('--text')
    assert args[2]=='orca_session_id:'+sid
    if '提取本文' in text:
        assert '只回答问题，不改文件' in text and 'note.md' in text
    else:
        assert '观测窗' in text and '取一段观测窗。' in text
        assert 'note.md' not in text and '请通读' not in text and str(root) not in text
        assert not list(root.glob('*.margin-*.md'))
    (root/'prompt').write_text(text)
    result=dict(status='accepted',receipt=dict(orcaSessionId=sid,requestId='r1'))
    if mode=='receipt':del result['receipt']
elif op=='agent wait':result=dict(status='done',turn='own',outcome='success',requestId='r1',orcaSessionId=sid)
elif op=='agent read':
    assert args[2]=='orca_session_id:'+sid
    text=(root/'prompt').read_text()
    answer='观测窗｜—｜采集信号的时间段。｜观测窗' if '提取本文' in text else '选取信号的一段时间。'
    result=dict(orcaSessionId=sid,kind='chat',state='done',agent='codex',entries=[
        dict(kind='message',role='user',text=text),dict(kind='message',role='assistant',text=answer)])
else:raise ValueError(op)
print(json.dumps(dict(result=result)))
