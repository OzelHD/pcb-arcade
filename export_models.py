"""Build local companion GLBs from a folder of KiCad projects. No network I/O."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
import tempfile

CACHE = 'PCB Arcade Models'
FORMATS = {'.stp', '.step', '.igs', '.iges', '.wrl'}


def locate_cli():
    cli = os.environ.get('KICAD_CLI') or shutil.which('kicad-cli')
    if cli:
        return Path(cli).resolve()
    if sys.platform == 'darwin':
        return Path('/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli')
    if sys.platform == 'win32':
        candidates = list((Path(os.environ['ProgramFiles'])/'KiCad').glob('*/bin/kicad-cli.exe'))
        if candidates:
            return max(candidates, key=lambda p: tuple(map(int, re.findall(r'\d+', p.parents[1].name))))
    raise RuntimeError('Install KiCad with kicad-cli or set KICAD_CLI to its path.')


def inventory(root):
    boards, models = [], defaultdict(list)
    for folder, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if not d.startswith('.') and not d.endswith('-backups')
                   and d not in {CACHE, 'node_modules', '__MACOSX'} and not (Path(folder)/d).is_symlink()]
        for name in files:
            p = Path(folder)/name
            if name.startswith(('~', '#', '_autosave-')) or p.is_symlink():
                continue
            if p.suffix.lower() == '.kicad_pcb':
                boards.append(p)
            elif p.suffix.lower() in FORMATS:
                models[name.lower()].append(p)
    return sorted(boards), models


def arrow(entry):
    # Use the saved polygons for arrows in fonts that aren't installed.
    if not re.match(r'gr_text\s+"[←↑→↓]"', entry) or '(render_cache ' not in entry:
        return entry
    layer = re.search(r'\(layer "([FB]\.SilkS)"\)', entry)
    shapes = re.findall(r'\(pts\s+((?:\(xy\s+[-.\d]+\s+[-.\d]+\s*\)\s*)+)\)', entry)
    if not shapes or not layer:
        return entry
    return '\n\t('.join('gr_poly (pts '+p+') (stroke (width 0) (type solid)) '
                        '(fill yes) (layer "'+layer[1]+'"))' for p in shapes)


def prepare(src, models, library):
    raw = src.read_text(encoding='utf-8-sig')
    used = {src}
    def replace(m):
        original = m[2]
        value = original.replace('$'+'{KIPRJMOD}', src.parent.as_posix())
        if library.is_dir():
            value = re.sub(r'\$\{KICAD\d+_3DMODEL_DIR\}', lambda _: library.as_posix(), value)
        path = Path(value)
        if not path.is_absolute():
            path = src.parent / path
        if not path.is_file():
            # Do not guess between different libraries with conflicting models.
            choices = models.get(path.name.lower(), [])
            if len(choices)>1 and all(c.read_bytes()==choices[0].read_bytes() for c in choices[1:]):
                choices = choices[:1]
            if len(choices)==1:
                path = choices[0]
            elif path.suffix.lower()=='.wrl' and path.with_suffix('.step').is_file():
                path = path.with_suffix('.step')
            else:
                return m[1] + original.replace('$'+'{KIPRJMOD}', src.parent.as_posix()) + '"'
        used.add(path)
        return m[1] + path.as_posix().replace('"',r'\"') + '"'
    content = re.sub(r'(\(model\s+")([^"]+)"', replace, raw)
    if 'render_cache' in content:
        content = '\n\t('.join(arrow(item) for item in content.split('\n\t('))
    return content, used


def validate(path):
    with path.open('rb') as f:
        h=f.read(20)
        if h[:4]!=b'glTF' or h[16:]!=b'JSON':
            raise ValueError('Missing binary glTF header')
        doc=json.loads(f.read(struct.unpack_from('<I',h,12)[0]))
    if not any(m.get('name','').endswith('_PCB') for m in doc['meshes']):
        raise ValueError('Export has no KiCad PCB body')
    root=doc['nodes'][doc['scenes'][doc.get('scene',0)]['nodes'][0]]
    return [doc['nodes'][j].get('name','') for j in root['children']
            if not doc['nodes'][j].get('name','').startswith('=>')]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, nargs='?', help='KiCad folder, or omit to open a folder picker')
    parser.add_argument('--force', action='store_true', help='Rebuild even if no layout or model has changed')
    parser.add_argument('--output',type=Path,help='Alternative cache directory')
    parser.add_argument('--jobs', type=int, default=2)
    args = parser.parse_args()
    if args.folder is None:
        from tkinter import Tk, filedialog
        win = Tk()
        win.withdraw()
        selected = filedialog.askdirectory(title='Choose the same KiCad folder you linked in PCB Arcade')
        win.destroy()
        if not selected:
            return 0
        args.folder = Path(selected)
    root = args.folder.resolve(strict=True)
    dest = args.output or root/CACHE
    if dest.is_symlink():
        raise RuntimeError('Choose a regular cache directory.')
    dest = dest.resolve()
    cli = locate_cli()
    lib = cli.parents[1]/'share'/'kicad'/'3dmodels'
    boards, models = inventory(root)
    if not boards:
        raise RuntimeError('Select the folder that contains your .kicad_pcb layouts.')
    print(f'Found {len(boards)} layouts. Output directory is {dest}',flush=True)
    def export(src):
        target = (dest/src.relative_to(root)).with_suffix('.glb')
        try:
            if not target.resolve().is_relative_to(dest.resolve()):
                raise ValueError('Invalid cache destination')
            content, used = prepare(src, models, lib)
            if not args.force and target.is_file() and all(target.stat().st_mtime_ns>=p.stat().st_mtime_ns for p in used):
                print(f'{src.name} — up to date',flush=True)
                return True
            target.parent.mkdir(parents=True,exist_ok=True)
            with tempfile.TemporaryDirectory(dir=dest) as temp:
                # KiCad can create project files and locks, so only export a copy.
                board = Path(temp)/src.name
                board.write_text(content,encoding='utf-8')
                glb = board.with_suffix('.glb')
                run = subprocess.run([str(cli),'pcb','export','glb','--include-pads',
                        '--include-silkscreen','--subst-models','--output',str(glb),str(board)],
                        cwd=temp,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=600)
                log = run.stdout.decode('utf8',errors='replace')
                if not glb.is_file():
                    raise RuntimeError(log[-500:])
                refs=validate(glb)
                if run.returncode:
                    print(f'{src.name} — KiCad returned {run.returncode} but produced a usable board. Check the warnings below.',flush=True)
                warnings=[line for line in log.splitlines() if any(t in line.lower() for t in
                    ('could not add','missing model','cannot load','not found','failed to load','self-interference'))]
                glb.replace(target)
                print(f'{src.name} — {len(refs)} placements, {target.stat().st_size//1024} KiB',flush=True)
                for line in dict.fromkeys(warnings):
                    print('  '+line,flush=True)
                return True
        except (OSError,ValueError,KeyError,RuntimeError,subprocess.SubprocessError) as exc:
            print(f'{src.name} — export failed. {exc}',file=sys.stderr,flush=True)
            return False
    with ThreadPoolExecutor(max_workers=max(1,min(4,args.jobs))) as pool:
        results=list(pool.map(export,boards))
    print(f'{sum(results)} of {len(boards)} boards ready. Refresh the linked folder in PCB Arcade.')
    return 0 if all(results) else 1


if __name__=='__main__':
    sys.exit(main())
