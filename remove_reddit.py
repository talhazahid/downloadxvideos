import os
import re

# Files to update
html_files = [
    'index.html',
    'youtube-downloader.html',
    'facebook-downloader.html',
    'instagram-downloader.html',
    'tiktok-downloader.html',
    'twitter-downloader.html',
    'linkedin-downloader.html',
    'home.html'
]

for filename in html_files:
    filepath = os.path.join(r'D:\Projects\Personal Work\Savevideospk', filename)

    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    # Remove Reddit nav link
    content = re.sub(r'<a href="/reddit-downloader\.html" class="nav-link">Reddit Downloader</a>\s*', '', content)

    # Remove Reddit icon from header icons
    content = re.sub(r'<i class="fab fa-reddit header-icon"></i>\s*', '', content)

    # Remove Reddit platform badge
    content = re.sub(r'<div class="platform">\s*<i class="fab fa-reddit"[^>]*></i>\s*Reddit\s*</div>\s*', '', content, flags=re.DOTALL)

    # Update meta descriptions and text to remove Reddit references
    content = content.replace('YouTube, Instagram, Facebook, TikTok, LinkedIn & Reddit', 'YouTube, Instagram, Facebook, TikTok & LinkedIn')
    content = content.replace('YouTube, Instagram, Facebook, TikTok, Twitter, Reddit, and LinkedIn', 'YouTube, Instagram, Facebook, TikTok, Twitter, and LinkedIn')
    content = content.replace('YouTube, Instagram, Facebook, TikTok, Twitter, Reddit & LinkedIn', 'YouTube, Instagram, Facebook, TikTok, Twitter & LinkedIn')
    content = content.replace(', Reddit', '')

    with open(filepath, 'w', encoding='utf-8') as f:
        f.write(content)

    print(f'Updated {filename}')

print('All files updated successfully!')
