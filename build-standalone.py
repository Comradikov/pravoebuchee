"""Build a portable, dependency-free HTML file beside the project directory."""
from base64 import b64encode
from pathlib import Path

project = Path(__file__).resolve().parent
dist = project / 'dist'
html = (dist / 'index.html').read_text(encoding='utf-8')
css = (dist / 'style.css').read_text(encoding='utf-8')
portrait = b64encode((dist / 'curator.webp').read_bytes()).decode('ascii')
css = css.replace('url("curator.webp")', f'url("data:image/webp;base64,{portrait}")')
html = html.replace('<link rel="stylesheet" href="style.css">', f'<style>\n{css}\n</style>')
for name in ('questions.js', 'game.js'):
    script = (dist / name).read_text(encoding='utf-8').replace('</script', '<\\/script')
    html = html.replace(f'<script src="{name}"></script>', '<script>\n' + script + '\n</script>')
html = html.replace('href="./index.html"', 'href="#"')
target = project.parent / 'Право на победу.html'
target.write_text(html, encoding='utf-8')
print(target)
