#!/usr/bin/python3
"""Strictly local Orca double. The fixture's own folder is its workspace."""
from pathlib import Path
import sys, json, re
root=Path(__file__).resolve().parent
args=sys.argv[1:]
mode=(root/"mode").read_text()
action=' '.join(args[:2])
def arg(k): return args[args.index(k)+1]
assert arg('--environment')=='local'
sid='a5272ff8-0323-49af-bab2-338d68fcff0b'
row=dict(path=str(root),id='fixture',repoId='repo',worktreeId='fixture',isMainWorktree=True,projectId='mock',repo='Fixture',address=dict(environment='local',worktree='identity:mock'))
if action=='worktree ps': result=dict(worktrees=[row],truncated=False)
elif action=='worktree show':result=dict(worktree=row)
elif action=='agent installed':result=dict(agents=[dict(id='codex')])
elif action=='agent launch':
    with (root/'launches').open('a') as f:f.write('launch\n')
    result=dict(outcome=dict(kind='structured',sessionId=sid),worktreeId='fixture')
elif action=='agent send':
    text=arg('--text')
    if '聊天改稿验证' in text:
        assert '只改本轮工作稿' in text and '只回答问题，不改文件' not in text
        files=re.findall(r'`([^`]+)`',text)
        assert '.margin-' in files[0] and files[0]!='note.md'
        attachment=Path(files[1])
        assert attachment.parent.name.startswith('.margin-files-')
        assert attachment.read_text()=='chat source 672'
        assert '.margin-results-' not in text
    else:
        assert '请通读并直接修改工作稿' in text
        assert '结果单' in text and '补图 [批注' not in text and '改文「原句」' not in text
        sheet=Path(re.search(r'`([^`]+\.margin-results-[^`]+\.json)`',text)[1])
        packet=json.loads(sheet.read_text())
        assert sheet.parent==root and sheet.name=='.margin-results-'+packet['batch']+'.json'
        assert packet['schema']==1 and packet['version'].startswith('v')
        expected=2 if mode=='rename' and (root/'sends').exists() else 1
        assert f'批注 #{expected}' in text and packet['items']==[dict(id=expected,status='',evidence='')]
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
        if mode.startswith('supplement'):
            (root/'extra.svg').write_text((root/'one.svg').read_text().replace('r="10"', 'r="15"'))
            draft.write_text(draft.read_text()+'\n![长期预测](extra.svg)\n')
        elif mode=='image-only':
            pic=root/'one.svg'
            pic.write_text(pic.read_text().replace('r="10"', 'r="15"'))
        elif mode=='rename' and (root/'sends').read_text().count('send')==2:
            assert draft.name.startswith('改名后.margin-') and draft.read_text()=='改写后的段落。\n'
            draft.write_text('第二轮改文。\n')
        elif mode not in ('unchanged','open','no-op'):draft.write_text('改写后的段落。\n')
        if mode not in ('chat','unchanged'):
            sheet=Path(re.search(r'`([^`]+\.margin-results-[^`]+\.json)`',text)[1])
            packet=json.loads(sheet.read_text())
            evidence='extra.svg' if mode.startswith('supplement') else 'one.svg' if mode=='image-only' else draft.read_text().strip()
            packet['items'][0].update(status='done',evidence=evidence)
            if mode=='open':packet['items'][0].update(status='open',evidence='缺少对照组')
            if mode=='wrong-batch':packet['batch']='previous task'
            if mode=='duplicate':packet['items']*=2
            if mode=='missing-sheet':sheet.unlink()
            elif mode=='malformed':sheet.write_text('{')
            else:sheet.write_text(json.dumps(packet,ensure_ascii=False))
        result=dict(status='done',outcome='success',turn='own' if mode in ('wait','interrupt','chat') else 'shared',requestId='r1',orcaSessionId=sid)
        if mode=='wrong-id':result['requestId']='another'
        if mode=='wrong-session':result['orcaSessionId']='another'
        if mode=='failed':result['outcome']='failed'
        if mode in ('unproven','fenced','refused'):result['status']=mode
elif action=='agent show':result=dict(places=[dict(agent='codex',worktreeId='fixture',state='done' if mode=='rename' else 'working')])
elif action=='agent read':
    text=(root/'prompt').read_text()
    user=dict(kind='message',role='user',text=text)
    draft=re.search(r'`([^`]+)`',text)[1]
    msg=dict(kind='message',role='assistant',text='已修改这一段。')
    entries=[user,msg]
    if mode in ('shared','shared-interrupt','long','later','bad-history','unchanged','no-name'):
        entries=[user,dict(kind='message',role='assistant',text='要运行完整方案吗？'),
            dict(kind='message',role='user',text='同意运行完整方案。'),
            dict(kind='message',role='assistant',text='已修改这一段。'+draft)]
    if mode=='later':entries.extend([dict(kind='message',role='user',text='另一个问题'),dict(kind='message',role='assistant',text='不相关的回复')])
    if mode=='bad-history':user['text']='不匹配的请求。'
    if mode=='quote':entries=[user,dict(kind='message',role='user',text='同意'),dict(kind='message',role='assistant',text='批注 #1 改文「改写后的段落。」')]
    if mode.startswith('supplement'):
        msg['text']=draft+'\n已附上长期的结果。'
        entries=[user,dict(kind='message',role='user',text='保留原图'),msg]
    if mode=='no-name':entries[-1]=dict(kind='message',role='assistant',text='不相关的回复')
    limited=mode=='long' and arg('--limit')=='100'
    if limited:entries=entries[1:]
    result=dict(orcaSessionId=sid,agent='codex',kind='chat',state='done',limited=limited,entries=entries)
else:raise ValueError(action)
print(json.dumps(dict(result=result)))
