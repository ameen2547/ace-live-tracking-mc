#!/usr/bin/env python3
"""Stage an additive patch against a fresh, owner-exported Apps Script HEAD.
Does not call clasp, edit input, deploy, or touch Google Sheets."""
import argparse, hashlib, re, shutil
from pathlib import Path

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--source',required=True,type=Path)
p.add_argument('--output',required=True,type=Path)
p.add_argument('--backup',required=True,type=Path)
a=p.parse_args()
src=a.source.resolve(); out=a.output.resolve(); backup=a.backup.resolve()
if not src.is_dir() or not (src/'Index.html').is_file():p.error('fresh Apps Script source with Index.html required')
if len({src,out,backup})!=3 or any(x in y.parents for x in (src,out,backup) for y in (src,out,backup) if x!=y):p.error('directories must be separate, non-nested')
if out.exists() or backup.exists():p.error('output and backup must not exist')
index=(src/'Index.html').read_bytes().decode('utf-8')
# Explicitly refuse to apply to an outdated repo checkout missing the live identity watermark.
if 'ace-watermark-js' not in index: p.error('screen watermark missing; obtain current live HEAD before proceeding')
if 'ace-global-document-engine' in index:p.error('already installed')
server=[q for q in src.iterdir() if q.suffix in ('.gs','.js') and q.is_file()]
found=[q for q in server if re.search(r'\bfunction\s+getWatermarkInfo\s*\(',q.read_text(encoding='utf-8'))]
if len(found)!=1:p.error('expected exactly one existing server getWatermarkInfo; reconcile live HEAD before patch')
old=re.compile(r'<script\b[^>]*\bid=["\']ace-export-watermark-js["\'][^>]*>[\s\S]*?</script\s*>',re.I)
if len(old.findall(index))>1:p.error('multiple legacy hook blocks')
index=old.sub('',index)
if '__aceExportWm' in index:p.error('unrecognized legacy hook; inspect manually')
pos=index.lower().rfind('</body>')
if pos<0:p.error('no closing body tag')
module=(Path(__file__).parent/'GlobalDocumentEngine.html').read_text(encoding='utf-8')
new=index[:pos]+'\n'+module+'\n'+index[pos:]
shutil.copytree(src,backup)
shutil.copytree(src,out)
(out/'Index.html').write_bytes(new.encode('utf-8'))
hashes=lambda root:{str(q.relative_to(root)):hashlib.sha256(q.read_bytes()).hexdigest() for q in root.rglob('*') if q.is_file()}
before=hashes(src); saved=hashes(backup); after=hashes(out)
assert before==saved, 'backup mismatch'
assert set(before)==set(after) and [k for k in before if before[k]!=after[k]]==['Index.html'], 'unexpected file changes'
print('Backup SHA256 verified for',len(before),'files')
print('Index.html before:',before['Index.html'])
print('Index.html after: ',after['Index.html'])
print('Staged only; no Apps Script write or deployment performed')
