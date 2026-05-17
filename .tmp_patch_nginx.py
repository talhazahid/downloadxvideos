from pathlib import Path
path = Path('/etc/nginx/sites-enabled/video-downloader')
text = path.read_text(encoding='utf-8')
needle = """    location = /home/ {\n        return 301 https://savevideoz.com/;\n    }\n\n"""
insert = """    location = /home/ {\n        return 301 https://savevideoz.com/;\n    }\n\n    # Hide TikTok pages\n    location = /tiktok-downloader.html {\n        return 301 https://savevideoz.com/;\n    }\n\n    location ~* ^/articles/tiktok-[a-z0-9-]+\\.html$ {\n        return 301 https://savevideoz.com/articles.html;\n    }\n\n"""
if insert not in text:
    if needle in text:
        text = text.replace(needle, insert)
    else:
        raise SystemExit('Failed to find insertion point')
path.write_text(text, encoding='utf-8')
print('nginx config updated')
