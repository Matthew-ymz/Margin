#!/usr/bin/python3
"""Strictly local Orca double. The fixture's own folder is its workspace."""
from pathlib import Path
import sys, json, re
root=Path(__file__).resolve().parent
args=sys.argv[1:]
action=' '.join(args[:2])
def arg(k): return args[args.index(k)+1]
assert arg('--environment')=='local'
sid='a5272ff8-0323-49af-bab2-338d68fcff0b'
row=dict(path=str(root),id='fixture',repoId='repo',worktreeId='fixture',isMainWorktree=True,projectId='mock',repo='Fixture',address=dict(environment='local',worktree='identity:mock'))
if action=='worktree ps': result=dict(worktrees=[row],truncated=False)
elif action=='worktree show':result=dict(worktree=row)
elif action=='agent installed':result=dict(agents=[dict(id='codex')])
elif action=='agent launch':result=dict(outcome=dict(kind='structured',sessionId=sid),worktreeId='fixture')
elif action=='agent send':
    text=arg('--text')
    if '聊天改稿验证' in text:
        assert '只改本轮工作稿' in text and '只回答问题，不改文件' not in text
        files=re.findall(r'`([^`]+)`',text)
        assert '.margin-' in files[0] and files[0]!='note.md'
        attachment=Path(files[1])
        assert attachment.parent.name.startswith('.margin-files-')
        assert attachment.read_text()=='chat source 672'
    else:assert '请通读并直接修改工作稿' in text
    with (root/'sends').open('a') as f:f.write('send\n')
    (root/'prompt').write_text(text)
    result=dict(status='accepted',receipt=dict(orcaSessionId=sid,requestId='r1'))
elif action=='agent wait':
    assert args[2]=='r1'
    if (root/'offline').exists():sys.exit(4)
    text=(root/'prompt').read_text()
    if (root/'pending').exists():
        (root/'pending').unlink()
        result=dict(status='timed_out')
    else:
        draft=root/re.search(r'`([^`]+)`',text)[1]
        draft.write_text('改写后的段落。\n')
        result=dict(status='done',outcome='success',turn='own',requestId='r1',orcaSessionId=sid)
elif action=='agent show':result=dict(places=[dict(agent='codex',worktreeId='fixture',state='working')])
elif action=='agent read':
    result=dict(orcaSessionId=sid,agent='codex',kind='chat',state='done',entries=[
      dict(kind='message',role='user',text=(root/'prompt').read_text()),
      dict(kind='message',role='assistant',text='已修改这一段。')])
else:raise ValueError(action)
print(json.dumps(dict(result=result)))
