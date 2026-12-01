import importlib.util
import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile

path = Path(__file__).resolve().parent / 'migrate-conjugable.py'
spec = importlib.util.spec_from_file_location('migration', path)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def main():
    side = {'name':'Test','ignoreCase':True,'ignoreAccents':False}
    classes = [{'id':i,'name':str(i),'l1':side,'l2':side,'features':{'vocabulary':True,'conjugation':i==1,'revision':True},'archived':i==2} for i in (1,2)]
    words = [{'id':i,'classId':1 if i<8 else 2,'l1':['A'],'l2':['B'],'description':'test','exemple':{'l1':'X'},'extra':{'value':1},**extra} for i,extra in enumerate([
        {'type':'verb'}, {'type':'adjective'}, {'type':' COPULE '}, {'type':'noun'}, {}, {'type':'verb','conjugable':False}, {'type':'noun','conjugable':True}, {'type':'custom'}, {'type':'adjectif'}],1)]
    conj = {'temps':[{'id':1,'classId':1,'nom':'T'},{'id':2,'classId':2,'nom':'T'}], 'conjugaisons':[{'wordId':i,'temps':[{'tempsId':1 if i<8 else 2,'l2':['C']}]} for i in (5,6,8)]}
    before=copy.deepcopy((words,conj,classes))
    result=m.convert(words,conj,classes)
    assert [w['conjugable'] for w in result]==[True,True,True,False,True,False,True,True,True]
    for old,new in zip(words,result):
        assert 'type' not in new and type(new['conjugable']) is bool
        assert {k:v for k,v in old.items() if k not in ('type','conjugable')}=={k:v for k,v in new.items() if k!='conjugable'}
    assert (words,conj,classes)==before
    assert m.convert(result,conj,classes)==result
    for corrupt in ['false',None,1]:
        invalid=copy.deepcopy(words);invalid[0]['conjugable']=corrupt
        try:m.convert(invalid,conj,classes)
        except ValueError:pass
        else:raise AssertionError(corrupt)
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp);data=root/'data';data.mkdir()
        for name,value in [('vocabulary',words),('conjugations',conj),('classes',classes)]:
            (data/(name+'.json')).write_text(json.dumps(value),encoding='utf-8')
        original={p:p.read_bytes() for p in data.iterdir()}
        cmd=[sys.executable,str(path),'--root',tmp]
        subprocess.run(cmd,check=True)
        output=root/'data-migration-conjugable'/'vocabulary.json'
        assert json.loads(output.read_text())==result
        raw=output.read_bytes()
        assert subprocess.run(cmd,capture_output=True).returncode!=0
        assert raw==output.read_bytes() and all(p.read_bytes()==b for p,b in original.items())
    print('Migration: explicit booleans, legacy types, linked words, archived classes, idempotence, invalid values, original data intact: OK')

if __name__=='__main__':main()
