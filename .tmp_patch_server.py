from pathlib import Path
path = Path('/home/ubuntu/savevideospk/server.js')
text = path.read_text(encoding='utf-8')
old = """app.get('/tiktok-downloader.html', (req, res) => {\n    noCacheHeaders(res);\n    res.sendFile(path.join(__dirname, 'tiktok-downloader.html'));\n});\n\n"""
new = """app.get('/tiktok-downloader.html', (req, res) => {\n    noCacheHeaders(res);\n    res.redirect(301, '/index.html');\n});\n\napp.get(/^\\/articles\\/tiktok-[a-z0-9-]+\\.html$/i, (req, res) => {\n    noCacheHeaders(res);\n    res.redirect(301, '/articles.html');\n});\n\n"""
if old in text:
    text = text.replace(old, new)
else:
    text = text.replace("res.sendFile(path.join(__dirname, 'tiktok-downloader.html'));", "res.redirect(301, '/index.html');")
    if "tiktok-[a-z0-9-]+" not in text:
        insert_after = "app.get('/tiktok-downloader.html', (req, res) => {\n    noCacheHeaders(res);\n    res.redirect(301, '/index.html');\n});\n\n"
        if insert_after in text:
            text = text.replace(insert_after, insert_after + "app.get(/^\\/articles\\/tiktok-[a-z0-9-]+\\.html$/i, (req, res) => {\n    noCacheHeaders(res);\n    res.redirect(301, '/articles.html');\n});\n\n")

path.write_text(text, encoding='utf-8')
print('server.js updated')
