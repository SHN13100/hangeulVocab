"""Integration test with a temporary project and a real local HTTP server."""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import urllib.request
import urllib.error
sys.path.insert(0,str(Path(__file__).parent/'admin-local'))
import server

def main():
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp);data=root/'data';data.mkdir()
        def cfg(id,name):
            return {'id':id,'name':name,'l1':{'name':'toto','ignoreCase':True,'ignoreAccents':False},'l2':{'name':'tata','ignoreCase':True,'ignoreAccents':False},'features':{'vocabulary':True,'conjugation':True,'revision':True}}
        original={'exclusions.json':[], 'classes.json':[cfg(1,'Coréen'),cfg(2,'Test')], 'vocabulary.json':[{'id':7,'classId':1,'l1':['apprendre'],'l2':['배우다'],'conjugable':True}], 'conjugations.json':{'temps':[{'id':8,'classId':1,'nom':'Présent'}],'conjugaisons':[{'wordId':7,'temps':[{'tempsId':8,'l2':['배워요']}]}]},'revision.json':{'categories':[{'id':3,'classId':1,'nom':'Grammaire'}],'fiches':[{'id':4,'classId':1,'titre':'Test','content':'<p>Test</p>'}]}}
        for name,val in original.items():(data/name).write_text(json.dumps(val,ensure_ascii=False),encoding='utf-8')
        assert json.loads((data/'vocabulary.json').read_text())[0]['conjugable'] is True
        http=server.HTTPServer(('127.0.0.1',0),server.Handler);http.root=root;http.backup_dir=root/'backups';thread=threading.Thread(target=http.serve_forever,daemon=True);thread.start();base=f'http://127.0.0.1:{http.server_port}'
        def request(kind,cid=None,body=None,expect=200):
            path='/api/'+kind+(f'?classId={cid}' if cid else '')
            req=urllib.request.Request(base+path,data=None if body is None else json.dumps(body).encode(),headers={'Origin':base,'X-Editor-Token':server.TOKEN,'Content-Type':'application/json'})
            try:
                with urllib.request.urlopen(req) as r:assert r.status==expect;return json.load(r)
            except urllib.error.HTTPError as e:assert e.code==expect,(e.code,e.read());return json.load(e)
        def save(kind,cid,entity,item,expect=200,version=None):
            return request(kind,cid,{'version':version or request(kind,cid)['version'],'entity':entity,'item':item},expect)
        try:
            assert len(request('classes')['data'])==2
            for asset in ('/i18n.js','/app-config.js','/locales/fr.json','/locales/en.json'):
                with urllib.request.urlopen(base+asset) as response:
                    assert response.status==200
                    if asset.endswith('.json'):
                        assert 'admin.title' in json.load(response)
                    elif asset=='/i18n.js':assert b'export function t(' in response.read()
                    elif asset=='/app-config.js':assert b'APP_NAME' in response.read()
            # The HTML must allow the shared same-origin logo to render, not just serve it.
            with urllib.request.urlopen(base+'/') as response:
                policy = {part.strip().split()[0]: part.strip().split()[1:]
                          for part in response.headers['Content-Security-Policy'].split(';') if part.strip()}
                assert policy['default-src'] == ["'none'"]
                assert policy['img-src'] == ["'self'"]
                assert policy['connect-src'] == ["'self'"]
                assert policy['frame-ancestors'] == ["'none'"]
                assert b'src="./icons/logo.svg"' in response.read()
            with urllib.request.urlopen(base+'/icons/logo.svg') as response:
                assert response.status==200
                assert response.headers.get_content_type()=='image/svg+xml'
                assert response.read()==(Path(server.HERE).parent/'icons/logo.svg').read_bytes()
            for forbidden in ('/icons/private.svg','/admin-local/server.py','/data/classes.json','/locales/de.json','/word-policy.js','/legacy-compat.js','/progress-migration.js'):
                try:urllib.request.urlopen(base+forbidden)
                except urllib.error.HTTPError as error:assert error.code==404
                else:raise AssertionError(forbidden)
            assert request('vocabulary',1)['data'][0]['id']==7
            assert request('vocabulary',2)['data']==[]
            old_version=request('vocabulary',1)['version'];word=save('vocabulary',2,'word',{'l1':['France'],'l2':['Paris']});wid=word['id'];assert wid==8 and word['data'][0]['classId']==2 and word['data'][0]['conjugable'] is False
            assert request('vocabulary',1)['data'][0]['id']==7
            assert save('vocabulary',2,'word',{'id':7,'l1':['Oops']},400)['errorKey']=='admin.error.missingEntry'
            assert save('vocabulary',1,'word',{'id':7,'l1':['Oops']},409,old_version)['errorKey']=='admin.error.stale'
            t=save('conjugations',2,'tense',{'nom':'Temps test'})['id'];assert server.valid_id(t) and t!=8
            save('conjugations',2,'conjugation',{'wordId':wid,'tempsId':8,'l1':['France'],'l2':['Paris']},400)
            save('conjugations',2,'conjugation',{'wordId':7,'tempsId':t,'l1':['France'],'l2':['Paris']},400)
            save('conjugations',2,'conjugation',{'wordId':wid,'tempsId':t,'l1':['France'],'l2':['Paris']})
            assert request('conjugations',1)['data']['conjugaisons'][0]['wordId']==7
            c=save('revision',2,'category',{'nom':'Catégorie test'})['id'];assert c==4
            save('revision',2,'sheet',{'titre':'Test','content':'<p>Test</p>','categoryId':3},400)
            save('revision',2,'sheet',{'titre':'Test','content':'<p>Test</p>','categoryId':c})
            assert len(request('revision',1)['data']['fiches'])==1
            assert len(list((root/'backups').glob('*.json')))==5
            # Sheet-only description limit; reject oversized writes without touching data.
            sheet_id=request('revision',2)['data']['fiches'][0]['id']
            for description in ('x'*201, '한'*201, '😀'*101):
                before=(data/'revision.json').read_bytes()
                error=save('revision',2,'sheet',{'id':sheet_id,'description':description},400)
                assert error['errorKey']=='admin.error.sheetDescriptionLength' and error['errorParams']=={'max':200}
                assert (data/'revision.json').read_bytes()==before
            for description in ('한'*200, '😀'*100, ''):
                saved=save('revision',2,'sheet',{'id':sheet_id,'description':description})
                assert saved['data']['fiches'][0]['description']==description
            # Historical oversized descriptions stay readable and are not truncated.
            revision=json.loads((data/'revision.json').read_text());revision['fiches'][0]['description']='a'*201
            (data/'revision.json').write_text(json.dumps(revision,ensure_ascii=False),encoding='utf-8')
            assert request('revision',1)['data']['fiches'][0]['description']=='a'*201
            save('revision',2,'category',{'nom':'Autre catégorie'})
            assert request('revision',1)['data']['fiches'][0]['description']=='a'*201
            save('revision',1,'sheet',{'id':4,'description':'Raccourcie'})
            assert request('revision',1)['data']['fiches'][0]['description']=='Raccourcie'
            # Optional two-direction assessment; old vocabulary remains valid.
            assert 'selfAssessment' not in request('vocabulary',1)['data'][0]
            assert request('vocabulary',2)['data'][0]['selfAssessment']=={'l1':False,'l2':False}
            for assessment in ({'l1':True,'l2':True},{'l1':True,'l2':False},{'l1':False,'l2':False}):
                saved=save('vocabulary',2,'word',{'id':wid,'selfAssessment':assessment})
                assert saved['data'][0]['selfAssessment']==assessment
            for assessment in (True,None,{}, {'l1':True}, {'l1':1,'l2':False}, {'l1':False,'l2':False,'extra':True}):
                before=(data/'vocabulary.json').read_bytes()
                assert save('vocabulary',2,'word',{'id':wid,'selfAssessment':assessment},400)['errorKey']=='admin.error.wordSelfAssessment'
                assert (data/'vocabulary.json').read_bytes()==before
            # Vocabulary description limit and unchanged array/string schema.
            for description in ('x'*201, '한'*201, '😀'*101):
                before=(data/'vocabulary.json').read_bytes()
                error=save('vocabulary',2,'word',{'id':wid,'description':description},400)
                assert error['errorKey']=='admin.error.wordDescriptionLength' and error['errorParams']=={'max':200}
                assert (data/'vocabulary.json').read_bytes()==before
            for description in ('한'*200, '😀'*100, ''):
                saved=save('vocabulary',2,'word',{'id':wid,'description':description})
                assert saved['data'][0]['description']==description
            saved=save('vocabulary',2,'word',{'id':wid,'l1':['France','République française'],'l2':['Paris'],'exemple':{'l1':'Exemple','l2':'Exemple 2'}})['data'][0]
            assert saved['id']==wid and saved['l1']==['France','République française'] and saved['exemple']['l1']=='Exemple'
            # One multiline formulation is still one array element; examples stay strings.
            multiline=['Une notion\navec une deuxième ligne', 'Autre formulation']
            examples={'l1':'Premier exemple\nDeuxième ligne','l2':'Exemple 2'}
            saved=save('vocabulary',2,'word',{'id':wid,'l1':multiline,'exemple':examples})['data'][0]
            assert saved['l1']==multiline and saved['exemple']==examples
            reloaded=request('vocabulary',2)['data'][0]
            assert reloaded['l1']==multiline and reloaded['exemple']==examples
            vocabulary=json.loads((data/'vocabulary.json').read_text());vocabulary[0]['description']='a'*201
            (data/'vocabulary.json').write_text(json.dumps(vocabulary,ensure_ascii=False),encoding='utf-8')
            assert request('vocabulary',1)['data'][0]['description']=='a'*201
            save('vocabulary',2,'word',{'id':wid,'description':'Autre classe'})
            assert request('vocabulary',1)['data'][0]['description']=='a'*201
            save('vocabulary',1,'word',{'id':7,'description':'Raccourcie'})
            # Toggling eligibility writes only vocabulary, never linked forms.
            before=(data/'conjugations.json').read_bytes()
            disabled=save('vocabulary',1,'word',{'id':7,'conjugable':False})['data'][0]
            assert disabled['conjugable'] is False and 'type' not in disabled
            assert request('conjugations',1)['data']['conjugaisons'][0]['wordId']==7
            assert save('vocabulary',1,'word',{'id':7,'conjugable':'false'},400)['errorKey']=='admin.error.wordConjugable'
            enabled=save('vocabulary',1,'word',{'id':7,'conjugable':True})['data'][0]
            assert enabled['conjugable'] is True and 'type' not in enabled
            assert (data/'conjugations.json').read_bytes()==before
            # Deleting a tense cascades through every word in its class, not through vocabulary or other classes.
            shared=save('conjugations',1,'tense',{'nom':'À supprimer'})['id']
            other_word=save('vocabulary',1,'word',{'l1':['manger'],'l2':['먹다'],'conjugable':True})['id']
            save('conjugations',1,'conjugation',{'wordId':7,'tempsId':shared,'l1':['appris'],'l2':['배웠어요']})
            save('conjugations',1,'conjugation',{'wordId':other_word,'tempsId':shared,'l1':[],'l2':['먹었어요']})
            save('vocabulary',1,'word',{'id':other_word,'conjugable':False})
            before=(data/'conjugations.json').read_bytes();vocab_before=(data/'vocabulary.json').read_bytes()
            other_class=request('conjugations',2)['data'];old_version=request('conjugations',1)['version']
            for cid,item,code,key in [(2,{'id':shared,'confirmName':'À supprimer'},400,'admin.error.missingEntry'),(1,{'id':shared,'confirmName':'wrong'},400,'admin.error.deleteConfirmation'),(1,{'id':True,'confirmName':'À supprimer'},400,'admin.error.id')]:
                assert save('conjugations',cid,'deleteTense',item,code)['errorKey']==key
                assert (data/'conjugations.json').read_bytes()==before
            assert save('conjugations',1,'deleteTense',{'id':shared,'confirmName':'À supprimer'},409,'stale')['errorKey']=='admin.error.stale'
            result=save('conjugations',1,'deleteTense',{'id':shared,'confirmName':'À supprimer'},version=old_version)
            assert (root/'backups'/result['backup']).read_bytes()==before
            assert result['data']['temps']==[{'id':8,'classId':1,'nom':'Présent'}]
            assert result['data']['conjugaisons']==[{'wordId':7,'temps':[{'tempsId':8,'l2':['배워요']}]}]
            assert request('conjugations',2)['data']==other_class
            assert (data/'vocabulary.json').read_bytes()==vocab_before
            assert save('conjugations',1,'deleteTense',{'id':shared,'confirmName':'À supprimer'},400)['errorKey']=='admin.error.missingEntry'
            replacement=save('conjugations',1,'tense',{'nom':'À supprimer'})['id'];assert replacement not in (shared,8,t)
            save('conjugations',1,'deleteTense',{'id':replacement,'confirmName':'À supprimer'})
            assert request('vocabulary',None,expect=400)['errorKey']=='admin.error.selectClass'
            # Class administration: blank optional code, no cross-class changes, archive/restore, delete.
            def change(action,item,expect=200,version=None):
                return request('classes',body={'version':version or request('classes')['version'],'entity':action,'item':item},expect=expect)
            cfg={'name':'Toto','l1':{'name':'Question','ignoreCase':True,'ignoreAccents':False,'code':''},'l2':{'name':'Réponse','ignoreCase':False,'ignoreAccents':False},'features':{'vocabulary':True,'conjugation':False,'revision':False}}
            old=request('classes')['version'];result=change('create',cfg);newid=result['id'];assert newid not in (1,2)
            created=next(x for x in result['data'] if x['id']==newid);assert 'code' not in created['l1']
            assert request('vocabulary',newid)['data']==[]
            change('update',{'id':newid,'name':'Renamed'},409,old)
            change('update',{'id':newid,'l2':{'code':'bad code'}},400)
            change('update',{'id':newid,'features':dict.fromkeys(cfg['features'],False)},400)
            change('update',{'id':newid,'name':'Renamed','l2':{'code':'zh'}})
            assert next(x for x in change('archive',{'id':newid})['data'] if x['id']==newid)['archived'] is True
            assert next(x for x in change('restore',{'id':newid})['data'] if x['id']==newid)['archived'] is False
            change('delete',{'id':newid,'confirmName':'wrong'},400)
            # Exclusions use their own file, class scope, optimistic version and rollback.
            assert request('exclusions',1)['data']==[]
            v=request('exclusions',1)['version']
            save('exclusions',1,'exclusion',{'wordId':7,'excluded':True},version=v)
            assert request('exclusions',1)['data']==[{'classId':1,'wordId':7}]
            assert request('exclusions',2)['data']==[]
            save('exclusions',2,'exclusion',{'wordId':7,'excluded':True},400)
            save('exclusions',1,'exclusion',{'wordId':7,'excluded':False},409,version=v)
            save('exclusions',1,'exclusion',{'wordId':7,'excluded':False})
            assert request('exclusions',1)['data']==[]
            word=request('vocabulary',2)['data'][0];v=request('vocabulary',2)['version'];ev=request('exclusions',2)['version']
            result=request('vocabulary',2,{'version':v,'exclusionsVersion':ev,'entity':'word','item':{'id':word['id'],'trainingExcluded':True}})
            assert result['exclusions']==[{'classId':2,'wordId':word['id']}]
            assert result['data'][0]==word
            assert 'trainingExcluded' not in result['data'][0]
            save('exclusions',1,'exclusion',{'wordId':7,'excluded':True})
            # Tense exclusions can be changed without touching any linked forms, including other classes.
            original_conj=request('conjugations',1)['data'];other_class=request('conjugations',2)['data']
            previous_version=request('conjugations',1)['version'];before=(data/'conjugations.json').read_bytes()
            updated=save('conjugations',1,'tense',{'id':8,'trainingExcluded':True},version=previous_version)
            assert updated['data']['temps'][0]['trainingExcluded'] is True
            assert updated['data']['conjugaisons']==original_conj['conjugaisons']
            assert (root/'backups'/updated['backup']).read_bytes()==before
            assert request('conjugations',2)['data']==other_class
            assert save('conjugations',2,'tense',{'id':8,'trainingExcluded':False},400)['errorKey']=='admin.error.missingEntry'
            assert save('conjugations',1,'tense',{'id':8,'trainingExcluded':False},409,previous_version)['errorKey']=='admin.error.stale'
            for bad in (None,1,'false',{}):
                before=(data/'conjugations.json').read_bytes()
                assert save('conjugations',1,'tense',{'id':8,'trainingExcluded':bad},400)['errorKey']=='admin.error.tenseExclusion'
                assert (data/'conjugations.json').read_bytes()==before
            assert save('conjugations',1,'tense',{'id':8,'nom':'Présent renommé'})['data']['temps'][0]['trainingExcluded'] is True
            updated=save('conjugations',1,'tense',{'id':8,'nom':'Présent','trainingExcluded':False})['data']
            assert updated['temps'][0]['trainingExcluded'] is False
            assert updated['conjugaisons']==original_conj['conjugaisons']
            # Optional groups: create, rename, assign, detach, reject cross-class and stale writes.
            original_conj=request('conjugations',1)['data']
            g1=save('conjugations',1,'tenseGroup',{'nom':'Indicatif'})['id']
            g2=save('conjugations',2,'tenseGroup',{'nom':'Autre classe'})['id']
            assert request('conjugations',1)['data']['groups']==[{'id':g1,'classId':1,'nom':'Indicatif'}]
            assert request('conjugations',2)['data']['groups']==[{'id':g2,'classId':2,'nom':'Autre classe'}]
            for bad,key in [(g2,'admin.error.crossTenseGroup'),(0,'admin.error.tenseGroupRef'),(True,'admin.error.tenseGroupRef'),('1','admin.error.tenseGroupRef')]:
                before=(data/'conjugations.json').read_bytes()
                assert save('conjugations',1,'tense',{'id':8,'groupId':bad},400)['errorKey']==key
                assert (data/'conjugations.json').read_bytes()==before
            previous=request('conjugations',1)['version']
            saved=save('conjugations',1,'tense',{'id':8,'groupId':g1})
            assert saved['data']['temps'][0]['groupId']==g1
            assert saved['data']['conjugaisons']==original_conj['conjugaisons']
            assert save('conjugations',1,'tenseGroup',{'id':g1,'nom':'Renommé'},409,previous)['errorKey']=='admin.error.stale'
            assert save('conjugations',2,'tenseGroup',{'id':g1,'nom':'Intrus'},400)['errorKey']=='admin.error.missingEntry'
            assert save('conjugations',1,'tenseGroup',{'id':g1,'nom':'Renommé'})['data']['groups'][0]['nom']=='Renommé'
            before=(data/'conjugations.json').read_bytes()
            assert save('conjugations',1,'deleteTenseGroup',{'id':g1,'confirmName':'Indicatif'},400)['errorKey']=='admin.error.deleteConfirmation'
            assert (data/'conjugations.json').read_bytes()==before
            result=save('conjugations',1,'deleteTenseGroup',{'id':g1,'confirmName':'Renommé'})
            assert result['data']['groups']==[] and result['data']['temps'][0]['groupId'] is None
            assert result['data']['conjugaisons']==original_conj['conjugaisons']
            assert (root/'backups'/result['backup']).read_bytes()==before
            save('conjugations',2,'tense',{'id':t,'groupId':g2})
            # Class-wide pronoun pairing: preserve positional blanks and all existing text.
            def pronouns(cid,enabled,expect=200,cv=None,version=None):
                return request('classes',body={'version':version or request('classes')['version'],'conjugationsVersion':cv or request('conjugations',cid)['version'],'entity':'pronouns','item':{'id':cid,'enabled':enabled}},expect=expect)
            before_other=request('conjugations',2)['data']
            before_class=(data/'classes.json').read_bytes();before_conj=(data/'conjugations.json').read_bytes()
            assert pronouns(1,True,409,cv='stale')['errorKey']=='admin.error.stale'
            assert pronouns(1,'true',400)['errorKey']=='admin.error.pronounSetting'
            assert pronouns(newid,True,400,cv='unused')['errorKey']=='admin.error.pronounSetting'
            assert (data/'classes.json').read_bytes()==before_class and (data/'conjugations.json').read_bytes()==before_conj
            # Existing partial data is padded, never reassigned or truncated.
            result=pronouns(1,True)
            assert next(c for c in result['data'] if c['id']==1)['conjugationByPronoun'] is True
            assert result['conjugations']['conjugaisons'][0]['temps'][0]['l1']==['']
            assert result['conjugations']['conjugaisons'][0]['temps'][0]['l2']==['배워요']
            assert request('conjugations',2)['data']==before_other
            result=save('conjugations',1,'conjugation',{'wordId':7,'tempsId':8,'paired':True,'l1':['Je mange','Tu manges','','','Ils mangent'],'l2':['먹어요','','먹어요','','먹어요']})
            forms=result['data']['conjugaisons'][0]['temps'][0]
            assert forms['l1']==['Je mange','Tu manges','','Ils mangent'] and forms['l2']==['먹어요','','먹어요','먹어요']
            before_conj=(data/'conjugations.json').read_bytes()
            for left,right,key in [(['a','b'],['x'],'admin.error.pronounPairs'),([''],[''],'admin.error.requiredForm'),([None],['x'],'admin.error.invalidForms')]:
                assert save('conjugations',1,'conjugation',{'wordId':7,'tempsId':8,'paired':True,'l1':left,'l2':right},400)['errorKey']==key
                assert (data/'conjugations.json').read_bytes()==before_conj
            assert save('conjugations',1,'conjugation',{'wordId':7,'tempsId':8,'paired':False,'l1':['a'],'l2':['b']},409)['errorKey']=='admin.error.stale'
            pronouns(1,False);assert (data/'conjugations.json').read_bytes()==before_conj
            assert request('conjugations',1)['data']['conjugaisons'][0]['temps'][0]==forms
            pronouns(1,True);assert (data/'conjugations.json').read_bytes()==before_conj
            assert request('conjugations',2)['data']==before_other
            # A second-file failure rolls back conversion, including the class setting.
            pronouns(1,False)
            save('conjugations',1,'conjugation',{'wordId':7,'tempsId':8,'paired':False,'l1':['a','b'],'l2':['x']})
            before_class=(data/'classes.json').read_bytes();before_conj=(data/'conjugations.json').read_bytes();replace=server.replace_bytes
            def fail_class(path,payload):
                if path.name=='classes.json':raise OSError('injected failure')
                return replace(path,payload)
            server.replace_bytes=fail_class
            try:pronouns(1,True,400)
            finally:server.replace_bytes=replace
            assert (data/'classes.json').read_bytes()==before_class and (data/'conjugations.json').read_bytes()==before_conj
            pronouns(1,True)
            assert request('conjugations',1)['data']['conjugaisons'][0]['temps'][0]['l2']==['x','']
            # Deleting class 2 removes all of its dependent resources, preserving class 1.
            before={k:request(k,1)['data'] for k in ('vocabulary','revision','conjugations','exclusions')}
            # Inject a failure after the first replace and verify rollback of every file.
            originals={p:p.read_bytes() for p in data.glob('*.json')};replace=server.replace_bytes
            def fail_once(path,payload):
                if path.name=='conjugations.json':raise OSError('injected failure')
                return replace(path,payload)
            server.replace_bytes=fail_once
            try:change('delete',{'id':2,'confirmName':'Test'},400)
            finally:server.replace_bytes=replace
            assert all(p.read_bytes()==raw for p,raw in originals.items())
            change('delete',{'id':2,'confirmName':'Test'});assert all(request(k,1)['data']==v for k,v in before.items())
            assert request('vocabulary',2,expect=400)['errorKey']=='admin.error.missingClass'
            assert all(e['classId']!=2 for e in json.loads((data/'exclusions.json').read_text()))
            for k in ('vocabulary','revision','conjugations'):assert request(k,newid)['data']==([] if k=='vocabulary' else {'categories':[],'fiches':[]} if k=='revision' else {'groups':[],'temps':[],'conjugaisons':[]})
            change('delete',{'id':newid,'confirmName':'Renamed'})
            change('delete',{'id':1,'confirmName':next(x for x in request('classes')['data'] if x['id']==1)['name']})
            assert request('classes')['data']==[]
            assert change('create',cfg)['id']!=1

        finally:http.shutdown();http.server_close();thread.join()
        print('HTTP, classe vide, création, identifiants globaux, sauvegardes, refus des relations croisées et des versions périmées : OK')
if __name__=='__main__':main()
